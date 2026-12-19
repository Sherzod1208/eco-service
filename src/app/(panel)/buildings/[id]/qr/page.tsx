import QRCode from "qrcode";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PrintButton } from "@/components/panel/print-button";

export const metadata = { title: "QR-kodlar" };

/** Printable sheet of individual apartment QR stickers. */
export default async function BuildingQr({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ entrance?: string }> }) {
  await requireStaff(["super_admin", "commercial_manager", "operations_manager"]);
  const { id } = await params;
  const sp = await searchParams;
  const sb = await createClient();
  let q = sb.from("apartment_overview").select("id, code, number, floor, entrance_number, qr_token, complex_name, building_number, entrance_id").eq("building_id", id).order("sort_key");
  if (sp.entrance) q = q.eq("entrance_id", sp.entrance);
  const { data } = await q;
  if (!data?.length) notFound();
  const items = await Promise.all(data.map(async (a) => ({ ...a, svg: await QRCode.toString(a.qr_token, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#102C25" } }) })));
  return (
    <div className="bg-white text-black">
      <div className="no-print mb-4 flex items-center justify-between">
        <h1 className="text-xl font-extrabold">{data[0].complex_name}, {data[0].building_number}-uy — {data.length} ta QR</h1>
        <PrintButton />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 print:grid-cols-4">
        {items.map((a) => (
          <div key={a.id} className="break-inside-avoid rounded-2xl border-2 border-[#102C25] p-3 text-center">
            <p className="text-[10px] font-extrabold tracking-widest text-[#219653]">ECO SERVICE</p>
            <div className="mx-auto my-1 w-32" dangerouslySetInnerHTML={{ __html: a.svg }} />
            <p className="text-2xl font-extrabold leading-none">{a.number}</p>
            <p className="text-[10px]">{a.entrance_number}-pod’yezd · {a.floor}-qavat</p>
            <p className="mt-1 font-mono text-[9px] text-gray-500">{a.code} · {a.qr_token}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
