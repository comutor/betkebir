/**
 * Integration tests for the withdrawal money-movement paths.
 * Run with: npx tsx scripts/withdrawal-integration-test.ts
 *
 * Proves, against the real database:
 *  - shop request holds funds atomically; redeem completes exactly once
 *  - double redemption is rejected
 *  - reversal returns funds exactly once; double reversal is rejected
 *  - expiry returns funds exactly once; expired code cannot be redeemed
 *  - concurrent requests cannot overdraw the balance
 *  - stale mobile-money holds are auto-reversed exactly once
 * Uses a dedicated throwaway user; cleans up after itself.
 */
import { db } from "../server/db";
import { storage } from "../server/storage";
import { users, withdrawals, balanceTransactions } from "../shared/schema";
import { eq } from "drizzle-orm";

let failures = 0;
function check(name: string, cond: boolean, extra?: unknown) {
  if (cond) console.log(`  PASS ${name}`);
  else { failures++; console.error(`  FAIL ${name}`, extra ?? ""); }
}
async function expectError(name: string, fn: () => Promise<unknown>, msg: string) {
  try { await fn(); check(name, false, "no error thrown"); }
  catch (e: any) { check(name, e?.message === msg, e?.message); }
}
async function balanceOf(id: number): Promise<string> {
  const [u] = await db.select({ balance: users.balance }).from(users).where(eq(users.id, id));
  return u.balance || "0";
}

(async () => {
  process.env.SESSION_SECRET = process.env.SESSION_SECRET || "";
  const phone = "+211999000111";
  // Clean any leftovers from a previous aborted run
  const old = await db.select({ id: users.id }).from(users).where(eq(users.username, "wd_itest_user"));
  for (const { id } of old) {
    await db.delete(withdrawals).where(eq(withdrawals.userId, id));
    await db.delete(balanceTransactions).where(eq(balanceTransactions.userId, id));
    await db.delete(users).where(eq(users.id, id));
  }
  const [u] = await db.insert(users).values({
    username: "wd_itest_user", password: "x", firstName: "WD", lastName: "Test",
    phoneNumber: phone, country: "South Sudan", balance: "1000.00", role: "user",
  } as any).returning();
  const uid = u.id;
  const teller = uid; // acts as its own teller for redemption calls

  console.log("shop request → redeem exactly once");
  const r1 = await storage.requestShopWithdrawal(uid, "300.00", "SSP", phone);
  check("hold deducted", (await balanceOf(uid)) === "700.00");
  await storage.redeemShopWithdrawal(teller, r1.code);
  check("balance unchanged by redeem", (await balanceOf(uid)) === "700.00");
  await expectError("double redemption rejected", () => storage.redeemShopWithdrawal(teller, r1.code), "CODE_ALREADY_USED");

  console.log("reversal exactly once");
  await storage.reverseShopWithdrawal(teller, true, r1.withdrawal.id, "test");
  check("reversal credited once", (await balanceOf(uid)) === "1000.00");
  await expectError("double reversal rejected", () => storage.reverseShopWithdrawal(teller, true, r1.withdrawal.id, "test"), "ALREADY_REVERSED");

  console.log("expiry returns funds exactly once; expired code unusable");
  const r2 = await storage.requestShopWithdrawal(uid, "200.00", "SSP", phone, -1000); // already expired
  check("hold deducted", (await balanceOf(uid)) === "800.00");
  const n1 = await storage.expirePendingWithdrawals();
  check("one expiry processed", n1 >= 1);
  check("expiry credited once", (await balanceOf(uid)) === "1000.00");
  const n2 = await storage.expirePendingWithdrawals();
  check("second expiry pass is a no-op", (await balanceOf(uid)) === "1000.00", n2);
  await expectError("expired code cannot be redeemed", () => storage.redeemShopWithdrawal(teller, r2.code), "CODE_NOT_ACTIVE");

  console.log("concurrent requests cannot overdraw");
  const results = await Promise.allSettled([
    storage.requestShopWithdrawal(uid, "700.00", "SSP", phone, 60_000),
    storage.requestShopWithdrawal(uid, "700.00", "SSP", phone, 60_000),
  ]);
  const ok = results.filter(r => r.status === "fulfilled").length;
  check("exactly one of two 700 requests succeeded", ok === 1, results.map(r => r.status));
  check("no overdraw", (await balanceOf(uid)) === "300.00");
  // return the held 700 for the next test
  const wins = results.find(r => r.status === "fulfilled") as PromiseFulfilledResult<any>;
  await storage.redeemShopWithdrawal(teller, wins.value.code);
  await storage.reverseShopWithdrawal(teller, true, wins.value.withdrawal.id, "test");
  check("returned to 1000", (await balanceOf(uid)) === "1000.00");

  console.log("provider-owned rows: simulated confirm rejected, poller settles exactly once");
  const pref = "test-ref-" + Date.now();
  const pw = await storage.requestMobileMoneyWithdrawal(uid, "120.00", "SSP", phone, "MTN", pref);
  check("provider ref stored atomically", pw.withdrawal.providerRef === pref);
  check("hold deducted", (await balanceOf(uid)) === "880.00");
  await expectError("simulated confirm rejected on provider row", () => storage.settleMobileMoneyWithdrawal(uid, pw.withdrawal.id, true), "PROVIDER_OWNED");
  const s1 = await storage.settleProviderWithdrawal(pw.withdrawal.id, "needs_review", "test timeout");
  check("needs_review set with reason", s1?.withdrawal.status === "needs_review" && s1?.withdrawal.flaggedReason === "test timeout");
  check("needs_review refunded once", (await balanceOf(uid)) === "1000.00");
  const s2 = await storage.settleProviderWithdrawal(pw.withdrawal.id, "failed");
  check("second provider settle is a no-op", s2 === null && (await balanceOf(uid)) === "1000.00");
  const s3 = await storage.settleProviderWithdrawal(pw.withdrawal.id, "completed");
  check("cannot complete after review", s3 === null);

  console.log("stale mobile-money hold auto-reversal exactly once");
  await storage.requestMobileMoneyWithdrawal(uid, "150.00", "SSP", phone, "MTN");
  check("mm hold deducted", (await balanceOf(uid)) === "850.00");
  const m1 = await storage.reverseStaleMobileMoneyWithdrawals(0);
  check("one stale hold reversed", m1 === 1, m1);
  check("mm reversal credited once", (await balanceOf(uid)) === "1000.00");
  const m2 = await storage.reverseStaleMobileMoneyWithdrawals(0);
  check("second stale pass is a no-op", m2 === 0 && (await balanceOf(uid)) === "1000.00", m2);

  // Cleanup
  await db.delete(withdrawals).where(eq(withdrawals.userId, uid));
  await db.delete(balanceTransactions).where(eq(balanceTransactions.userId, uid));
  await db.delete(users).where(eq(users.id, uid));

  console.log(failures === 0 ? "\nALL TESTS PASSED" : `\n${failures} TEST(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})();
