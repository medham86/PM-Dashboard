# PM Dashboard — Design System (Source of Truth)

**Date:** 2026-12-04  
**Project:** Next.js 15 (App Router), TypeScript, Tailwind CSS v4, Prisma 6, Clerk, Neon Postgres. Bilingual **EN (LTR)** / **AR (RTL)** via custom i18n (`src/lib/i18n/dict.ts`, `getT()`/`useT()`).  
**Goal:** Polished, professional, enterprise-grade **visual + UX** only. **No** changes to data logic, queries, server actions, routes, permissions, or i18n keys/props (add new keys only in both `en` and `ar` if a new user-facing string is required).

## UI/UX skill (Step 0)
- **ui-ux-pro-max:** installed/available in this session (used via `search.py --design-system`).  
- **Adaptation note (required):** The skill output suggested a different palette/font (Dark Mode OLED greens + Fira). This project **must** keep:
  - Brand accent **teal**: light `#0f6e8c` / dark `#4fb4d4` (`--acc`)
  - Semantic status colors unchanged: `ok` (green), `run` (blue), `late` (red), `plan` (amber), `none` (grey) as defined in `src/app/globals.css`
  - Font **Cairo** (already loaded)
  - Existing CSS variable architecture in `globals.css` is preserved; we refine usage, states, spacing, motion, and components around it.

## Tone
Sober, analytical, trustworthy. No playful gradients beyond existing brand header gradient, no glassmorphism, no emoji as UI icons. Minimal chrome.

## Color (authoritative)
Use existing tokens from `src/app/globals.css` (`@theme inline` + theme classes):
- Light: `--bg #eef3f6`, `--card #ffffff`, `--ink #1b2a32`, `--mut #5f717b`, `--line #d7e1e6`, `--acc #0f6e8c`
- Dark (`.theme-dark`): `--bg #0d171b`, `--card #152328`, `--ink #e6f0f4`, `--mut #9ab2bd`, `--line #28414b`, `--acc #4fb4d4`
- Status: `--ok`, `--run`, `--late`, `--plan`, `--none` (and dark overrides). **Never** use status color as the only indicator (always pair with text/label/badge text).
- Charts: prefer semantic tokens; if hard-coded hex exists in chart code, prefer migrating to CSS vars where practical; any remaining justified hex must be documented in the PR/report (goal: minimize).
- Contrast: **WCAG 2.2 AA** — text >= 4.5:1, UI components/graphics meaningful boundaries >= 3:1 in **both** themes. Verify `--mut` on `--bg`/`--card`.

## Typography
- Font family: **Cairo** only (`font-family: "Cairo", "Segoe UI", sans-serif`).
- Scale (use consistently): **12 / 13 / 14 (body) / 16 / 20 / 24 / 30** px (Tailwind arbitrary values allowed when needed).
- Weights: **400, 600, 800** only.
- Numbers/dates/site codes: **`tabular-nums`** everywhere numeric/data tables/charts/KPIs.
- Arabic: **line-height >= 1.7** for body paragraphs where Arabic is dominant; **no letter-spacing** changes that harm Arabic. Mixed content: keep numbers/codes LTR-safe (`dir="ltr"` or `unicode-bidi: isolate` where appropriate).
- Page title pattern: one **`h1`** per page. Section titles: `text-sm font-bold` (14px) or `text-base font-semibold` per hierarchy (avoid random sizes).

## Spacing & layout
- Scale: **4 / 8 / 12 / 16 / 24 / 32** (prefer Tailwind steps aligned to these).
- Page container: **max-width 1240px**, gutters **16px** mobile / **24px** desktop (`.wrap` already ~1200px; align to 1240px intent where easy, do not break layouts unexpectedly).
- Panel gap: **16px** between cards/sections (`gap-4` default; use `gap-6` only for major sections).
- Card padding: **p-4** KPI-like, **p-5** panels (current convention) — keep consistent.
- Forms: **2 columns** on `sm+` grid where appropriate, **1 column** mobile; label above field; gap **16px**.

## Radius
- Scale only: **4px (sm)**, **6px (md)**, **8px (lg)** via CSS vars `--radius-sm/md/lg`, `--radius`.
- Use: badges/small pills **sm**; controls (inputs, selects, buttons) **md**; cards/panels/modals/sheets **lg**.
- **Circles only** for: donut chart center/segments context visuals, timeline markers, legend/status dots, avatar. Progress/stack bars: **radius <= 2px** (`rounded-sm`) — not pills unless explicitly a pill badge.
- Existing allowed exceptions to preserve unless conflicting: `NavLinks` active/hover affordances may use `rounded-md`, SiteSearch dropdown `rounded-md`, AppShell “PM” logo tile may be `rounded-md`, Clerk avatar circular.

## Elevation & borders
- **1px** borders using `--line` (or semantic borders like `--late` for error states).  
- Shadows: **`shadow-sm` maximum**. No large soft shadows, no glow effects as decoration.

## Icons
- One consistent **inline SVG** set style (current codebase uses inline SVGs). Do **not** introduce emoji. If adding `lucide-react` later, it must be tree-shaken and documented; **prefer** extending existing inline SVG patterns unless a clear gap exists. (No new dependency in this pass unless unavoidable — document if added.)

## Motion
- **120–200ms**, `ease-out` for hover/focus/open/close affordances only.
- **`prefers-reduced-motion: reduce`**: disable non-essential transitions/animations (respect existing rules in `globals.css`; extend to any new motion).
- No bouncing, no scaling cards on hover, no parallax.

## Focus & interaction
- Visible focus: **2px** outline/ring using `--acc` with offset (already partially defined; ensure all interactive elements).  
- Hit targets: **>= 32px** height for controls where practical; **>= 44px** on touch contexts for primary actions where feasible (buttons/links).  
- `cursor-pointer` on clickable non-button elements only when appropriate (buttons/links already).  

## Components (rules)
- **Buttons:** primary = filled `--acc`, text white; secondary = outline `--acc`/transparent bg; ghost = subtle. Height `h-9` (36px), px-3, text-sm font-semibold, radius `md`. No scale/shadow animation.
- **Inputs/selects:** h-9, px-3, text-sm, radius `md`, border `--line`, bg `--card`; focus ring `--acc`. Native selects: `appearance-none`, custom chevron, logical padding `ps-3 pe-8`, chevron at inline-end (flip in RTL via `[dir="rtl"] .select`).
- **Badges/status pills:** height ~24px, px-2, text-xs font-semibold, radius `sm`, text white on status bg (or semantic bg) — **always include text label** (not color alone).
- **Tables:** wrapper `rounded-lg border border-line overflow-x-auto shadow-sm` (max). Header: bg `--bg` at ~60% opacity feel or solid muted strip, `py-2.5 px-3`, text-xs font-semibold text-muted, `text-start`. Body: `py-2 px-3`, bottom border `--line`, hover row `bg-black/[0.03]` light / `bg-white/[0.04]` dark (subtle). `tabular-nums` for numbers. Sticky header where useful.
- **Cards/Panels:** `rounded-lg`, border `--line`, `shadow-sm`, padding per above.
- **SiteSearch dropdown:** `rounded-md`, border, `shadow-md`, max-h with scroll.

## States (required UX)
- **Loading:** `loading.tsx` for `/dashboard`, `/dashboard/sites`, `/dashboard/history`, `/dashboard/due` with skeletons matching real layout (no CLS).  
- **Empty:** friendly message + optional action (e.g. clear filters).  
- **Error:** `error.tsx` with retry where missing (admin/dashboard areas noted).  
- **Async feedback (inline edit):** non-blocking; show subtle saved (e.g. check/icon text) ~1.5s or failed message inline; never `alert()` for normal flow where avoidable (keep existing behavior only if required — prefer inline).  
- **Forms:** disabled submit while pending, inline errors via `aria-describedby`, confirm destructive actions with clear consequence.

## RTL/LTR
- Use logical properties: `ms-* me-* ps-* pe-* text-start text-end border-s border-e start-* end-*`.  
- Directional icons (chevrons/arrows) must flip in RTL (`rtl:rotate-180` or conditional).  
- Site codes, numbers, dates in tables remain readable: use `dir="ltr"` / `unicode-bidi: isolate` for code cells when helpful.

## Accessibility (WCAG 2.2 AA)
- Landmarks: `header`, `nav`, `main`, one `h1` per page.  
- Every form control has a label; errors linked via `aria-describedby`.  
- Tables: `scope="col"` on headers.  
- Async: `aria-live` for search results / save feedback where appropriate.  
- Color never sole indicator (badges/text).  
- Focus visible on all interactive elements.

## Density (tables)
- Optional density toggle (comfortable/compact) stored in `localStorage` for sites/due tables if feasible without heavy refactor; default comfortable. Must not break filters/export.

## “Do not do”
- Do not change Prisma schema usage patterns, server actions, API route semantics, auth logic, calc/rules libraries.
- Do not remove existing i18n keys; do not hardcode new user strings outside dict (add both locales).
- Do not add heavy dependencies without explicit need + documentation (this task prefers none).
