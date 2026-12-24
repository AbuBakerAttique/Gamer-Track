"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { APP_NAME } from "@/lib/brand";
import { GROUPS_CHANGED } from "@/lib/data";
import { db } from "@/lib/supabase";
import { FRIENDS_CHANGED } from "./friend-alerts";
import { Icon, type IconName } from "./ui";

/** Sent on window when the user's groups change here (created, left, deleted), so the rail reloads. */

/** Pages that are a step of signing in, where the rail would only distract. */
const BARE = ["/welcome", "/auth/callback", "/auth/reset"];
/** A group's TV mode fills the screen. */
const TV = /^\/groups\/[^/]+\/tv$/;

/**
 * The app's frame, once signed in. Computers (1024 px and up): a rail on the left like a chat
 * app's server list, with home, each group, new group, global and friends, and the page beside
 * it. Phones: a floating tab bar at the bottom (Groups, Global, Friends, Account).
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-full flex-1">
      {/* The rail reads the address, so it streams in on its own and never holds the page back. */}
      <Suspense fallback={null}>
        <RailWhenSignedIn />
      </Suspense>
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      <Suspense fallback={null}>
        <TabBarWhenSignedIn />
      </Suspense>
    </div>
  );
}

/** Where the rail and the tab bar show: signed in with a username, not mid-sign-in, not on TV. */
function useFrame() {
  const { userId, profile } = useAuth();
  const pathname = usePathname();
  return { show: !!userId && !!profile && !BARE.some((p) => pathname.startsWith(p)) && !TV.test(pathname), pathname };
}

const TABS: { href: string; label: string; icon: IconName; at: (path: string) => boolean }[] = [
  { href: "/?all=1", label: "Groups", icon: "home", at: (p) => p === "/" || p === "/new" || p.startsWith("/groups/") || p.startsWith("/join/") },
  { href: "/global", label: "Global", icon: "globe", at: (p) => p.startsWith("/global") || p.startsWith("/u/") },
  { href: "/friends", label: "Friends", icon: "users", at: (p) => p === "/friends" },
  { href: "/account", label: "Account", icon: "user", at: (p) => p === "/account" },
];

function TabBarWhenSignedIn() {
  const { show, pathname } = useFrame();
  if (!show) return null;
  return <TabBar pathname={pathname} />;
}

/** Phones: an iOS 26-style floating glass tab bar, always the same distance from the bottom. */
function TabBar({ pathname }: { pathname: string }) {
  const [waiting, setWaiting] = useState(0);
  useEffect(() => {
    let live = true;
    const load = () =>
      db()
        .myFriends()
        .then((f) => live && setWaiting(f.filter((x) => x.status === "received").length), () => {});
    load();
    window.addEventListener(FRIENDS_CHANGED, load);
    return () => {
      live = false;
      window.removeEventListener(FRIENDS_CHANGED, load);
    };
  }, []);

  return (
    <nav
      aria-label="Main"
      // iOS 26 style: a floating "liquid glass" capsule. Its distance from the bottom is fixed (12px
      // in the browser; in the installed app, just over the top of the Home indicator, whose space
      // never changes there), so it doesn't move when the browser's own toolbar shows or hides.
      className="pointer-events-none fixed inset-x-0 bottom-3 z-40 flex justify-center px-4 lg:hidden [@media(display-mode:standalone)]:bottom-[max(0.5rem,calc(env(safe-area-inset-bottom)-0.5rem))]"
    >
      <div className="pointer-events-auto flex w-full max-w-sm items-stretch gap-1 rounded-full border border-white/70 bg-white/55 p-1 shadow-[0_10px_30px_-8px_rgb(28_22_18/0.28),inset_0_1px_0_rgb(255_255_255/0.9)] backdrop-blur-2xl backdrop-saturate-[1.8]">
        {TABS.map((t) => {
          const here = t.at(pathname);
          const badge = t.href === "/friends" && waiting > 0 ? waiting : 0;
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={here ? "page" : undefined}
              aria-label={badge ? `${t.label}: ${badge} new requests` : t.label}
              className={`relative flex min-h-13 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-semibold transition active:scale-95 ${
                here ? "bg-white/85 text-accent shadow-[0_2px_8px_rgb(28_22_18/0.12),inset_0_1px_0_rgb(255_255_255)]" : "text-foreground/75"
              }`}
            >
              <Icon name={t.icon} size={22} />
              {t.label}
              {badge > 0 && (
                <span className="absolute top-1 right-[calc(50%-1.4rem)] inline-grid min-w-4.5 place-items-center rounded-full bg-accent px-1 text-[10px] leading-4 font-bold text-white" aria-hidden>
                  {badge}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function RailWhenSignedIn() {
  const { show } = useFrame();
  if (!show) return null;
  return <Rail />;
}

type Brief = { id: string; name: string; live: boolean };

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => [...w][0])
    .join("")
    .toUpperCase() || "?";

function Rail() {
  const { profile, signOut } = useAuth();
  const pathname = usePathname();
  const [groups, setGroups] = useState<Brief[]>([]);
  const [waiting, setWaiting] = useState(0);

  useEffect(() => {
    let live = true;
    const load = () => {
      db()
        .myGroupsBrief()
        .then((g) => live && setGroups(g), () => {});
      db()
        .myFriends()
        .then((f) => live && setWaiting(f.filter((x) => x.status === "received").length), () => {});
    };
    load();
    window.addEventListener(GROUPS_CHANGED, load);
    window.addEventListener(FRIENDS_CHANGED, load);
    return () => {
      live = false;
      window.removeEventListener(GROUPS_CHANGED, load);
      window.removeEventListener(FRIENDS_CHANGED, load);
    };
    // Reloaded on each page change too, so a new or left group shows up.
  }, [pathname]);

  const groupId = pathname.match(/^\/groups\/([^/]+)/)?.[1];
  return (
    <nav aria-label="Your groups" className="sticky top-0 hidden h-dvh w-[76px] shrink-0 flex-col items-center gap-2 overflow-y-auto bg-foreground py-3 [scrollbar-width:none] lg:flex">
      <RailItem href="/?all=1" label={`${APP_NAME}: my groups`} active={pathname === "/"}>
        <Image src="/icon.svg" alt="" width={30} height={30} />
      </RailItem>
      <span className="my-1 h-0.5 w-8 shrink-0 rounded-full bg-white/15" aria-hidden />
      {groups.map((g) => (
        <RailItem key={g.id} href={`/groups/${g.id}`} label={g.live ? `${g.name} · live now` : g.name} active={g.id === groupId} dot={g.live}>
          <span className="text-sm font-black tracking-tight">{initials(g.name)}</span>
        </RailItem>
      ))}
      <RailItem href="/new" label="Create a group" active={pathname === "/new"} quiet>
        <Icon name="plus" size={22} />
      </RailItem>
      <span className="my-1 h-0.5 w-8 shrink-0 rounded-full bg-white/15" aria-hidden />
      <RailItem href="/global" label="Global: challenge any player" active={pathname.startsWith("/global") || pathname.startsWith("/u/")} quiet>
        <Icon name="globe" size={22} />
      </RailItem>
      <RailItem href="/friends" label={waiting ? `Friends · ${waiting} new` : "Friends"} active={pathname === "/friends"} quiet badge={waiting}>
        <Icon name="users" size={22} />
      </RailItem>
      <RailItem href="/rules" label="How points work" active={pathname === "/rules"} quiet>
        <Icon name="trophy" size={22} />
      </RailItem>

      <div className="mt-auto flex flex-col items-center gap-2 pt-2">
        {profile && (
          <RailItem href="/account" label={`@${profile.username} · my account`} active={pathname === "/account"}>
            <span className="text-base font-black uppercase">{profile.username[0]}</span>
          </RailItem>
        )}
        <button
          onClick={() => signOut()}
          className="group relative grid size-12 place-items-center rounded-full text-white/60 transition hover:bg-white/10 hover:text-white"
          aria-label="Sign out"
        >
          <Icon name="signout" size={20} />
          <Tip>Sign out</Tip>
        </button>
      </div>
    </nav>
  );
}

function Tip({ children }: { children: React.ReactNode }) {
  return (
    <span
      role="presentation"
      className="pointer-events-none absolute left-full z-50 ml-4 rounded-xl bg-foreground px-3 py-2 text-sm font-semibold whitespace-nowrap text-white opacity-0 shadow-lg ring-1 ring-white/10 transition group-hover:opacity-100 group-focus-visible:opacity-100"
    >
      {children}
    </span>
  );
}

/** One round button on the rail: a pill on its left marks the open page, as in chat apps. */
function RailItem({
  href,
  label,
  active,
  quiet = false,
  dot = false,
  badge = 0,
  children,
}: {
  href: string;
  label: string;
  active: boolean;
  quiet?: boolean;
  dot?: boolean;
  badge?: number;
  children: React.ReactNode;
}) {
  const shape = active ? "rounded-2xl" : "rounded-[24px] hover:rounded-2xl";
  const colour = active
    ? "bg-accent text-white"
    : quiet
      ? "bg-white/[0.06] text-[#4ade80] hover:bg-gain hover:text-white"
      : "bg-white/10 text-white hover:bg-accent";
  return (
    <Link href={href} aria-label={label} aria-current={active ? "page" : undefined} className="group relative flex w-full shrink-0 justify-center">
      <span
        aria-hidden
        className={`absolute left-0 w-1 rounded-r-full bg-white transition-all ${active ? "top-1 h-10" : "top-4 h-4 scale-y-0 group-hover:scale-y-100"}`}
      />
      <span className={`relative grid size-12 place-items-center transition-all duration-200 ${shape} ${colour}`}>
        {children}
        {dot && <span className="absolute -right-0.5 -bottom-0.5 size-3.5 rounded-full border-[3px] border-foreground bg-accent" aria-hidden />}
        {badge > 0 && (
          <span className="absolute -right-1 -bottom-1 grid h-5 min-w-5 place-items-center rounded-full border-[3px] border-foreground bg-danger px-1 text-[10px] font-bold text-white" aria-hidden>
            {badge}
          </span>
        )}
      </span>
      <Tip>{label}</Tip>
    </Link>
  );
}
