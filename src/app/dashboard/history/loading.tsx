export default function Loading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <div className="h-8 w-64 animate-pulse rounded-md bg-line/60" />
      <div className="h-24 animate-pulse rounded-lg border border-line bg-card" />
      <div className="h-16 animate-pulse rounded-lg border border-line bg-card" />
      <div className="h-[360px] animate-pulse rounded-lg border border-line bg-card" />
    </div>
  );
}
