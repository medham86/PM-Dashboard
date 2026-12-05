export default function Loading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <div className="h-8 w-40 animate-pulse rounded-md bg-line/60" />
      <div className="h-10 w-full max-w-xl animate-pulse rounded-md border border-line bg-card" />
      <div className="h-40 animate-pulse rounded-lg border border-line bg-card" />
      <div className="h-56 animate-pulse rounded-lg border border-line bg-card" />
    </div>
  );
}
