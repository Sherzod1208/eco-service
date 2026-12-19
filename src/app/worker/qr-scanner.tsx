"use client";
import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { X, Keyboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Camera QR scanner (jsQR). Returns the decoded token. */
export function QrScanner({ onResult, onClose, lang }: { onResult: (token: string) => void; onClose: () => void; lang: "uz" | "ru" }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [manual, setManual] = useState(false);
  const [code, setCode] = useState("");

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopped = false;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (!video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const tick = () => {
          if (stopped || !video.current) return;
          const v = video.current;
          if (v.readyState === v.HAVE_ENOUGH_DATA) {
            canvas.width = v.videoWidth; canvas.height = v.videoHeight;
            ctx.drawImage(v, 0, 0);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const res = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
            if (res?.data) {
              stopped = true;
              navigator.vibrate?.(80);
              onResult(parseToken(res.data));
              return;
            }
          }
          raf = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        setError(lang === "ru" ? "Нет доступа к камере" : "Kameraga ruxsat berilmadi");
        setManual(true);
      }
    })();
    return () => { stopped = true; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, [onResult, lang]);

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black">
      <div className="flex items-center justify-between p-4 text-white">
        <p className="font-bold">{lang === "ru" ? "Сканируйте QR-код двери" : "Eshikdagi QR-kodni skanerlang"}</p>
        <button onClick={onClose} className="rounded-full bg-white/10 p-2" aria-label="Close"><X className="size-5" /></button>
      </div>
      <div className="relative flex-1">
        <video ref={video} playsInline muted className="absolute inset-0 h-full w-full object-cover" />
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="size-64 rounded-3xl border-4 border-lime shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
        </div>
        {error && <p className="absolute inset-x-0 top-4 text-center text-sm text-warn">{error}</p>}
      </div>
      <div className="space-y-2 bg-brand-900 p-4">
        {manual ? (
          <form onSubmit={(e) => { e.preventDefault(); if (code.trim()) onResult(parseToken(code.trim())); }} className="flex gap-2">
            <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder={lang === "ru" ? "Код под QR" : "QR ostidagi kod"} className="bg-white text-black" autoFocus />
            <Button type="submit" variant="lime">OK</Button>
          </form>
        ) : (
          <Button variant="outline" className="w-full" onClick={() => setManual(true)}><Keyboard /> {lang === "ru" ? "Ввести код вручную" : "Kodni qo‘lda kiritish"}</Button>
        )}
      </div>
    </div>
  );
}

/** QR content is either the raw token or a URL ending with ?t=<token>. */
export function parseToken(raw: string) {
  try {
    const u = new URL(raw);
    return u.searchParams.get("t") ?? raw;
  } catch {
    return raw.replace(/\s/g, "").toLowerCase();
  }
}
