/** Instant feedback while a panel page loads its data. */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Yuklanmoqda" className="animate-pulse">
      <div className="mb-2 h-8 w-56 rounded-lg bg-line" />
      <div className="mb-6 h-4 w-32 rounded bg-line" />
      <div className="mb-4 h-11 w-full rounded-xl bg-line/70" />
      <div className="space-y-3 rounded-2xl border border-line p-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-10 rounded-lg bg-line/60" />
        ))}
      </div>
    </div>
  );
}
