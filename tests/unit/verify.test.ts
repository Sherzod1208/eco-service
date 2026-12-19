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
