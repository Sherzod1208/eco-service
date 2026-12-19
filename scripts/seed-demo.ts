/**
 * Creates DEMO staff accounts, demo data (supabase/demo/demo_data.sql) and demo receipt files.
 * Refuses to run when APP_ENV=production.
 *   npm run seed:demo
 */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { Client } from "pg";
import { createClient } from "@supabase/supabase-js";
import PDFDocument from "pdfkit";

for (const f of [".env.local", ".env"]) {
  try {
    for (const line of readFileSync(f, "utf8").split("\n")) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
    }
  } catch {}
}
if (process.env.APP_ENV === "production") throw new Error("Refusing to seed demo data in production");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const sb = createClient(url, key, { auth: { persistSession: false } });
const db = new Client({ connectionString: process.env.DATABASE_URL });
const PASSWORD = process.env.DEMO_PASSWORD ?? "EcoDemo2026!";

const STAFF = [
  { email: "admin@demo.ecoservice.uz", name: "Sherzod Admin", role: "super_admin" },
  { email: "sales@demo.ecoservice.uz", name: "Kamola Tijorat", role: "commercial_manager" },
  { email: "ops@demo.ecoservice.uz", name: "Bobur Operatsion", role: "operations_manager" },
  { email: "finance@demo.ecoservice.uz", name: "Dilfuza Moliya", role: "finance_manager" },
  { email: "worker1@demo.ecoservice.uz", name: "Akmal Xodimov", role: "worker" },
  { email: "worker2@demo.ecoservice.uz", name: "Bahrom Nazarov", role: "worker" },
  { email: "worker3@demo.ecoservice.uz", name: "Jasur Olimov", role: "worker" },
  { email: "worker4@demo.ecoservice.uz", name: "Farrux Saidov", role: "worker" },
  { email: "reserve@demo.ecoservice.uz", name: "Zafar Zaxira", role: "worker", reserve: true },
] as const;

function receiptPdf(text: string): Promise<Buffer> {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ size: [300, 420], margin: 24 });
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.fontSize(16).text("DEMO CHEK", { align: "center" }).moveDown();
    doc.fontSize(10).text(text).moveDown().text("Bu sinov uchun yaratilgan fayl.");
    doc.end();
  });
}

async function main() {
  await db.connect();
  for (const s of STAFF) {
    let id: string | undefined;
    const { data: created, error } = await sb.auth.admin.createUser({ email: s.email, password: PASSWORD, email_confirm: true });
    if (error) {
      const { rows } = await db.query("select id from auth.users where email = $1", [s.email]);
      id = rows[0]?.id;
    } else id = created.user.id;
    if (!id) throw new Error("could not create " + s.email);
    await db.query(
      `insert into public.users(id, email, full_name, role, is_demo) values ($1,$2,$3,$4,true)
       on conflict (id) do update set full_name = excluded.full_name, role = excluded.role`,
      [id, s.email, s.name, s.role],
    );
    await db.query(
      `insert into public.employees(user_id, full_name, phone, position, is_reserve, base_salary, is_demo)
       values ($1,$2,$3,$4,$5,$6,true) on conflict (user_id) do nothing`,
      [id, s.name, "+99890" + Math.floor(1000000 + Math.random() * 8999999), s.role, "reserve" in s ? s.reserve : false,
       s.role === "worker" ? 2500000 : 6000000],
    );
  }
  console.log("staff ok");
  await db.query(readFileSync("supabase/demo/demo_data.sql", "utf8"));
  console.log("demo data ok");

  // receipts for pending requests
  const { rows } = await db.query(
    `select pr.id, pr.amount, a.code from public.payment_requests pr join public.apartments a on a.id = pr.apartment_id
     where pr.status = 'pending' and a.is_demo and not exists (select 1 from public.payment_receipts r where r.payment_request_id = pr.id)`,
  );
  for (const r of rows) {
    const pdf = await receiptPdf(`Xonadon: ${r.code}\nSumma: ${r.amount} so'm\nPayme: DEMO-${r.id.slice(0, 8)}`);
    const path = `demo/${r.id}.pdf`;
    await sb.storage.from("receipts").upload(path, pdf, { contentType: "application/pdf", upsert: true });
    const sha = createHash("sha256").update(pdf).digest("hex");
    await db.query("select set_config('request.jwt.claims', '{\"role\":\"service_role\"}', true)");
    await db.query("select public.attach_receipt($1,$2,$3,'application/pdf',$4,null)", [r.id, path, sha, pdf.length]);
  }
  console.log(`receipts ok (${rows.length})`);
  // open today's shift so the panels have live data
  await db.query("select public.generate_daily_tasks(public.shift_date())");
  console.log("today's tasks generated");
  await db.end();
  console.log(`\nDemo logins (password: ${PASSWORD}):\n` + STAFF.map((s) => `  ${s.role.padEnd(20)} ${s.email}`).join("\n"));
}

main().catch((e) => { console.error(e); process.exit(1); });
