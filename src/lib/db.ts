import { PrismaClient, Prisma } from "@prisma/client";

const g = globalThis as unknown as { prisma?: ReturnType<typeof createClient> };

function createClient() {
  const base = new PrismaClient();
  return base.$extends({
    query: {
      $allOperations: async ({ args, query, operation, model }) => {
        const delays = [500, 1500, 3000];
        for (let attempt = 0; attempt <= delays.length; attempt++) {
          try {
            return await query(args);
          } catch (e) {
            const isInit = e instanceof Prisma.PrismaClientInitializationError;
            const isKnown =
              e instanceof Prisma.PrismaClientKnownRequestError &&
              (e.code === "P1001" || e.code === "P1002");
            const canRetry = isInit || isKnown;
            if (!canRetry || attempt === delays.length) throw e;
            await new Promise((r) => setTimeout(r, delays[attempt]));
          }
        }
        throw new Error("unreachable");
      },
    },
  });
}

export const db = g.prisma ?? createClient();
if (process.env.NODE_ENV !== "production") g.prisma = db;

// Helper for retrying non-$allOperations-covered work (e.g. db.$transaction([...]) batches in some cases)
export async function withDbRetry<T>(fn: () => Promise<T>): Promise<T> {
  const delays = [500, 1500, 3000];
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      return await fn();
    } catch (e) {
      const isInit = e instanceof Prisma.PrismaClientInitializationError;
      const isKnown =
        e instanceof Prisma.PrismaClientKnownRequestError &&
        (e.code === "P1001" || e.code === "P1002");
      const canRetry = isInit || isKnown;
      if (!canRetry || attempt === delays.length) throw e;
      await new Promise((r) => setTimeout(r, delays[attempt]));
    }
  }
  throw new Error("unreachable");
}
