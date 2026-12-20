import type { NextRequest } from "next/server";
import { withMini, json, fail, must, isMember } from "@/lib/miniapp/server";

const CATEGORIES = ["missed_pickup", "quality", "worker_behavior", "payment", "other"];

export async function POST(req: NextRequest) {
  return withMini(async ({ sb, customer }) => {
    const b = (await req.json().catch(() => ({}))) as { apartment?: string; category?: string; body?: string };
    const body = (b.body ?? "").trim().slice(0, 2000);
    if (body.length < 3) return fail("text_required");
    if (!b.apartment || !(await isMember(sb, customer!.id, b.apartment))) return fail("not_a_member", 403);
    const category = CATEGORIES.includes(b.category ?? "") ? b.category : "other";
    const id = must(await sb.rpc("create_complaint", { p_customer_id: customer!.id, p_apartment_id: b.apartment, p_category: category, p_body: body }));
    return json({ id });
  }, { needCustomer: true, rate: 10 });
}
