import type { NextConfig } from "next";

const config: NextConfig = {
  // Vercel caps request bodies at ~4.5 MB regardless of this value.
  // A few thousand PM rows is well under 1 MB as .xlsx.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
};
export default config;
