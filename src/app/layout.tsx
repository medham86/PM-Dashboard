import type { Metadata } from "next";
import { Cairo } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { arSA } from "@clerk/localizations";
import { I18nProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import "./globals.css";

const cairo = Cairo({ subsets: ["arabic", "latin"], weight: ["400", "600", "800"], variable: "--font-cairo" });

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("app_title") };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { lang, dir } = await getT();
  return (
    <ClerkProvider localization={lang === "ar" ? arSA : undefined}>
      <html lang={lang} dir={dir} className={cairo.variable}>
        <body>
          <I18nProvider lang={lang}>{children}</I18nProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}
