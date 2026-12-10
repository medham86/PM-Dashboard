"use client";

export default function RowsPerPageSelect({ per, options }: { per: number; options: number[] }) {
  return (
    <select
      className="select h-9 min-w-0 w-20"
      defaultValue={String(per)}
      onChange={(e) => {
        const url = new URL(window.location.href);
        url.searchParams.set("per", e.target.value);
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
  );
}
