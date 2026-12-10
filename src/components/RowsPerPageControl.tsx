"use client";

const KEY = "pm-sites-size";

export default function RowsPerPageControl({ size, options, label }: { size: number; options: number[]; label: string }) {
  return (
    <label className="flex items-center gap-2 text-sm text-muted">
      <span className="whitespace-nowrap">{label}</span>
      <select
        className="select h-9 min-w-0 w-20"
        defaultValue={String(size)}
        onChange={(e) => {
          const v = e.target.value;
          try {
            localStorage.setItem(KEY, v);
            document.cookie = `pm_sites_size=${v}; path=/; max-age=31536000; samesite=lax`;
          } catch {}
          const url = new URL(window.location.href);
          url.searchParams.set("size", v);
          url.searchParams.set("page", "1");
          window.location.href = url.toString();
        }}
      >
        {options.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
}
