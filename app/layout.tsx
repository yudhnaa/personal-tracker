import type { Metadata } from "next";
import "../src/index.css";
import { getRequestLocale } from "@/lib/i18n-server";
import { LocaleProvider } from "@/components/locale-provider";

export const metadata: Metadata = {
  title: "Personal Tracker",
  description: "A private Bento-grid dashboard for everyday planning.",
  applicationName: "Personal Tracker",
  appleWebApp: {
    capable: true,
    title: "Personal Tracker",
    statusBarStyle: "default",
  },
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION,
  },
};

import { QueryProvider } from "@/components/query-provider";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getRequestLocale();
  return (
    <html lang={locale} suppressHydrationWarning>
      <body>
        <QueryProvider>
          <LocaleProvider value={locale}>
            {children}
          </LocaleProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
