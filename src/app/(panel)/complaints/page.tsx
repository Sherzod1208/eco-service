import Link from "next/link";
import { Camera } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { formatDate, formatDateTime } from "@/lib/format";
import { PageHeader, Tabs } from "@/components/panel/page";
import { Card } from "@/components/ui/card";
import { Badge, STATUS_TONE } from "@/components/ui/badge";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Select, Textarea } from "@/components/ui/input";
import { LiveRefresh } from "@/components/panel/live-refresh";
import { updateComplaint } from "../tasks/actions";

export const metadata = { title: "Shikoyatlar" };

export default async function ComplaintsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireStaff(["super_admin", "operations_manager", "commercial_manager"]);
  const { t } = await getT();
  const sp = await searchParams;
  const status = sp.status ?? "open";
  const sb = await createClient();
  const { data } = await sb.from("complaints").select("id, category, body, status, resolution, created_at, resolved_at, customer:customers(full_name, phone), apartment:apartments(id, code, number, building:buildings(number, complex:residential_complexes(name))), task:daily_tasks(id, task_date, status, completed_at, qr_verified, geo_verified, geo_distance_m, employee:employees!daily_tasks_employee_id_fkey(full_name), photos:task_photos(storage_path, uploaded_at))")
    .eq("status", status).order("created_at", { ascending: false }).limit(100);
  type R = { id: string; category: string; body: string; status: string; resolution: string | null; created_at: string;
    customer: { full_name: string; phone: string } | null; apartment: { id: string; code: string; number: string; building: { number: string; complex: { name: string } } } | null;
    task: { id: string; task_date: string; status: string; completed_at: string | null; qr_verified: boolean; geo_verified: boolean; geo_distance_m: number | null; employee: { full_name: string } | null; photos: { storage_path: string; uploaded_at: string }[] } | null };
  const rows = (data ?? []) as unknown as R[];
  const paths = rows.flatMap((r) => r.task?.photos.map((p) => p.storage_path) ?? []);
  const signed = paths.length ? (await sb.storage.from("task-photos").createSignedUrls(paths, 600)).data ?? [] : [];
  const urlOf = new Map(signed.map((s) => [s.path, s.signedUrl]));

  return (
    <>
      <LiveRefresh table="complaints" />
      <PageHeader title={t("nav.complaints")} description="Har bir shikoyatda dalillar: xizmat rasmi, xodim, server vaqti va QR tasdiq" />
      <Tabs active={status} items={["open", "in_progress", "resolved", "rejected"].map((s) => ({ key: s, label: t(`complaint.${s}`), href: `/complaints?status=${s}` }))} />
      <div className="grid gap-3 lg:grid-cols-2">
        {rows.length === 0 && <Card className="p-10 text-center text-muted lg:col-span-2">{t("common.empty")}</Card>}
        {rows.map((r) => (
          <Card key={r.id} className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-bold">{r.customer?.full_name} <span className="text-xs font-normal text-muted">{r.customer?.phone}</span></p>
                {r.apartment && <Link href={`/apartments/${r.apartment.id}`} className="text-xs text-info hover:underline">{r.apartment.building.complex.name}, {r.apartment.building.number}-uy, {r.apartment.number} · {r.apartment.code}</Link>}
              </div>
              <Badge tone={STATUS_TONE[r.status]}>{t(`complaint.${r.status}`)}</Badge>
            </div>
            <p className="mt-3 rounded-xl bg-surface-2 p-3 text-sm">{r.body}</p>
            <p className="mt-1 text-[11px] text-muted">{formatDateTime(r.created_at)} · {r.category}</p>
            {r.task && (
              <div className="mt-3 rounded-xl border border-line p-3 text-xs">
                <p className="font-bold">Dalil: {formatDate(r.task.task_date)} smenasi</p>
                <p>Status: <Badge tone={STATUS_TONE[r.task.status]}>{t(`task.${r.task.status}`)}</Badge> · Xodim: {r.task.employee?.full_name ?? "—"} · Server vaqti: {formatDateTime(r.task.completed_at)} · Joylashuv: {r.task.geo_verified || r.task.qr_verified ? "✓" : r.task.geo_distance_m != null ? `${r.task.geo_distance_m} m uzoqda` : "—"}</p>
                <div className="mt-1 flex gap-2">{r.task.photos.map((p) => <a key={p.storage_path} href={urlOf.get(p.storage_path) ?? undefined} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-semibold text-info"><Camera className="size-3.5" />rasm</a>)}</div>
              </div>
            )}
            <ActionForm action={updateComplaint} className="mt-3 space-y-2" resetOnSuccess={false}>
              <input type="hidden" name="id" value={r.id} />
              <Field label="Yechim"><Textarea name="resolution" defaultValue={r.resolution ?? ""} placeholder="Qanday hal qilindi" /></Field>
              <div className="flex gap-2">
                <Select name="status" defaultValue={r.status} className="flex-1">{["open", "in_progress", "resolved", "rejected"].map((s) => <option key={s} value={s}>{t(`complaint.${s}`)}</option>)}</Select>
                <SubmitButton>{t("common.save")}</SubmitButton>
              </div>
            </ActionForm>
          </Card>
        ))}
      </div>
    </>
  );
}
