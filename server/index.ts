import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { log } from "./logger";
import { serveStatic } from "./static";

// Global error handlers to prevent unhandled rejections from crashing the app
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection caught and handled:', reason);
  // Completely suppress and handle the rejection
});

process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception caught and handled:', error);
  // Don't exit the process
});

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// Railway uses this endpoint to mark a deployment healthy. It contains no
// environment, database, or provider details.
app.get("/api/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      if (logLine.length > 80) {
        logLine = logLine.slice(0, 79) + "…";
      }

      log(logLine);
    }
  });

  next();
});

(async () => {
  // Apply idempotent schema migrations before serving any routes that
  // depend on them (deployed databases don't run `npm run db:push`).
  try {
    const { runStartupMigrations } = await import('./migrations');
    await runStartupMigrations();
    log('Startup migrations applied');
  } catch (error) {
    log('Error applying startup migrations:', String(error));
    throw error;
  }

  const server = await registerRoutes(app);
  
  // Start bet settlement job
  try {
    const { betSettlementJob } = await import('./services/betSettlementJob');
    betSettlementJob.start();
    log('Bet settlement job started');
  } catch (error) {
    log('Error starting bet settlement job:', String(error));
  }

  // Start withdrawal expiry job (returns held money when shop codes expire)
  try {
    const { withdrawalExpiryJob } = await import('./services/withdrawalExpiryJob');
    withdrawalExpiryJob.start();
    log('Withdrawal expiry job started');
  } catch (error) {
    log('Error starting withdrawal expiry job:', String(error));
  }

  // Poll MTN MoMo for pending disbursement outcomes (no-op until configured)
  try {
    const { startMomoPollingJob } = await import('./services/momoPollingJob');
    startMomoPollingJob();
  } catch (error) {
    log('Error starting MoMo polling job:', String(error));
  }

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    res.status(status).json({ message });
    throw err;
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (process.env.NODE_ENV === "development") {
    // Keep Vite and Replit's development-only packages out of the production
    // runtime dependency graph.
    const { setupVite } = await import("./vite");
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // Railway assigns PORT dynamically; Replit/local development uses 5000.
  const port = Number.parseInt(process.env.PORT || "5000", 10);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error("PORT must be a positive integer");
  }
  server.listen(port, "0.0.0.0", () => {
    log(`serving on port ${port}`);
  });
})();
