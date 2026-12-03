import type { FinalStatus } from "@prisma/client";

export const STATUS_COLOR: Record<FinalStatus, string> = {
  ACCEPTED: "var(--ok)",
  REJECTED: "var(--late)",
  PIPELINE_L1: "var(--run)",
  PIPELINE_NFM: "var(--plan)",
};
export const NONE_COLOR = "var(--none)";
export const STATUS_KEYS = Object.keys(STATUS_COLOR) as FinalStatus[];
export const statusKey = (s: FinalStatus | "NONE") => `status_${s}` as const;

export const fmtDate = (d?: Date | null) =>
  d ? d.toISOString().slice(0, 10).split("-").reverse().join("/") : "—";
