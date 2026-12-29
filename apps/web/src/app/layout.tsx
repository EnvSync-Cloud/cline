import { getSession } from "@/lib/auth";
import { DEFAULT_THEME, themeIdFromUnknown, themeInitScript, type ThemeId } from "@/lib/themes";
import { getPreferences } from "@cline/db";
import { Toaster } from "@cline/ui";
import type { Metadata } from "next";
import { Geist } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const geist = Geist({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Cline",
  description: "Single-org Linear-style issues and collaborative docs",
};

async function readDocumentTheme(): Promise<ThemeId> {
  try {
    const session = await getSession();
    if (!session) return DEFAULT_THEME;
    const preferences = await getPreferences(session.user.id);
    return themeIdFromUnknown(preferences.uiState.theme);
  } catch {
    return DEFAULT_THEME;
  }
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const theme = await readDocumentTheme();
  return (
    <html lang="en" className={`${theme === "paper" ? "" : "dark"} ${geist.variable}`} data-theme={theme} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="bg-background font-sans text-[13px] text-foreground antialiased">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
