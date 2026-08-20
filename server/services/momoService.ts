import { randomUUID } from "crypto";

/**
 * MTN MoMo Disbursements API wrapper.
 *
 * Environment (Replit Secrets):
 *  - MOMO_API_USER_ID       — API user UUID (X-Reference-Id used at user creation)
 *  - MOMO_API_KEY           — API key for that user
 *  - MOMO_SUBSCRIPTION_KEY  — Ocp-Apim-Subscription-Key for the Disbursements product
 *  - MOMO_TARGET_ENVIRONMENT (optional) — defaults to "sandbox"
 *  - MOMO_BASE_URL          (optional) — defaults to the MTN sandbox host
 *
 * The bearer token is cached with its expiry and regenerated automatically
 * when expired or after a 401.
 */

export type MomoTransferStatus = "PENDING" | "SUCCESSFUL" | "FAILED";

const BASE_URL = () => process.env.MOMO_BASE_URL || "https://sandbox.momodeveloper.mtn.com";
const TARGET_ENV = () => process.env.MOMO_TARGET_ENVIRONMENT || "sandbox";

/**
 * MTN treats Disbursements (payouts) and Collections (deposits via
 * request-to-pay) as separate products, each with its own API user, API key,
 * subscription key, and token endpoint.
 */
type MomoProduct = "disbursement" | "collection";

const PRODUCT_ENV = {
  disbursement: {
    userId: () => process.env.MOMO_API_USER_ID,
    apiKey: () => process.env.MOMO_API_KEY,
    subscriptionKey: () => process.env.MOMO_SUBSCRIPTION_KEY,
  },
  collection: {
    userId: () => process.env.MOMO_COLLECTION_API_USER_ID,
    apiKey: () => process.env.MOMO_COLLECTION_API_KEY,
    subscriptionKey: () => process.env.MOMO_COLLECTION_SUBSCRIPTION_KEY,
  },
} as const;

const cachedTokens: Record<MomoProduct, { token: string; expiresAt: number } | null> = {
  disbursement: null,
  collection: null,
};

function productConfigured(product: MomoProduct): boolean {
  const env = PRODUCT_ENV[product];
  return Boolean(env.userId() && env.apiKey() && env.subscriptionKey());
}

export function isMomoConfigured(): boolean {
  return productConfigured("disbursement");
}

export function isMomoCollectionConfigured(): boolean {
  return productConfigured("collection");
}

function requireConfig(product: MomoProduct = "disbursement") {
  if (!productConfigured(product)) {
    throw new Error(`MTN MoMo ${product} product is not configured (API user / API key / subscription key)`);
  }
}

export async function getToken(forceRefresh = false, product: MomoProduct = "disbursement"): Promise<string> {
  requireConfig(product);
  const now = Date.now();
  const cached = cachedTokens[product];
  if (!forceRefresh && cached && cached.expiresAt > now + 30_000) {
    return cached.token;
  }

  const env = PRODUCT_ENV[product];
  const basic = Buffer.from(`${env.userId()}:${env.apiKey()}`).toString("base64");
  const res = await fetch(`${BASE_URL()}/${product}/token/`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Ocp-Apim-Subscription-Key": env.subscriptionKey()!,
    },
  });
  if (!res.ok) {
    throw new Error(`MoMo ${product} token request failed: ${res.status} ${await res.text().catch(() => "")}`);
  }
  const body = await res.json() as { access_token: string; expires_in: number };
  cachedTokens[product] = {
    token: body.access_token,
    expiresAt: now + (Number(body.expires_in) || 3600) * 1000,
  };
  return cachedTokens[product]!.token;
}

/** One retry with a fresh token when the first attempt returns 401. */
async function authedFetch(url: string, init: RequestInit, product: MomoProduct = "disbursement"): Promise<Response> {
  let token = await getToken(false, product);
  const withAuth = (t: string): RequestInit => ({
    ...init,
    headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${t}` },
  });
  let res = await fetch(url, withAuth(token));
  if (res.status === 401) {
    token = await getToken(true, product);
    res = await fetch(url, withAuth(token));
  }
  return res;
}

export function newReferenceId(): string {
  return randomUUID();
}

/** MTN definitively did NOT accept the transfer — safe to reverse the hold. */
export class MomoRejectedError extends Error {}
/**
 * We cannot know whether MTN received the transfer (network/timeout after
 * the POST may have gone out). NOT safe to reverse — the row must stay
 * pending and be reconciled by reference via the polling job.
 */
export class MomoAmbiguousError extends Error {}

/**
 * Start a transfer. Resolves after MTN accepts it (202) — the actual outcome
 * arrives asynchronously via getTransferStatus polling.
 */
export async function disburse(
  amount: string,
  currency: string,
  phoneNumber: string,
  referenceId: string,
): Promise<void> {
  requireConfig();
  // Sandbox only accepts EUR; live accepts the real currency
  const payCurrency = TARGET_ENV() === "sandbox" ? "EUR" : currency;
  const msisdn = phoneNumber.replace(/^\+/, "");

  // Token acquisition happens BEFORE the transfer POST — a failure here
  // means nothing was sent, so it is a safe (rejected-equivalent) failure.
  let token: string;
  try {
    token = await getToken();
  } catch (err: any) {
    throw new MomoRejectedError(`MoMo token request failed before transfer: ${err?.message || err}`);
  }

  const doPost = (t: string) => fetch(`${BASE_URL()}/disbursement/v1_0/transfer`, {
    method: "POST",
    headers: {
      "X-Reference-Id": referenceId,
      "X-Target-Environment": TARGET_ENV(),
      "Ocp-Apim-Subscription-Key": process.env.MOMO_SUBSCRIPTION_KEY!,
      "Content-Type": "application/json",
      Authorization: `Bearer ${t}`,
    },
    body: JSON.stringify({
      amount: String(parseFloat(amount)),
      currency: payCurrency,
      externalId: referenceId,
      payee: { partyIdType: "MSISDN", partyId: msisdn },
      payerMessage: "betKebir withdrawal",
      payeeNote: "betKebir withdrawal",
    }),
  });

  let res: Response;
  try {
    res = await doPost(token);
    if (res.status === 401) {
      token = await getToken(true);
      res = await doPost(token);
    }
  } catch (err: any) {
    // Network/timeout AFTER the POST may have gone out — MTN might have
    // accepted it. The caller must keep the row pending, not reverse it;
    // the X-Reference-Id is idempotent on MTN's side, and the polling job
    // reconciles the outcome by that reference.
    throw new MomoAmbiguousError(`MoMo transfer send failed ambiguously: ${err?.message || err}`);
  }

  if (res.status !== 202) {
    // A definitive HTTP response that is not 202: MTN did not accept it
    throw new MomoRejectedError(`MoMo transfer not accepted: ${res.status} ${await res.text().catch(() => "")}`);
  }
}

/**
 * Collections request-to-pay: asks the customer to approve a payment on
 * their phone. MTN checks the wallet balance (including MTN's own fee) at
 * approval time — insufficient funds simply comes back as FAILED.
 * Same error semantics as disburse(): Rejected = safe, Ambiguous = must
 * reconcile by reference.
 */
export async function requestToPay(
  amount: string,
  currency: string,
  phoneNumber: string,
  referenceId: string,
): Promise<void> {
  requireConfig("collection");
  const payCurrency = TARGET_ENV() === "sandbox" ? "EUR" : currency;
  const msisdn = phoneNumber.replace(/^\+/, "");

  let token: string;
  try {
    token = await getToken(false, "collection");
  } catch (err: any) {
    throw new MomoRejectedError(`MoMo collection token request failed before request-to-pay: ${err?.message || err}`);
  }

  const doPost = (t: string) => fetch(`${BASE_URL()}/collection/v1_0/requesttopay`, {
    method: "POST",
    headers: {
      "X-Reference-Id": referenceId,
      "X-Target-Environment": TARGET_ENV(),
      "Ocp-Apim-Subscription-Key": PRODUCT_ENV.collection.subscriptionKey()!,
      "Content-Type": "application/json",
      Authorization: `Bearer ${t}`,
    },
    body: JSON.stringify({
      amount: String(parseFloat(amount)),
      currency: payCurrency,
      externalId: referenceId,
      payer: { partyIdType: "MSISDN", partyId: msisdn },
      payerMessage: "betKebir deposit",
      payeeNote: "betKebir deposit",
    }),
  });

  let res: Response;
  try {
    res = await doPost(token);
    if (res.status === 401) {
      token = await getToken(true, "collection");
      res = await doPost(token);
    }
  } catch (err: any) {
    throw new MomoAmbiguousError(`MoMo request-to-pay send failed ambiguously: ${err?.message || err}`);
  }

  if (res.status !== 202) {
    throw new MomoRejectedError(`MoMo request-to-pay not accepted: ${res.status} ${await res.text().catch(() => "")}`);
  }
}

export async function getRequestToPayStatus(referenceId: string): Promise<MomoTransferStatus> {
  requireConfig("collection");
  const res = await authedFetch(`${BASE_URL()}/collection/v1_0/requesttopay/${referenceId}`, {
    method: "GET",
    headers: {
      "X-Target-Environment": TARGET_ENV(),
      "Ocp-Apim-Subscription-Key": PRODUCT_ENV.collection.subscriptionKey()!,
    },
  }, "collection");
  if (!res.ok) {
    throw new Error(`MoMo request-to-pay status check failed: ${res.status} ${await res.text().catch(() => "")}`);
  }
  const body = await res.json() as { status?: string };
  const status = String(body.status || "").toUpperCase();
  if (status === "SUCCESSFUL" || status === "FAILED" || status === "PENDING") return status;
  return "PENDING";
}

export async function getTransferStatus(referenceId: string): Promise<MomoTransferStatus> {
  requireConfig();
  const res = await authedFetch(`${BASE_URL()}/disbursement/v1_0/transfer/${referenceId}`, {
    method: "GET",
    headers: {
      "X-Target-Environment": TARGET_ENV(),
      "Ocp-Apim-Subscription-Key": process.env.MOMO_SUBSCRIPTION_KEY!,
    },
  });
  if (!res.ok) {
    throw new Error(`MoMo status check failed: ${res.status} ${await res.text().catch(() => "")}`);
  }
  const body = await res.json() as { status?: string };
  const status = String(body.status || "").toUpperCase();
  if (status === "SUCCESSFUL" || status === "FAILED" || status === "PENDING") return status;
  // Unknown statuses are treated as still-pending; the 15-minute needs_review
  // safety net prevents this from holding funds forever.
  return "PENDING";
}
