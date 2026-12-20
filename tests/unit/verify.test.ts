import { describe, expect, it } from "vitest";
import { signInitData, verifyInitData } from "@/lib/telegram/verify";

const TOKEN = "123456:TEST_TOKEN";
const now = Date.UTC(2026, 11, 19, 12);
const authDate = String(Math.floor(now / 1000) - 60);
const user = JSON.stringify({ id: 42, first_name: "Ali" });

describe("verifyInitData", () => {
  it("accepts correctly signed, fresh data", () => {
    const init = signInitData({ auth_date: authDate, user, query_id: "q1" }, TOKEN);
    expect(verifyInitData(init, TOKEN, 3600, now)).toMatchObject({ id: 42 });
  });
  it("rejects a tampered user", () => {
    const init = signInitData({ auth_date: authDate, user }, TOKEN).replace("42", "43");
    expect(verifyInitData(init, TOKEN, 3600, now)).toBeNull();
  });
  it("rejects data signed with another bot token", () => {
    const init = signInitData({ auth_date: authDate, user }, "999:OTHER");
    expect(verifyInitData(init, TOKEN, 3600, now)).toBeNull();
  });
  it("rejects stale auth_date", () => {
    const old = String(Math.floor(now / 1000) - 7200);
    const init = signInitData({ auth_date: old, user }, TOKEN);
    expect(verifyInitData(init, TOKEN, 3600, now)).toBeNull();
  });
  it("rejects missing hash or empty token", () => {
    expect(verifyInitData(`auth_date=${authDate}&user=${encodeURIComponent(user)}`, TOKEN, 3600, now)).toBeNull();
    expect(verifyInitData(signInitData({ auth_date: authDate, user }, TOKEN), "", 3600, now)).toBeNull();
  });
});

describe("verifyContactResponse", () => {
  const TOKEN = "123456:TEST-TOKEN";
  const now = 1_800_000_000_000;
  const authDate = String(Math.floor(now / 1000) - 10);
  const contact = (userId: number) => JSON.stringify({ user_id: userId, phone_number: "998901234567", first_name: "Ali" });

  it("accepts a signed contact of the same user", async () => {
    const { verifyContactResponse } = await import("@/lib/telegram/verify");
    const raw = signInitData({ auth_date: authDate, contact: contact(42) }, TOKEN);
    expect(verifyContactResponse(raw, TOKEN, 42, now)?.phone_number).toBe("998901234567");
  });
  it("rejects someone else's contact, tampering and stale data", async () => {
    const { verifyContactResponse } = await import("@/lib/telegram/verify");
    expect(verifyContactResponse(signInitData({ auth_date: authDate, contact: contact(7) }, TOKEN), TOKEN, 42, now)).toBeNull();
    expect(verifyContactResponse(signInitData({ auth_date: authDate, contact: contact(42) }, TOKEN).replace("Ali", "Bob"), TOKEN, 42, now)).toBeNull();
    const old = String(Math.floor(now / 1000) - 3600);
    expect(verifyContactResponse(signInitData({ auth_date: old, contact: contact(42) }, TOKEN), TOKEN, 42, now)).toBeNull();
  });
});
