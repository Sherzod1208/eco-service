import Link from "next/link";
import { UserPlus, Lock, Unlock, KeyRound, ShieldPlus, Pencil } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { formatDate, formatMoney, formatDateTime } from "@/lib/format";
import { PageHeader, Tabs } from "@/components/panel/page";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, THead, TH, TR, TD, EmptyRow } from "@/components/ui/table";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { createEmployee, updateEmployee, setBlocked, changeRole, resetPassword, setPermission } from "./actions";

export const metadata = { title: "Xodimlar" };
const ROLES = ["worker", "operations_manager", "commercial_manager", "finance_manager", "super_admin"];

type Emp = {
  id: string; full_name: string; phone: string | null; position: string; is_reserve: boolean; workload_limit: number;
  base_salary: number; hire_date: string; fire_date: string | null; is_active: boolean; telegram_id: number | null; notes: string | null; is_demo: boolean;
  user: { id: string; email: string; is_active: boolean; blocked_at: string | null; blocked_reason: string | null } | null;
};

export default async function EmployeesPage({ searchParams }: { searchParams: Promise<{ role?: string; status?: string }> }) {
  const me = await requireStaff(["super_admin", "operations_manager", "finance_manager"]);
  const isAdmin = me.role === "super_admin";
  const { t, lang } = await getT();
  const sp = await searchParams;
  const sb = await createClient();
  let q = sb.from("employees").select("id, full_name, phone, position, is_reserve, workload_limit, base_salary, hire_date, fire_date, is_active, telegram_id, notes, is_demo, user:users(id, email, is_active, blocked_at, blocked_reason)").order("position").order("full_name");
  if (sp.role) q = q.eq("position", sp.role);
  if (sp.status === "blocked") q = q.eq("is_active", false); else q = q.eq("is_active", true);
  const { data } = await q;
  const emps = (data ?? []) as unknown as Emp[];

  const { data: loads } = await sb.from("apartments").select("assigned_worker_id").not("assigned_worker_id", "is", null);
  const load = new Map<string, number>();
  for (const l of loads ?? []) load.set(l.assigned_worker_id!, (load.get(l.assigned_worker_id!) ?? 0) + 1);

  const [{ data: perms }, { data: rolePerms }, { data: userPerms }] = isAdmin
    ? await Promise.all([sb.from("permissions").select("code, description").order("code"), sb.from("role_permissions").select("role, permission"), sb.from("user_permissions").select("user_id, permission, granted")])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const effective = (userId: string, role: string) => {
    const set = new Set((rolePerms ?? []).filter((r) => r.role === role).map((r) => r.permission));
    for (const u of (userPerms ?? []).filter((x) => x.user_id === userId)) { if (u.granted) set.add(u.permission); else set.delete(u.permission); }
    return set;
  };

  return (
    <>
      <PageHeader title={t("nav.employees")} description={lang === "ru" ? "Логины, роли, нагрузка и блокировка" : "Loginlar, rollar, yuklama va bloklash"}
        actions={isAdmin && (
          <Dialog title={lang === "ru" ? "Новый сотрудник" : "Yangi xodim"} description={lang === "ru" ? "Создаётся логин для входа" : "Tizimga kirish uchun login yaratiladi"} trigger={<Button><UserPlus /> {t("common.add")}</Button>}>
            <ActionForm action={createEmployee} className="grid gap-3 sm:grid-cols-2">
              <Field label="F.I.Sh." className="sm:col-span-2"><Input name="full_name" required minLength={3} /></Field>
              <Field label="Email (login)"><Input name="email" type="email" required /></Field>
              <Field label={lang === "ru" ? "Пароль" : "Parol"} hint="min 8"><Input name="password" type="text" required minLength={8} /></Field>
              <Field label={t("common.phone")}><Input name="phone" placeholder="+998" /></Field>
              <Field label="Rol"><Select name="role" defaultValue="worker">{ROLES.map((r) => <option key={r} value={r}>{t(`role.${r}`)}</option>)}</Select></Field>
              <Field label={lang === "ru" ? "Оклад (сум)" : "Oylik maosh (so‘m)"}><Input name="base_salary" type="number" min={0} defaultValue={0} /></Field>
              <Field label={lang === "ru" ? "Лимит квартир" : "Xonadonlar limiti"}><Input name="workload_limit" type="number" min={1} defaultValue={400} /></Field>
              <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-2"><input type="checkbox" name="is_reserve" className="size-4 accent-[#219653]" /> {lang === "ru" ? "Резервный сотрудник" : "Zaxira xodim"}</label>
              <SubmitButton className="sm:col-span-2">{t("common.save")}</SubmitButton>
            </ActionForm>
          </Dialog>
        )}
      />
      <Tabs active={sp.status === "blocked" ? "blocked" : sp.role ?? "all"} items={[
        { key: "all", label: t("common.all"), href: "/employees" },
        ...ROLES.map((r) => ({ key: r, label: t(`role.${r}`), href: `/employees?role=${r}` })),
        { key: "blocked", label: lang === "ru" ? "Заблокированные" : "Bloklanganlar", href: "/employees?status=blocked" },
      ]} />
      <Card className="overflow-hidden">
        <Table>
          <THead><tr><TH>{t("common.employee")}</TH><TH>Rol</TH><TH>{lang === "ru" ? "Нагрузка" : "Yuklama"}</TH><TH>{lang === "ru" ? "Оклад" : "Maosh"}</TH><TH>{t("common.status")}</TH><TH className="text-right">{t("common.actions")}</TH></tr></THead>
          <tbody>
            {emps.length === 0 && <EmptyRow cols={6} text={t("common.empty")} />}
            {emps.map((e) => {
              const l = load.get(e.id) ?? 0;
              const pct = Math.min(100, Math.round((l / e.workload_limit) * 100));
              const eff = e.user ? effective(e.user.id, e.position) : new Set<string>();
              return (
                <TR key={e.id}>
                  <TD>
                    <div className="flex items-center gap-3">
                      <span className="grid size-9 place-items-center rounded-xl bg-brand-800 text-sm font-extrabold text-lime">{e.full_name[0]}</span>
                      <div><p className="font-semibold">{e.full_name} {e.is_demo && <Badge tone="yellow">{t("common.demo")}</Badge>}</p><p className="text-xs text-muted">{e.user?.email} · {e.phone ?? "—"}</p></div>
                    </div>
                  </TD>
                  <TD><Badge tone={e.position === "worker" ? "green" : "blue"}>{t(`role.${e.position}`)}</Badge>{e.is_reserve && <Badge tone="lime" className="ml-1">Zaxira</Badge>}</TD>
                  <TD className="min-w-40">
                    {e.position === "worker" ? (<>
                      <div className="flex justify-between text-xs"><span className="font-bold tabular-nums">{l} / {e.workload_limit}</span><span className="text-muted">{pct}%</span></div>
                      <div className="mt-1 h-1.5 rounded-full bg-surface-2"><div className={`h-full rounded-full ${pct > 95 ? "bg-danger" : pct > 80 ? "bg-warn" : "bg-ok"}`} style={{ width: `${pct}%` }} /></div>
                    </>) : <span className="text-xs text-muted">—</span>}
                  </TD>
                  <TD className="tabular-nums">{formatMoney(e.base_salary, lang)}</TD>
                  <TD>
                    {e.is_active ? <Badge tone="green" dot>{lang === "ru" ? "Активен" : "Faol"}</Badge> : <Badge tone="red" dot>{lang === "ru" ? "Заблокирован" : "Bloklangan"}</Badge>}
                    <p className="mt-1 text-[11px] text-muted">{formatDate(e.hire_date)}{e.fire_date && ` → ${formatDate(e.fire_date)}`}</p>
                    {e.user?.blocked_reason && <p className="text-[11px] text-danger">{e.user.blocked_reason}</p>}
                  </TD>
                  <TD>
                    <div className="flex justify-end gap-1">
                      <Link href={`/employees/${e.id}`} className="rounded-lg px-2 py-1 text-xs font-semibold text-info hover:bg-surface-2">{t("common.details")}</Link>
                      <Dialog title={t("common.edit")} trigger={<Button size="sm" variant="ghost" aria-label="Edit"><Pencil /></Button>}>
                        <ActionForm action={updateEmployee} className="grid gap-3 sm:grid-cols-2" resetOnSuccess={false}>
                          <input type="hidden" name="id" value={e.id} />
                          <Field label="F.I.Sh." className="sm:col-span-2"><Input name="full_name" defaultValue={e.full_name} required /></Field>
                          <Field label={t("common.phone")}><Input name="phone" defaultValue={e.phone ?? ""} /></Field>
                          <Field label="Telegram ID"><Input name="telegram_id" defaultValue={e.telegram_id ?? ""} inputMode="numeric" /></Field>
                          <Field label={lang === "ru" ? "Оклад" : "Maosh"}><Input name="base_salary" type="number" defaultValue={e.base_salary} /></Field>
                          <Field label={lang === "ru" ? "Лимит квартир" : "Xonadonlar limiti"}><Input name="workload_limit" type="number" defaultValue={e.workload_limit} /></Field>
                          <Field label={t("common.notes")} className="sm:col-span-2"><Textarea name="notes" defaultValue={e.notes ?? ""} /></Field>
                          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="is_reserve" defaultChecked={e.is_reserve} className="size-4" /> Zaxira xodim</label>
                          <SubmitButton className="sm:col-span-2">{t("common.save")}</SubmitButton>
                        </ActionForm>
                      </Dialog>
                      {isAdmin && e.user && (<>
                        <Dialog title={lang === "ru" ? "Роль и права" : "Rol va ruxsatlar"} wide trigger={<Button size="sm" variant="ghost" aria-label="Permissions"><ShieldPlus /></Button>}>
                          <ActionForm action={changeRole} className="mb-6 flex items-end gap-2" resetOnSuccess={false}>
                            <input type="hidden" name="user_id" value={e.user.id} />
                            <Field label="Rol" className="flex-1"><Select name="role" defaultValue={e.position}>{ROLES.map((r) => <option key={r} value={r}>{t(`role.${r}`)}</option>)}</Select></Field>
                            <SubmitButton variant="outline">{t("common.save")}</SubmitButton>
                          </ActionForm>
                          <ActionForm action={setPermission} className="space-y-2" resetOnSuccess={false}>
                            <input type="hidden" name="user_id" value={e.user.id} />
                            <div className="grid gap-1.5 sm:grid-cols-2">
                              {(perms ?? []).map((p) => (
                                <label key={p.code} className="flex items-start gap-2 rounded-xl border border-line p-2.5 text-sm">
                                  <input type="checkbox" name="perm" value={p.code} defaultChecked={e.position === "super_admin" || eff.has(p.code)} className="mt-0.5 size-4" />
                                  <span><b className="block text-xs">{p.code}</b><span className="text-xs text-muted">{p.description}</span></span>
                                </label>
                              ))}
                            </div>
                            <SubmitButton className="w-full">{t("common.save")}</SubmitButton>
                          </ActionForm>
                        </Dialog>
                        <Dialog title={lang === "ru" ? "Новый пароль" : "Yangi parol"} trigger={<Button size="sm" variant="ghost" aria-label="Password"><KeyRound /></Button>}>
                          <ActionForm action={resetPassword} className="space-y-3">
                            <input type="hidden" name="user_id" value={e.user.id} />
                            <Field label={lang === "ru" ? "Пароль" : "Parol"}><Input name="password" required minLength={8} /></Field>
                            <SubmitButton className="w-full">{t("common.save")}</SubmitButton>
                          </ActionForm>
                        </Dialog>
                        {e.user.id !== me.id && (
                          <Dialog title={e.is_active ? (lang === "ru" ? "Заблокировать" : "Bloklash") : (lang === "ru" ? "Разблокировать" : "Blokdan chiqarish")}
                            description={e.is_active ? (lang === "ru" ? "Доступ будет отозван немедленно" : "Kirish huquqi darhol bekor qilinadi") : undefined}
                            trigger={<Button size="sm" variant={e.is_active ? "ghost" : "success"} aria-label="Block">{e.is_active ? <Lock className="text-danger" /> : <Unlock />}</Button>}>
                            <ActionForm action={setBlocked} className="space-y-3">
                              <input type="hidden" name="user_id" value={e.user.id} />
                              <input type="hidden" name="blocked" value={e.is_active ? "1" : "0"} />
                              {e.is_active && <Field label={lang === "ru" ? "Причина" : "Sabab"}><Textarea name="reason" placeholder="Ishdan bo‘shadi" /></Field>}
                              <SubmitButton variant={e.is_active ? "danger" : "success"} className="w-full">{e.is_active ? (lang === "ru" ? "Заблокировать" : "Bloklash") : (lang === "ru" ? "Разблокировать" : "Blokdan chiqarish")}</SubmitButton>
                            </ActionForm>
                          </Dialog>
                        )}
                      </>)}
                    </div>
                  </TD>
                </TR>
              );
            })}
          </tbody>
        </Table>
      </Card>
      <p className="mt-3 text-xs text-muted">{lang === "ru" ? "Обновлено" : "Yangilangan"}: {formatDateTime(new Date())}</p>
    </>
  );
}
