# PM Dashboard (Next.js + TypeScript + Clerk + Prisma + Neon)

## Setup
1. `npm install`
2. Create a Neon database and a Clerk application. Copy `.env.example` to `.env.local` and fill it in.
3. In Clerk, disable public sign-ups (users are invited by the admin).
4. In Clerk, give yourself the admin role: Users > your user > Public metadata:
   `{ "role": "admin" }`   (other values: `"supervisor"`, `"technician"`, or nothing for a normal user)
5. Create the tables and the first migration (commit the `prisma/migrations` folder):
   `npx prisma migrate dev --name init`
6. Optional sample data: `npm run db:seed`
7. `npm run dev`, then open http://localhost:3000

## Give a user access
Admins see everything. Others see only what is in `UserScope` (region or region + sub-region);
technicians also see work orders where `technicianId` is their Clerk id.
Until there is an admin screen for this, add rows in `npx prisma studio`.

## Deploy to Vercel
- Import the repo, add the same env vars from `.env.example`.
- `vercel-build` runs `prisma migrate deploy` before building, so commit your migrations.
- The import page sets `maxDuration = 60`. Check your Vercel plan's function limit.

## Structure
- `prisma/schema.prisma`    Site, Generator, WorkOrder (PM and EM), EmReading, UserScope, ImportLog
- `src/lib/import/`         Excel parsing: header matching by name, dirty-cell normalisers
- `src/lib/auth.ts`         roles (Clerk metadata) and `workOrderScope()`, the server-side permission filter
- `src/app/admin/import/`   check-then-import flow (server action)
- `src/app/dashboard/`      KPIs by status/region, paginated sites table

## Next steps
EM: generators table UI, monthly Vercel Cron that creates EM work orders, technician mobile form.
Also: admin screen for scopes and technician assignment, Recharts charts, Excel export.


## Roles
| Role | Dashboard / sites | Edit status, add site, export, template | Import Excel |
|---|---|---|---|
| admin | everything | yes | yes |
| supervisor | only their `UserScope` regions | yes (inside their regions) | no |
| technician | their scope + assigned work orders | no | no |
| user | their `UserScope` regions | no | no |

## Language
English by default; the header button switches to Arabic (RTL) and is remembered in a cookie.
Text lives in `src/lib/i18n/dict.ts`.

## After pulling this update
Adds the `AuditLog` table, so run: `npx prisma migrate dev --name audit_log`
