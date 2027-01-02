import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { PwaBoot } from "@/components/app-setup";
import { ErrorReporter } from "@/components/error-reporter";
import { FirstNamePrompt } from "@/components/first-name-prompt";
import { FriendAlerts } from "@/components/friend-alerts";
import { PullToRefresh } from "@/components/pull-refresh";
import { AuthProvider } from "@/lib/auth";
import { APP_NAME } from "@/lib/brand";
import { siteUrl } from "@/lib/site";
import { DEFAULT_THEME, THEME_BOOT } from "@/lib/theme";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// Headlines: a friendly, chunky face with some character.
const display = Bricolage_Grotesque({
  variable: "--font-display-face",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // Link previews (invite links, shared cards) need absolute image URLs.
  metadataBase: new URL(siteUrl()),
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: "Run your game night from one phone: whose turn it is, the scores and the table.",
  // "default", not "black-translucent": with the page drawn under the status bar, recent iOS gives the
  // installed app a page that is short by the status bar's height, so the bottom of the screen showed
  // an empty strip and anything pinned to the bottom (the tab bar) sat that much too high.
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The theme picked on this device (Account > Appearance) is set by THEME_BOOT before the first paint.
    <html
      lang="en"
      data-theme={DEFAULT_THEME}
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${display.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="flex min-h-full flex-col">
        {/* A backdrop behind every page: a fixed layer of CSS only, so the page above it scrolls as normal.
            Each theme shows its own layers (globals.css): game symbols, or the galaxy's nebula and stars. */}
        <div className="space" aria-hidden>
          <div className="game-pattern" />
          <div className="hero-bg" />
          <div className="stars-far" />
          <div className="stars-near" />
          <div className="shooting-star" />
        </div>
        <AuthProvider>
          <AppShell>
            <Suspense>
              <FriendAlerts />
            </Suspense>
            <Suspense>
              <FirstNamePrompt />
            </Suspense>
            <PwaBoot />
            <ErrorReporter />
            <PullToRefresh />
            {children}
          </AppShell>
        </AuthProvider>
      </body>
    </html>
  );
}
