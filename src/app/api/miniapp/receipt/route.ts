import { createHash, randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { withMini, json, fail, must } from "@/lib/miniapp/server";

const MAX = 10 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };

/** Uploads a payment receipt for the customer's own pending request. A receipt is never proof of payment. */
export async function POST(req: NextRequest) {
  return withMini(async ({ sb, customer }) => {
    const fd = await req.formData().catch(() => null);
    const requestId = String(fd?.get("request") ?? "");
    const file = fd?.get("file");
    if (!(file instanceof File) || !TYPES[file.type] || file.size === 0 || file.size > MAX) return fail("receipt_invalid");
    const { data: pr } = await sb.from("payment_requests").select("id, status").eq("id", requestId).eq("customer_id", customer!.id).maybeSingle();
    if (!pr) return fail("not_found", 404);
    if (pr.status !== "pending") return fail("already_processed");
    const bytes = Buffer.from(await file.arrayBuffer());
    const ext = TYPES[file.type];
    if (ext === "pdf" && bytes.subarray(0, 4).toString() !== "%PDF") return fail("receipt_invalid");
    if (ext === "jpg" && !(bytes[0] === 0xff && bytes[1] === 0xd8)) return fail("receipt_invalid");
    if (ext === "png" && bytes.subarray(1, 4).toString() !== "PNG") return fail("receipt_invalid");
    const sha = createHash("sha256").update(bytes).digest("hex");
    const path = `${customer!.id}/${requestId}/${randomUUID()}.${ext}`;
    const up = await sb.storage.from("receipts").upload(path, bytes, { contentType: file.type });
    if (up.error) throw up.error;
    const result = must(await sb.rpc("attach_receipt", { p_request_id: requestId, p_storage_path: path, p_sha256: sha, p_mime: file.type, p_size: bytes.length, p_tg_unique_id: null })) as { duplicate: boolean };
    return json({ ok: true, duplicate: result.duplicate });
  }, { needCustomer: true, rate: 10 });
}
