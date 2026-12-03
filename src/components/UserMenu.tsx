"use client";

import { useEffect, useState } from "react";
import { UserButton } from "@clerk/nextjs";

// Clerk mounts its avatar on the client only; rendering it after mount avoids a hydration mismatch.
export default function UserMenu() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return <span className="inline-block size-7">{mounted ? <UserButton /> : null}</span>;
}
