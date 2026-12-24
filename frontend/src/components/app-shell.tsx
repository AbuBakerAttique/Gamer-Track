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
import { Icon, enter, useIntro, type IconName } from "./ui";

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
  { href: "/badges", label: "Badges", icon: "medal", at: (p) => p === "/badges" },
  { href: "/account", label: "Account", icon: "user", at: (p) => p === "/account" },
];

function TabBarWhenSignedIn() {
  const { show, pathname } = useFrame();
  if (!show) return null;
  return <TabBar pathname={pathname} />;
}

/** Phones: a floating glass tab bar, like the computer rail, always the same distance from the bottom. */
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
      // A floating glass capsule, like the computer rail. Its distance from the bottom is fixed (12px
      // in the browser; in the installed app, just over the top of the Home indicator, whose space
      // never changes there), so it doesn't move when the browser's own toolbar shows or hides.
      className="pointer-events-none fixed inset-x-0 bottom-3 z-40 flex justify-center px-4 lg:hidden [@media(display-mode:standalone)]:bottom-[max(0.5rem,calc(env(safe-area-inset-bottom)-0.5rem))]"
    >
      <div className="pointer-events-auto flex w-full max-w-sm items-stretch gap-1 glass-nav rounded-full p-1 shadow-[0_10px_30px_-8px_rgb(0_0_0/0.6)]">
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
                here ? "bg-accent text-on-accent shadow-[0_0_18px_rgb(242_201_160/0.35)]" : "text-foreground/75 hover:-translate-y-px hover:text-foreground"
              }`}
            >
              <Icon name={t.icon} size={22} />
              {t.label}
              {badge > 0 && (
                <span className="absolute top-1 right-[calc(50%-1.4rem)] inline-grid min-w-4.5 place-items-center rounded-full border-2 border-background bg-danger px-1 text-[10px] leading-4 font-bold text-on-accent" aria-hidden>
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
  // One tooltip for the whole rail, drawn outside it: the rail scrolls, so it would clip its own.
  const [tip, setTip] = useState<{ label: string; x: number; y: number } | null>(null);
  const showTip = (target: EventTarget, focus = false) => {
    const item = (target as HTMLElement).closest<HTMLElement>("[data-tip]");
    if (!item || (focus && !item.matches(":focus-visible"))) return setTip(null);
    const r = item.getBoundingClientRect();
    setTip({ label: item.dataset.tip!, x: r.right + 14, y: r.top + r.height / 2 });
  };
  const hideTip = () => setTip(null);
  // Entry choreography, once when the rail appears: it slides in, then its items rise in turn.
  const intro = useIntro();
  const slide = enter(intro, "enter-slide-l", 0.05, 0.9);
  let n = 0;
  const rise = () => enter(intro, "enter-rise", 0.15 + 0.05 * n++, 0.6);
  return (
    <>
      {/* A glass rail floating 14px from the top, left and bottom of the screen. */}
      <nav
        aria-label="Your groups"
        onMouseOver={(e) => showTip(e.target)}
        onMouseLeave={hideTip}
        onFocus={(e) => showTip(e.target, true)}
        onBlur={hideTip}
        onScroll={hideTip}
        className={`glass-nav sticky top-3.5 my-3.5 ml-3.5 hidden h-[calc(100dvh-1.75rem)] w-[76px] shrink-0 flex-col items-center gap-2 overflow-y-auto rounded-[26px] py-3 [scrollbar-width:none] lg:flex ${slide.className}`}
        style={slide.style}
      >
        <RailItem href="/?all=1" label={`${APP_NAME}: my groups`} active={pathname === "/"} enter={rise()} intro={intro}>
          <Image src="/icon.svg" alt="" width={30} height={30} />
        </RailItem>
        <span className="my-1 h-0.5 w-8 shrink-0 rounded-full bg-white/15" aria-hidden />
        {groups.map((g) => (
          <RailItem key={g.id} href={`/groups/${g.id}`} label={g.live ? `${g.name} · live now` : g.name} active={g.id === groupId} dot={g.live} enter={rise()} intro={intro}>
            <span className="text-sm font-bold tracking-tight">{initials(g.name)}</span>
          </RailItem>
        ))}
        <RailItem href="/new" label="Create a group" active={pathname === "/new"} quiet enter={rise()} intro={intro}>
          <Icon name="plus" size={22} />
        </RailItem>
        <span className="my-1 h-0.5 w-8 shrink-0 rounded-full bg-white/15" aria-hidden />
        <RailItem href="/global" label="Global: challenge any player" active={pathname.startsWith("/global") || pathname.startsWith("/u/")} quiet enter={rise()} intro={intro}>
          <Icon name="globe" size={22} />
        </RailItem>
        <RailItem href="/friends" label={waiting ? `Friends · ${waiting} new` : "Friends"} active={pathname === "/friends"} quiet badge={waiting} enter={rise()} intro={intro}>
          <Icon name="users" size={22} />
        </RailItem>
        <RailItem href="/badges" label="Badges: every badge and title" active={pathname === "/badges"} quiet enter={rise()} intro={intro}>
          <Icon name="medal" size={22} />
        </RailItem>
        <RailItem href="/rules" label="How points work" active={pathname === "/rules"} quiet enter={rise()} intro={intro}>
          <Icon name="trophy" size={22} />
        </RailItem>

        <div className="mt-auto flex flex-col items-center gap-2 pt-2">
          {profile && (
            <RailItem href="/account" label={`@${profile.username} · my account`} active={pathname === "/account"} enter={rise()} intro={intro}>
              <span className="text-base font-bold uppercase">{profile.username[0]}</span>
            </RailItem>
          )}
          <button
            onClick={() => signOut()}
            className="group relative grid size-12 place-items-center rounded-full text-foreground/70 transition hover:-translate-y-px hover:bg-white/10 hover:text-foreground"
            aria-label="Sign out"
            data-tip="Sign out"
          >
            <Icon name="signout" size={20} />
          </button>
        </div>
      </nav>
      {tip && (
        <span
          role="presentation"
          style={{ left: tip.x, top: tip.y }}
          className="pointer-events-none fixed z-50 hidden -translate-y-1/2 rounded-xl border border-white/12 bg-[rgb(14_16_34/0.95)] px-3 py-2 text-sm font-semibold whitespace-nowrap text-foreground lg:block"
        >
          {tip.label}
        </span>
      )}
    </>
  );
}

/** One button on the rail: a glowing pip on the rail's left edge marks the open page. Groups are glass "planets". */
function RailItem({
  href,
  label,
  active,
  quiet = false,
  dot = false,
  badge = 0,
  enter: motion,
  intro = false,
  children,
}: {
  href: string;
  label: string;
  active: boolean;
  quiet?: boolean;
  dot?: boolean;
  badge?: number;
  /** Its step in the rail's entry choreography. */
  enter?: { className: string; style?: React.CSSProperties };
  /** The rail is appearing: the open page's pip grows in. */
  intro?: boolean;
  children: React.ReactNode;
}) {
  const look = active
    ? "rounded-2xl bg-accent text-on-accent shadow-[0_0_18px_rgb(242_201_160/0.35)]"
    : quiet
      ? "rounded-full text-foreground/75 group-hover:-translate-y-px group-hover:bg-white/10 group-hover:text-foreground"
      : "planet rounded-full text-foreground/85 group-hover:-translate-y-px group-hover:border-accent/40 group-hover:text-foreground";
  return (
    <Link
      href={href}
      aria-label={label}
      data-tip={label}
      aria-current={active ? "page" : undefined}
      className={`group relative flex w-full shrink-0 justify-center ${motion?.className ?? ""}`}
      style={motion?.style}
    >
      <span
        aria-hidden
        className={`absolute left-0 w-[5px] rounded-[3px] bg-white shadow-[0_0_12px_rgb(242_201_160/0.7)] transition-all ${
          active
            ? `top-[9.5px] h-[29px] ${intro ? "enter enter-grow [--d:0.6s] [--t:0.5s]" : ""}`
            : "top-[18px] h-3 scale-y-0 opacity-0 group-hover:scale-y-100 group-hover:opacity-60"
        }`}
      />
      <span className={`relative grid size-12 place-items-center transition-all duration-200 ${look}`}>
        {children}
        {dot && <span className="live-dot absolute -right-0.5 -bottom-0.5 size-3.5 rounded-full border-[3px] border-background" aria-hidden />}
        {badge > 0 && (
          <span className="absolute -right-1 -bottom-1 grid h-5 min-w-5 place-items-center rounded-full border-[3px] border-background bg-danger px-1 text-[10px] font-bold text-on-accent" aria-hidden>
            {badge}
          </span>
        )}
      </span>
    </Link>
  );
}
