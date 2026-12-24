import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Report } from "@/lib/export";
import { addDays, formatDate, formatDateTime, monthStart, tashkentToday } from "@/lib/format";
import { translate, type Lang } from "@/lib/i18n/dict";

type P = Record<string, string | undefined>;
type Def = { roles: string[]; build: (sb: SupabaseClient, p: P, lang: Lang) => Promise<Report> };

const range = (p: P) => ({ from: p.from || monthStart(tashkentToday()), to: p.to || tashkentToday() });
const sub = (p: P) => { const r = range(p); return `${formatDate(r.from)} — ${formatDate(r.to)}`; };
const t = (lang: Lang, k: string) => translate(lang, k);
const must = <T,>(r: { data: T | null; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return (r.data ?? []) as T; };

export const REPORTS: Record<string, Def> = {
  payments: {
    roles: ["super_admin", "finance_manager"],
    async build(sb, p, lang) {
      const r = range(p);
      let q = sb.from("payment_requests").select("created_at, amount, method, status, reject_reason, customer:customers(full_name, phone), apartment:apartments(code, number), payment:payments(transaction_ref)")
        .gte("created_at", r.from).lte("created_at", r.to + "T23:59:59+05:00").order("created_at");
      if (p.status) q = q.eq("status", p.status);
      const rows = must(await q) as unknown as { created_at: string; amount: number; method: string; status: string; reject_reason: string | null; customer: { full_name: string; phone: string }; apartment: { code: string; number: string }; payment: { transaction_ref: string } | null }[];
      return {
        title: t(lang, "nav.payments"), subtitle: sub(p),
        columns: [{ key: "date", label: t(lang, "common.date") }, { key: "customer", label: t(lang, "nav.customers"), width: 24 }, { key: "apt", label: t(lang, "nav.apartments") },
          { key: "amount", label: t(lang, "common.amount"), money: true }, { key: "method", label: "Usul" }, { key: "status", label: t(lang, "common.status") }, { key: "ref", label: "Tranzaksiya" }],
        rows: rows.map((x) => ({ date: formatDateTime(x.created_at), customer: x.customer?.full_name, apt: `${x.apartment?.code} / ${x.apartment?.number}`, amount: x.amount,
          method: t(lang, `method.${x.method}`), status: t(lang, `pay.${x.status}`), ref: x.payment?.transaction_ref ?? x.reject_reason ?? "" })),
        totals: { date: t(lang, "common.total"), amount: rows.filter((x) => x.status === "approved").reduce((a, x) => a + x.amount, 0) },
      };
    },
  },
  subscriptions: {
    roles: ["super_admin", "finance_manager", "operations_manager", "commercial_manager"],
    async build(sb, p, lang) {
      let q = sb.from("apartment_overview").select("code, complex_name, building_number, number, subscription_status, start_date, end_date, worker_name, district_name").not("subscription_status", "is", null).order("sort_key");
      if (p.status) q = q.eq("subscription_status", p.status);
      if (p.district) q = q.eq("district_id", p.district);
      const rows = must(await q) as Record<string, string>[];
      return {
        title: t(lang, "nav.subscriptions"),
        columns: [{ key: "code", label: "ID" }, { key: "addr", label: "Manzil", width: 30 }, { key: "status", label: t(lang, "common.status") }, { key: "start", label: "Boshlanish" }, { key: "end", label: "Tugash" }, { key: "worker", label: t(lang, "common.employee") }],
        rows: rows.map((x) => ({ code: x.code, addr: `${x.district_name}, ${x.complex_name}, ${x.building_number}-uy, ${x.number}`, status: t(lang, `sub.${x.subscription_status}`), start: formatDate(x.start_date), end: formatDate(x.end_date), worker: x.worker_name ?? "—" })),
      };
    },
  },
  tasks: {
    roles: ["super_admin", "operations_manager"],
    async build(sb, p, lang) {
      const date = p.date || p.from || tashkentToday();
      let q = sb.from("daily_tasks").select("task_date, status, problem, completed_at, qr_verified, geo_verified, apartment:apartments(code, number, building:buildings(number)), employee:employees!daily_tasks_employee_id_fkey(full_name)").eq("task_date", date).order("sort_key");
      if (p.status) q = q.eq("status", p.status);
      if (p.employee) q = q.eq("employee_id", p.employee);
      const rows = must(await q) as unknown as { status: string; problem: string | null; completed_at: string | null; qr_verified: boolean; geo_verified: boolean; apartment: { code: string; number: string; building: { number: string } }; employee: { full_name: string } | null }[];
      return {
        title: `${t(lang, "nav.tasks")} — ${formatDate(date)}`,
        columns: [{ key: "apt", label: t(lang, "nav.apartments") }, { key: "emp", label: t(lang, "common.employee") }, { key: "status", label: t(lang, "common.status") }, { key: "time", label: "Vaqt" }, { key: "qr", label: "GPS" }],
        rows: rows.map((x) => ({ apt: `${x.apartment.code} · ${x.apartment.building.number}-uy, ${x.apartment.number}`, emp: x.employee?.full_name ?? "—",
          status: t(lang, `task.${x.status}`) + (x.problem ? ` (${t(lang, `problem.${x.problem}`)})` : ""), time: formatDateTime(x.completed_at), qr: x.geo_verified || x.qr_verified ? "✓" : "" })),
      };
    },
  },
  attendance: {
    roles: ["super_admin", "operations_manager"],
    async build(sb, p, lang) {
      const r = range(p);
      let q = sb.from("attendance").select("work_date, status, check_in_at, check_out_at, report, employee:employees(full_name)").gte("work_date", r.from).lte("work_date", r.to).order("work_date");
      if (p.employee) q = q.eq("employee_id", p.employee);
      const rows = must(await q) as unknown as { work_date: string; status: string; check_in_at: string | null; check_out_at: string | null; report: string | null; employee: { full_name: string } }[];
      return {
        title: t(lang, "nav.attendance"), subtitle: sub(p),
        columns: [{ key: "date", label: t(lang, "common.date") }, { key: "emp", label: t(lang, "common.employee"), width: 24 }, { key: "status", label: t(lang, "common.status") }, { key: "in", label: "Keldi" }, { key: "out", label: "Ketdi" }, { key: "report", label: "Hisobot", width: 30 }],
        rows: rows.map((x) => ({ date: formatDate(x.work_date), emp: x.employee.full_name, status: t(lang, `att.${x.status}`), in: formatDateTime(x.check_in_at), out: formatDateTime(x.check_out_at), report: x.report ?? "" })),
      };
    },
  },
  kpi: {
    roles: ["super_admin", "finance_manager", "operations_manager"],
    async build(sb, p, lang) {
      const month = (p.month || tashkentToday().slice(0, 7)) + "-01";
      const rows = must(await sb.from("kpi_records").select("role, apartments_count, eligible_apartments, rate, base_amount, quality_coefficient, bonus, adjustment, total, status, employee:employees(full_name)").eq("period_month", month)) as unknown as { role: string; apartments_count: number; eligible_apartments: number; rate: number; base_amount: number; quality_coefficient: number; bonus: number; adjustment: number; total: number; status: string; employee: { full_name: string } }[];
      return {
        title: `${t(lang, "nav.kpi")} — ${month.slice(0, 7)}`,
        columns: [{ key: "emp", label: t(lang, "common.employee"), width: 22 }, { key: "role", label: "Lavozim" }, { key: "apts", label: "Xonadon", width: 10 }, { key: "eligible", label: "Hisobga kirgan", width: 12 },
          { key: "base", label: "Asosiy", money: true }, { key: "coef", label: "Koef.", width: 8 }, { key: "bonus", label: "Bonus", money: true }, { key: "adj", label: "Tuzatish", money: true }, { key: "total", label: t(lang, "common.total"), money: true }, { key: "status", label: t(lang, "common.status") }],
        rows: rows.map((x) => ({ emp: x.employee.full_name, role: t(lang, `role.${x.role}`), apts: x.apartments_count, eligible: x.eligible_apartments, base: x.base_amount, coef: x.quality_coefficient, bonus: x.bonus, adj: x.adjustment, total: x.total, status: t(lang, `rec.${x.status}`) })),
        totals: { emp: t(lang, "common.total"), total: rows.reduce((a, x) => a + Number(x.total), 0) },
      };
    },
  },
  income: {
    roles: ["super_admin", "finance_manager"],
    async build(sb, p, lang) {
      const r = range(p);
      const rows = must(await sb.from("income_records").select("received_on, category, amount, description, service_start, service_end, is_void").gte("received_on", r.from).lte("received_on", r.to).order("received_on")) as { received_on: string; category: string; amount: number; description: string | null; service_start: string | null; service_end: string | null; is_void: boolean }[];
      return {
        title: t(lang, "nav.income"), subtitle: sub(p),
        columns: [{ key: "date", label: t(lang, "common.date") }, { key: "cat", label: "Turi" }, { key: "amount", label: t(lang, "common.amount"), money: true }, { key: "period", label: "Xizmat davri" }, { key: "desc", label: t(lang, "common.notes"), width: 30 }],
        rows: rows.map((x) => ({ date: formatDate(x.received_on), cat: t(lang, `inc.${x.category}`) + (x.is_void ? " (bekor)" : ""), amount: x.amount, period: x.service_start ? `${formatDate(x.service_start)}–${formatDate(x.service_end)}` : "", desc: x.description ?? "" })),
        totals: { date: t(lang, "common.total"), amount: rows.filter((x) => !x.is_void).reduce((a, x) => a + x.amount, 0) },
      };
    },
  },
  expenses: {
    roles: ["super_admin", "finance_manager"],
    async build(sb, p, lang) {
      const r = range(p);
      let q = sb.from("expenses").select("spent_on, category, amount, description, is_void").gte("spent_on", r.from).lte("spent_on", r.to).order("spent_on");
      if (p.category) q = q.eq("category", p.category);
      const rows = must(await q) as { spent_on: string; category: string; amount: number; description: string | null; is_void: boolean }[];
      return {
        title: t(lang, "nav.expenses"), subtitle: sub(p),
        columns: [{ key: "date", label: t(lang, "common.date") }, { key: "cat", label: "Turi" }, { key: "amount", label: t(lang, "common.amount"), money: true }, { key: "desc", label: t(lang, "common.notes"), width: 34 }],
        rows: rows.map((x) => ({ date: formatDate(x.spent_on), cat: t(lang, `exp.${x.category}`) + (x.is_void ? " (bekor)" : ""), amount: x.amount, desc: x.description ?? "" })),
        totals: { date: t(lang, "common.total"), amount: rows.filter((x) => !x.is_void).reduce((a, x) => a + x.amount, 0) },
      };
    },
  },
  pnl: {
    roles: ["super_admin", "finance_manager"],
    async build(sb, p, lang) {
      const r = range(p);
      const res = await sb.rpc("pnl_report", { p_from: r.from, p_to: r.to });
      if (res.error) throw new Error(res.error.message);
      const d = res.data as Record<string, number>;
      const lines: [string, string][] = [
        ["Pul tushumi (kassa usuli)", "cash_revenue"], ["Jami daromad (xizmat davri bo‘yicha)", "revenue"], ["Xizmat tannarxi", "cost_of_service"],
        ["Yalpi foyda", "gross_profit"], ["Operatsion xarajatlar", "operating_expenses"], ["Soliqlar", "taxes"], ["Sof foyda", "net_profit"],
      ];
      return {
        title: "P&L", subtitle: sub(p),
        columns: [{ key: "line", label: "Ko‘rsatkich", width: 40 }, { key: "amount", label: t(lang, "common.amount"), money: true }],
        rows: lines.map(([l, k]) => ({ line: l, amount: Number(d[k] ?? 0) })),
      };
    },
  },
  customers: {
    roles: ["super_admin", "commercial_manager", "operations_manager"],
    async build(sb, _p, lang) {
      const rows = must(await sb.from("customers").select("full_name, phone, language, created_at, apartment_members(apartment:apartments(code, number))").order("created_at")) as unknown as { full_name: string; phone: string; language: string; created_at: string; apartment_members: { apartment: { code: string; number: string } }[] }[];
      return {
        title: t(lang, "nav.customers"),
        columns: [{ key: "name", label: t(lang, "common.name"), width: 26 }, { key: "phone", label: t(lang, "common.phone") }, { key: "apts", label: t(lang, "nav.apartments") }, { key: "lang", label: "Til", width: 6 }, { key: "date", label: "Ro‘yxatdan o‘tgan" }],
        rows: rows.map((x) => ({ name: x.full_name, phone: x.phone, apts: x.apartment_members.map((m) => m.apartment.code).join(", "), lang: x.language, date: formatDate(x.created_at) })),
      };
    },
  },
};

export function defaultRange() {
  const to = tashkentToday();
  return { from: addDays(to, -29), to };
}
