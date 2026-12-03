import { cookies } from "next/headers";
import { makeT, type Lang } from "./dict";

export async function getLang(): Promise<Lang> {
  return (await cookies()).get("lang")?.value === "ar" ? "ar" : "en"; // English by default
}

export async function getT() {
  const lang = await getLang();
  return { lang, dir: (lang === "ar" ? "rtl" : "ltr") as "rtl" | "ltr", t: makeT(lang) };
}
