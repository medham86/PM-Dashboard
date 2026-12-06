# PM Dashboard (Next.js + TypeScript + Clerk + Prisma + Neon)

## Setup
1. `npm install`
2. Create a Neon database and a Clerk application. Copy `.env.example` to `.env.local` and fill it in.
3. In Clerk, disable public sign-ups (users are invited by the admin).
4. In Clerk, give yourself the admin role: Users > your user > Public metadata:
   `{ "role": "admin" }`   (other values: `"nfm"`, `"supervisor"`, `"engineer"`; missing/legacy values become `"engineer"`)
5. Create the tables and the first migration (commit the `prisma/migrations` folder):
   `npx prisma migrate dev --name init`
6. Optional sample data: `npm run db:seed`
7. `npm run dev`, then open http://localhost:3000

## Give a user access
Admins and supervisors see every region. NFMs and engineers see only their `UserScope`
(whole region or selected sub-regions); engineers also see work orders where `technicianId`
is their Clerk id. NFMs can edit/add sites inside scope. Supervisors are read-only everywhere.
Engineers are read-only inside scope. Manage users and scopes at `/admin/users`.

## Deploy to Vercel
- Import the repo, add the same env vars from `.env.example`.
- `vercel-build` runs `prisma migrate deploy` before building, so commit your migrations.
- The import page sets `maxDuration = 60`. Check your Vercel plan's function limit.

## Structure
- `prisma/schema.prisma`    Site, Generator, WorkOrder (PM and EM), EmReading, UserScope, ImportLog
- `src/lib/import/`         Excel parsing: header matching by name, dirty-cell normalisers
- `src/lib/permissions.ts`  role normalisation, capabilities, `workOrderScope()`, region access
- `src/lib/auth.ts`         Clerk-backed viewer/auth wrappers; re-exports the role helpers
- `src/app/admin/import/`   check-then-import flow (server action)
- `src/app/dashboard/`      KPIs by status/region, paginated sites table

## Next steps
EM: generators table UI, monthly Vercel Cron that creates EM work orders, engineer mobile form.
Also: Recharts charts and technician assignment screens.

## Roles
| Role | Dashboard / sites | Edit / add site | Export | Import / template | Users |
|---|---|---|---|---|---|
| admin | everything | yes | yes | yes | yes |
| nfm | scoped regions | yes (inside scope) | yes | no | no |
| supervisor | everything, read-only | no | yes | no | no |
| engineer | scope + assigned work orders, read-only | no | yes | no | no |

## Checks
- Role/permission checks: `npx tsx scripts/check-roles.ts`
- Import tests (opt in, uses temporary `ZZTEST...` rows): `$env:ALLOW_TEST_DB="1"; npx tsx scripts/test-import.ts`
- Role migration (dry run; add `--apply` only after review): `npx tsx scripts/migrate-roles.ts`

## Reset & restore (admin)
- Admin page: `/admin/reset` (also linked from Import page). Modes: replace one FY (delete only PM WOs for that FY) or wipe everything (delete all EM readings, WOs, generators, sites). Never deletes `UserScope` or `AuditLog`.
- Download backup from the page (uses `GET /api/backup?mode=A|B&fy=...`, admin only). Backups are gzip JSON of affected rows. Large backups may hit Vercel limits; use a Neon branch as extra safety.
- Restore tool (test on a copy DB): `npx tsx scripts/restore-backup.ts <backup.json.gz>` (dry run), add `--apply` to write, add `--replace` to clear target tables first if non-empty. Documented for recovery after a reset.

## Language
English by default; the header button switches to Arabic (RTL) and is remembered in a cookie.
Text lives in `src/lib/i18n/dict.ts`.

## After pulling this update
Schema includes `AuditLog` and the NFM review fields (`pmQi`, `nfmAuditor`, `pkgIssueDetails`, `nfmSnag`).
Apply it with `npx prisma migrate dev` (or `npx prisma db push` if this project is not using migrations yet).
