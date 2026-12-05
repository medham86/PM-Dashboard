export default function Loading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <div className="h-8 w-56 animate-pulse rounded-md bg-line/60" />
      <div className="flex flex-wrap gap-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-9 w-40 animate-pulse rounded-md border border-line bg-card" />
        ))}
      </div>
      <div className="h-[420px] animate-pulse rounded-lg border border-line bg-card" />
    </div>
  );
}
