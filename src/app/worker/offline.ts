"use client";
/**
 * Offline support for the worker app.
 * - The last task list confirmed by the server is cached (with a timestamp). Offline,
 *   only those cached tasks are shown; no new tasks are ever created on the device.
 * - Actions taken offline are queued in IndexedDB together with the photo blob and
 *   replayed on reconnect. Each action has a client_op_id so a replay is idempotent,
 *   and the server re-checks the subscription before accepting it.
 */
export type QueuedOp = {
  opId: string;
  taskId: string;
  action: "done" | "not_placed" | "problem";
  qrToken?: string;
  problem?: string;
  note?: string;
  clientTime: string;
  photo?: Blob;
  photoSha?: string;
  lat?: number;
  lng?: number;
  accuracy?: number;
};

const DB = "eco-worker";
const STORE = "ops";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "opId" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function enqueue(op: QueuedOp) {
  const db = await open();
  await new Promise<void>((res, rej) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(op);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

export async function listQueue(): Promise<QueuedOp[]> {
  const db = await open();
  return new Promise((res, rej) => {
    const req = db.transaction(STORE).objectStore(STORE).getAll();
    req.onsuccess = () => res((req.result as QueuedOp[]).sort((a, b) => a.clientTime.localeCompare(b.clientTime)));
    req.onerror = () => rej(req.error);
  });
}

export async function removeOp(opId: string) {
  const db = await open();
  await new Promise<void>((res) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(opId);
    tx.oncomplete = () => res();
  });
}

const CACHE_KEY = "eco-worker-cache";
export function saveCache(data: unknown) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), data })); } catch {}
}
export function loadCache<T>(maxAgeHours = 12): { at: number; data: T } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    if (Date.now() - v.at > maxAgeHours * 3600_000) return null;
    return v;
  } catch { return null; }
}

/** Downscale to max 1600px JPEG and hash the exact uploaded bytes (SHA-256). */
export async function preparePhoto(file: File): Promise<{ blob: Blob; sha: string }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  // stamp server-verifiable context onto the photo
  const stamp = new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Tashkent", dateStyle: "short", timeStyle: "medium" }).format(new Date());
  ctx.fillStyle = "rgba(16,44,37,0.75)";
  ctx.fillRect(0, canvas.height - 36, canvas.width, 36);
  ctx.fillStyle = "#A9E86C";
  ctx.font = "bold 18px sans-serif";
  ctx.fillText(`ECO SERVICE · ${stamp}`, 12, canvas.height - 12);
  const blob: Blob = await new Promise((r) => canvas.toBlob((b) => r(b!), "image/jpeg", 0.82));
  const sha = await sha256(blob);
  return { blob, sha };
}

export async function sha256(blob: Blob) {
  const buf = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function uuid() {
  return crypto.randomUUID();
}
