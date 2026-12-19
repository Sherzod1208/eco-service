// Usage: node scripts/screenshot.mjs <email> <out-prefix> <path1> [path2...]  (env: VIEWPORT=mobile, THEME=dark)
import puppeteer from "puppeteer-core";
const [email, prefix, ...paths] = process.argv.slice(2);
const base = process.env.BASE_URL ?? "http://localhost:3000";
const mobile = process.env.VIEWPORT === "mobile";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage();
await page.setViewport(mobile ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { width: 1440, height: 900, deviceScaleFactor: 1 });
if (process.env.THEME === "dark") await page.evaluateOnNewDocument(() => localStorage.setItem("theme", "dark"));
page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE", m.text().slice(0, 300)); });
await page.goto(base + "/login", { waitUntil: "networkidle0", timeout: 120000 });
await page.type("input[name=email]", email);
await page.type("input[name=password]", process.env.DEMO_PASSWORD ?? "EcoDemo2026!");
await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0", timeout: 120000 }), page.keyboard.press("Enter")]);
console.log("after login:", page.url());
let i = 0;
for (const p of paths) {
  await page.goto(base + p, { waitUntil: "networkidle0", timeout: 180000 });
  await new Promise((r) => setTimeout(r, 1200));
  const file = `${prefix}-${i++}.png`;
  await page.screenshot({ path: file, fullPage: process.env.FULL !== "0" });
  console.log("saved", file, page.url());
}
await browser.close();
