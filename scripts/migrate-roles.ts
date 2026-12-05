import { createClerkClient } from "@clerk/backend";
import "dotenv/config";

const apply = process.argv.includes("--apply");
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY! });

function mapRole(r: unknown): string | null {
  if (r === "supervisor") return "nfm";
  if (r === "technician") return "engineer";
  if (r === "user") return "engineer";
  if (r === null || r === undefined || r === "") return "engineer";
  return null;
}

async function main() {
  if (!process.env.CLERK_SECRET_KEY) {
    console.error("Missing CLERK_SECRET_KEY");
    process.exit(1);
  }
  let offset = 0;
  const limit = 100;
  const changes: { id: string; email: string; from: string; to: string }[] = [];
  for (;;) {
    const res = await clerk.users.getUserList({ limit, offset });
    const users = res.data ?? [];
    if (!users.length) break;
    for (const u of users) {
      const meta = (u.publicMetadata ?? {}) as Record<string, unknown>;
      const from = typeof meta.role === "string" ? meta.role : "(none)";
      const to = mapRole(meta.role);
      if (to && to !== from) {
        const email = u.emailAddresses?.[0]?.emailAddress ?? "";
        changes.push({ id: u.id, email, from, to });
        if (apply) {
          await clerk.users.updateUserMetadata(u.id, { publicMetadata: { ...meta, role: to } });
        }
      }
    }
    if (users.length < limit) break;
    offset += limit;
  }
  console.table(changes);
  console.log(apply ? `Applied ${changes.length} change(s).` : `DRY-RUN: ${changes.length} change(s) would be made. Re-run with --apply to write.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
