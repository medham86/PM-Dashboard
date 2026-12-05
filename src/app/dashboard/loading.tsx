export default function Loading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-live="polite">
      <div className="h-8 w-48 animate-pulse rounded-md bg-line/60" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-28 animate-pulse rounded-lg border border-line bg-card" />
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="h-72 animate-pulse rounded-lg border border-line bg-card" />
        <div className="h-72 animate-pulse rounded-lg border border-line bg-card" />
      </div>
      <div className="h-64 animate-pulse rounded-lg border border-line bg-card" />
    </div>
  );
}
