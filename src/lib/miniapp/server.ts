import "server-only";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getMiniSession } from "@/lib/miniapp-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { errorCode, errorMessage } from "@/lib/errors";

export type MiniCustomer = { id: string; full_name: string; phone: string; language: "uz" | "ru"; accepted_terms_at: string | null; is_blocked: boolean };
export type MiniCtx = { tgId: number; sb: SupabaseClient; customer: MiniCustomer | null };

export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });
export const fail = (code: string, status = 400, lang: "uz" | "ru" = "uz") => json({ error: code, message: errorMessage({ message: code }, lang) }, status);

/**
 * Runs a Mini App API handler for the signed-in Telegram user (session cookie set after
 * server-side initData verification). Uses the service client, so every handler must
 * scope its queries to ctx.customer / ctx.tgId itself.
 */
export async function withMini(
  handler: (ctx: MiniCtx) => Promise<Response>,
  opts: { needCustomer?: boolean; rate?: number } = {},
): Promise<Response> {
  const tgId = await getMiniSession();
  if (!tgId) return fail("unauthorized", 401);
  const sb = createAdminClient();
  const { data: allowed } = await sb.rpc("hit_rate_limit", { p_bucket: `miniapi:${tgId}`, p_max: opts.rate ?? 60, p_window_seconds: 60 });
  if (allowed === false) return fail("rate_limited", 429);
  const { data: customer } = await sb.from("customers").select("id, full_name, phone, language, accepted_terms_at, is_blocked").eq("telegram_id", tgId).maybeSingle();
  if (customer?.is_blocked) return fail("forbidden", 403);
  if (opts.needCustomer && !customer) return fail("not_registered", 403);
  try {
    return await handler({ tgId, sb, customer: (customer as MiniCustomer) ?? null });
  } catch (e) {
    const lang = (customer as MiniCustomer | null)?.language ?? "uz";
    console.error("[miniapp]", e);
    return json({ error: errorCode(e) ?? "internal", message: errorMessage(e, lang) }, 400);
  }
}

/** Throws a Supabase/PostgREST error so withMini turns it into a friendly message. */
export function must<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data;
}

export async function isMember(sb: SupabaseClient, customerId: string, apartmentId: string) {
  const { data } = await sb.from("apartment_members").select("apartment_id").eq("customer_id", customerId).eq("apartment_id", apartmentId).maybeSingle();
  return !!data;
}
