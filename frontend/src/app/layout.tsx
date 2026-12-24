import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { PwaBoot } from "@/components/app-setup";
import { FirstNamePrompt } from "@/components/first-name-prompt";
import { FriendAlerts } from "@/components/friend-alerts";
import { PullToRefresh } from "@/components/pull-refresh";
import { UpdatePrompt } from "@/components/update-prompt";
import { AuthProvider } from "@/lib/auth";
import { APP_NAME } from "@/lib/brand";
import { siteUrl } from "@/lib/site";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// Headlines and scores: a condensed sports face, like a stadium scoreboard.
const display = Barlow_Condensed({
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
  themeColor: "#03140c",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${display.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        {/* A floodlit pitch behind every page: a fixed layer of CSS only, so the page above it scrolls as normal. */}
        <div className="space" aria-hidden>
          <div className="pitch-lines" />
          <div className="hero-bg" />
          <div className="haze" />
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
            <UpdatePrompt />
            <PullToRefresh />
            {children}
          </AppShell>
        </AuthProvider>
      </body>
    </html>
  );
}
