import Link from "next/link";
import { Check, Undo2, Camera } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { addDays, formatDate, formatDateTime, shiftDate } from "@/lib/format";
import { PageHeader, Tabs } from "@/components/panel/page";
import { Card } from "@/components/ui/card";
import { Badge, STATUS_TONE } from "@/components/ui/badge";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { LiveRefresh } from "@/components/panel/live-refresh";
import { reviewTask } from "../tasks/actions";

export const metadata = { title: "Muammolar" };

const REASON: Record<string, string> = {
  far_from_building: "binodan uzoqda olingan",
  duplicate_photo: "takroriy rasm",
  stale_capture_time: "eski vaqtli rasm",
};

export default async function ProblemsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requireStaff(["super_admin", "operations_manager"]);
  const { t } = await getT();
  const sp = await searchParams;
  const tab = sp.tab ?? "problem";
  const since = addDays(shiftDate(), -7);
  const sb = await createClient();
  const sel = "id, task_date, status, problem, note, completed_at, needs_cleanup, apartment:apartments(id, code, number, building:buildings(number, complex:residential_complexes(name))), employee:employees!daily_tasks_employee_id_fkey(full_name), photos:task_photos(storage_path, is_suspicious, suspicious_reason)";
  let q = sb.from("daily_tasks").select(sel).gte("task_date", since).order("task_date", { ascending: false }).limit(100);
  if (tab === "problem") q = q.eq("status", "problem");
  else if (tab === "missed") q = q.eq("status", "pending").lt("task_date", shiftDate());
  else if (tab === "not_placed") q = q.eq("status", "not_placed");
  else if (tab === "suspicious") {
    const { data: ids } = await sb.from("task_photos").select("task_id").eq("is_suspicious", true).limit(200);
    q = q.in("id", (ids ?? []).map((x) => x.task_id).concat("00000000-0000-0000-0000-000000000000"));
  }
  const { data } = await q;
  type R = { id: string; task_date: string; status: string; problem: string | null; note: string | null; completed_at: string | null; needs_cleanup: boolean;
    apartment: { id: string; code: string; number: string; building: { number: string; complex: { name: string } } }; employee: { full_name: string } | null;
    photos: { storage_path: string; is_suspicious: boolean; suspicious_reason: string | null }[] };
  const rows = (data ?? []) as unknown as R[];
  const paths = rows.flatMap((r) => r.photos.map((p) => p.storage_path));
  const signed = paths.length ? (await sb.storage.from("task-photos").createSignedUrls(paths, 600)).data ?? [] : [];
  const urlOf = new Map(signed.map((s) => [s.path, s.signedUrl]));

  return (
    <>
      <LiveRefresh table="daily_tasks" />
      <PageHeader title={t("nav.problems")} description="Oxirgi 7 kun: muammolar, qolib ketgan xonadonlar va shubhali rasmlar" />
      <Tabs active={tab} items={[
        { key: "problem", label: t("task.problem"), href: "/problems?tab=problem" },
        { key: "missed", label: "Qolib ketgan", href: "/problems?tab=missed" },
        { key: "not_placed", label: t("task.not_placed"), href: "/problems?tab=not_placed" },
        { key: "suspicious", label: "Shubhali rasmlar", href: "/problems?tab=suspicious" },
      ]} />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {rows.length === 0 && <Card className="p-10 text-center text-muted md:col-span-3">{t("common.empty")}</Card>}
        {rows.map((r) => (
          <Card key={r.id} className="p-4">
            <div className="flex items-start justify-between gap-2">
              <Link href={`/apartments/${r.apartment.id}`} className="font-bold hover:underline">{r.apartment.building.complex.name}, {r.apartment.building.number}-uy, {r.apartment.number}</Link>
              <Badge tone={STATUS_TONE[r.status]}>{t(`task.${r.status}`)}</Badge>
            </div>
            <p className="text-xs text-muted">{formatDate(r.task_date)} · {r.employee?.full_name} · {formatDateTime(r.completed_at)}</p>
            {r.problem && <p className="mt-2 text-sm font-semibold text-warn">{t(`problem.${r.problem}`)}</p>}
            {r.note && <p className="text-sm">{r.note}</p>}
            {r.needs_cleanup && <Badge tone="red" className="mt-2">Tozalash vazifasi</Badge>}
            <div className="mt-2 flex flex-wrap gap-2">
              {r.photos.map((p) => (
                <a key={p.storage_path} href={urlOf.get(p.storage_path) ?? undefined} target="_blank" rel="noreferrer" className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold ${p.is_suspicious ? "bg-danger/10 text-danger" : "bg-info/10 text-info"}`}>
                  <Camera className="size-3.5" /> {p.is_suspicious ? (REASON[p.suspicious_reason ?? ""] ?? p.suspicious_reason) : "rasm"}
                </a>
              ))}
            </div>
            {(tab === "suspicious" || r.needs_cleanup || r.status === "problem") && (
              <div className="mt-3 flex gap-2">
                <ActionForm action={reviewTask} className="flex-1"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="accept" value="1" /><SubmitButton size="sm" variant="success" className="w-full"><Check /> Qabul</SubmitButton></ActionForm>
                <ActionForm action={reviewTask} className="flex-1"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="accept" value="0" /><SubmitButton size="sm" variant="outline" className="w-full"><Undo2 /> Qayta bajarish</SubmitButton></ActionForm>
              </div>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}
