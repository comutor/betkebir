import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

// Global error handlers to prevent unhandled rejections from crashing the app
window.addEventListener('unhandledrejection', (event) => {
  console.error('Unhandled promise rejection caught and suppressed:', event.reason);
  // Completely prevent the default behavior
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
});

window.addEventListener('error', (event) => {
  console.error('Uncaught error caught and suppressed:', event.error);
  // Completely prevent bubbling
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
});

createRoot(document.getElementById("root")!).render(<App />);
