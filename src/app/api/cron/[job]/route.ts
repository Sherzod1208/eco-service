import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchNotifications } from "@/lib/notifications";

/**
 * Scheduled jobs (Vercel Cron, see vercel.json). Every job is idempotent:
 * tasks are unique per apartment/day and notifications carry a dedupe key,
 * so a retry or a double trigger never creates duplicates.
 */
const JOBS: Record<string, (sb: ReturnType<typeof createAdminClient>) => Promise<unknown>> = {
  "evening-reminders": async (sb) => (await sb.rpc("queue_evening_reminders")).data,
  "daily-tasks": async (sb) => (await sb.rpc("generate_daily_tasks")).data,
  "absent-check": async (sb) => (await sb.rpc("flag_absent_workers")).data,
  "expiry-reminders": async (sb) => ({ expired: (await sb.rpc("expire_subscriptions")).data, reminders: (await sb.rpc("queue_expiry_reminders")).data }),
  "dispatch": async () => null,
};

function authorized(req: NextRequest) {
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${env().CRON_SECRET}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function handle(req: NextRequest, ctx: { params: Promise<{ job: string }> }) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { job } = await ctx.params;
  const fn = JOBS[job];
  if (!fn) return NextResponse.json({ error: "unknown job" }, { status: 404 });
  const sb = createAdminClient();
  const result = await fn(sb);
  const sent = await dispatchNotifications(500);
  return NextResponse.json({ job, result, notifications: sent });
}

export const GET = handle;
export const POST = handle;
