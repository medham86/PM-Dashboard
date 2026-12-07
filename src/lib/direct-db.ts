import { PrismaClient } from "@prisma/client";

export function createDirectPrisma(): PrismaClient {
  const datasourceUrl = process.env.DIRECT_URL;
  if (!datasourceUrl) throw new Error("DIRECT_URL is required for direct database operations");
  return new PrismaClient({ datasourceUrl });
}

export async function withDirectPrisma<T>(fn: (client: PrismaClient) => Promise<T>): Promise<T> {
  const client = createDirectPrisma();
  try {
    return await fn(client);
  } finally {
    await client.$disconnect();
  }
}
