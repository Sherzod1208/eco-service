// Smoke test: logs in as every demo role and opens every page that role may use (mobile + desktop).
// Usage: BASE_URL=http://localhost:3001 node scripts/smoke.mjs
import puppeteer from "puppeteer-core";
const base = process.env.BASE_URL ?? "http://localhost:3000";
const PASSWORD = process.env.DEMO_PASSWORD ?? "EcoDemo2026!";
const ALL = ["/dashboard", "/crm", "/regions", "/buildings", "/apartments", "/customers", "/subscriptions", "/tariffs", "/payments",
  "/employees", "/attendance", "/tasks", "/problems", "/complaints", "/kpi", "/income", "/expenses", "/pnl", "/contracts",
  "/documents", "/reports", "/audit", "/settings"];
const ROLES = {
  "admin@demo.ecoservice.uz": { pages: ALL, denied: [] },
  "sales@demo.ecoservice.uz": { pages: ["/dashboard", "/crm", "/buildings", "/apartments", "/customers", "/tariffs", "/contracts", "/reports"], denied: ["/payments", "/pnl", "/settings"] },
  "ops@demo.ecoservice.uz": { pages: ["/dashboard", "/tasks", "/attendance", "/problems", "/kpi", "/employees", "/apartments"], denied: ["/payments", "/pnl", "/audit"] },
  "finance@demo.ecoservice.uz": { pages: ["/dashboard", "/payments", "/income", "/expenses", "/pnl", "/kpi", "/subscriptions", "/reports"], denied: ["/crm", "/settings", "/tasks"] },
  "worker1@demo.ecoservice.uz": { pages: ["/worker"], denied: ["/dashboard", "/payments", "/customers"] },
};
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--disable-dev-shm-usage"] });
let failures = 0;
const fail = (m) => { failures++; console.log("FAIL", m); };
for (const [email, cfg] of Object.entries(ROLES)) {
  for (const mobile of [false, true]) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    await page.setViewport(mobile ? { width: 390, height: 844, isMobile: true, hasTouch: true } : { width: 1440, height: 900 });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base + "/login", { waitUntil: "networkidle0" });
    await page.type("input[name=email]", email);
    await page.type("input[name=password]", PASSWORD);
    await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0" }), page.keyboard.press("Enter")]);
    for (const p of cfg.pages) {
      errors.length = 0;
      const res = await page.goto(base + p, { waitUntil: "networkidle0", timeout: 60000 });
      const url = new URL(page.url()).pathname;
      const text = await page.evaluate(() => document.body.innerText);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (!res || res.status() >= 400) fail(`${email} ${p} status ${res?.status()}`);
      else if (url !== p) fail(`${email} ${p} redirected to ${url}`);
      else if (/Application error|Internal Server Error|Something went wrong/i.test(text)) fail(`${email} ${p} error page`);
      else if (errors.length) fail(`${email} ${p} js error: ${errors[0]}`);
      else if (mobile && overflow > 4) fail(`${email} ${p} horizontal overflow ${overflow}px on mobile`);
    }
    for (const p of cfg.denied) {
      await page.goto(base + p, { waitUntil: "networkidle0" });
      if (new URL(page.url()).pathname === p) fail(`${email} could open forbidden ${p}`);
    }
    if (!mobile && email.startsWith("finance")) {
      for (const fmt of ["xlsx", "pdf"]) {
        const r = await page.evaluate(async (u) => { const x = await fetch(u); return { s: x.status, t: x.headers.get("content-type"), n: (await x.arrayBuffer()).byteLength }; }, `${base}/api/export/payments?format=${fmt}`);
        if (r.s !== 200 || r.n < 500) fail(`export ${fmt}: ${JSON.stringify(r)}`);
      }
    }
    console.log(`checked ${email} ${mobile ? "mobile" : "desktop"}`);
    await ctx.close();
  }
}
await browser.close();
console.log(failures ? `${failures} failure(s)` : "ALL PAGES OK");
process.exit(failures ? 1 : 0);
