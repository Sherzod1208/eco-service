import { NextResponse, type NextRequest } from "next/server";
import { getProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getLang } from "@/lib/i18n/server";
import { REPORTS } from "@/lib/reports";
import { toPdf, toXlsx } from "@/lib/export";

export async function GET(req: NextRequest, ctx: { params: Promise<{ report: string }> }) {
  const { report } = await ctx.params;
  const profile = await getProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const def = REPORTS[report];
  if (!def) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (profile.role !== "super_admin" && !def.roles.includes(profile.role)) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const params = Object.fromEntries(req.nextUrl.searchParams.entries());
  const sb = await createClient(); // RLS applies to exports too
  const data = await def.build(sb, params, await getLang());
  const name = `eco-service-${report}-${new Date().toISOString().slice(0, 10)}`;
  if (params.format === "pdf") {
    return new NextResponse(new Uint8Array(await toPdf(data)), { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${name}.pdf"` } });
  }
  return new NextResponse(new Uint8Array(await toXlsx(data)), {
    headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${name}.xlsx"` },
  });
}
