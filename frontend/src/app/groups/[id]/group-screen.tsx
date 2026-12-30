"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { OfflineBar } from "@/components/offline-bar";
import { OutboxCard } from "@/components/outbox-card";
import { SignedIn } from "@/components/signed-in";
import { ErrorNote, Icon, Screen, Spinner, TopBar, enter, useIntro, type IconName } from "@/components/ui";
import { useGroup } from "@/lib/use-group";
import { useOutbox } from "@/lib/use-outbox";
import { BadgesTab } from "./badges-tab";
import { ChainTab } from "./chain-tab";
import { GroupContext, useGroupContext, type Group } from "./context";
import { MatchesTab } from "./matches-tab";
import { PlayersTab } from "./players-tab";
import { PublicPageAsk } from "./public-page";
import { SettingsTab } from "./settings-tab";
import { TableTab } from "./table-tab";
import { TonightTab } from "./tonight-tab";

/** A tooltip under a round header tool. */
function Tip({ children }: { children: React.ReactNode }) {
  return (
    <span
      role="presentation"
      className="pointer-events-none absolute top-full right-0 z-50 mt-2 rounded-xl border border-white/12 bg-raised px-3 py-2 text-sm font-semibold whitespace-nowrap text-foreground opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100"
    >
      {children}
    </span>
  );
}

const TABS = [
  { id: "tonight", label: "Tonight", icon: "live" },
  { id: "table", label: "Table", icon: "table" },
  { id: "matches", label: "Matches", icon: "list" },
  { id: "players", label: "Players", icon: "users" },
  { id: "chain", label: "Chain Five", short: "Chain", icon: "cards" },
  { id: "badges", label: "Badges", icon: "medal" },
  { id: "settings", label: "Settings", icon: "settings", admin: true },
] as const satisfies readonly { id: string; label: string; short?: string; icon: IconName; admin?: boolean }[];
type Tab = (typeof TABS)[number]["id"];

export default function GroupScreen() {
  return <SignedIn>{(userId) => <Loaded userId={userId} />}</SignedIn>;
}

/** Loads the group, then renders its tabs. Also used by the player and invite pages. */
export function GroupLoader({ userId, children }: { userId: string; children: React.ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const { view, data, profiles, error, missing, savedAt, reload } = useGroup(id, userId);
  const group = useMemo<Group | null>(() => {
    if (!view || !data) return null;
    const names = new Map(data.players.map((p) => [p.id, p.name]));
    return { view, data, profiles, userId, admin: view.role === "admin", reload, name: (pid) => names.get(pid) ?? "Someone" };
  }, [view, data, profiles, userId, reload]);

  if (missing) {
    return (
      <Screen className="justify-center">
        <h1 className="display text-4xl">Group not found</h1>
        <p className="text-muted">It may have been deleted, or you are no longer in it.</p>
        <Link href="/?all=1" className="btn">
          My groups
        </Link>
      </Screen>
    );
  }
  if (!group) {
    return error ? (
      <Screen>
        <ErrorNote message={error.message} onRetry={reload} />
      </Screen>
    ) : (
      <Spinner />
    );
  }
  return (
    <GroupContext.Provider value={group}>
      {(error || savedAt) && (
        <div className="mx-auto w-full max-w-md px-4 pt-3 md:max-w-3xl md:px-8 lg:max-w-5xl">
          {error ? <ErrorNote message={error.message} onRetry={reload} /> : <OfflineBar savedAt={savedAt} />}
        </div>
      )}
      <GroupOutbox />
      {children}
    </GroupContext.Provider>
  );
}

/** Results entered offline on this phone: what is waiting to send, or was refused (Safwan's #64). */
function GroupOutbox() {
  const { view, userId, reload } = useGroupContext();
  const { items, dismiss } = useOutbox(view.id, userId, reload);
  if (!items.length) return null;
  return (
    <div className="mx-auto w-full max-w-md px-4 pt-3 md:max-w-3xl md:px-8 lg:max-w-5xl">
      <OutboxCard items={items} onDismiss={dismiss} />
    </div>
  );
}

function Loaded({ userId }: { userId: string }) {
  return (
    <GroupLoader userId={userId}>
      <Tabs />
    </GroupLoader>
  );
}

function Tabs() {
  const params = useSearchParams();
  const { id } = useParams<{ id: string }>();
  const { view, admin, data, userId } = useGroupContext();
  // Your turn in Chain Five: a dot on its tab, so it's seen from any other tab.
  const chainGame = data.chain?.game;
  const chainTurn = chainGame?.status === "playing" && chainGame.seats[chainGame.turn] === userId;
  // Chain Five only where the group turned it on in Settings.
  const tabs = TABS.filter((t) => (!("admin" in t) || admin) && (t.id !== "chain" || view.chainFive));
  const wanted = params.get("tab") as Tab | null;
  const tab: Tab = tabs.some((t) => t.id === wanted) ? wanted! : "tonight";
  const waiting = view.toConfirm.length + (admin ? view.disputed.length : 0);
  const current = tabs.find((t) => t.id === tab)!;
  // The header's entry choreography: once, when the group opens (not on each tab).
  const intro = useIntro();
  const title = enter(intro, "enter-rise", 0.14, 0.7);
  const tool = (i: number) => enter(intro, "enter-pop", 0.3 + 0.065 * i, 0.58);
  const [matchesTool, inviteTool, tvTool] = [tool(0), tool(waiting > 0 ? 1 : 0), tool((waiting > 0 ? 1 : 0) + (admin ? 1 : 0))];
  return (
    <Screen wide full>
      {/* Computers: the group's sections in a sidebar, like a chat app's channels. Phones: tabs on top. */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start lg:gap-10">
        <aside className="glass-card sticky top-4 hidden flex-col gap-3 p-3 lg:flex" aria-label={view.name}>
          <span className="px-3 pt-1 text-sm text-muted">
            {view.players.filter((p) => !p.removed).length} players{view.session ? ` · ${view.session.present.length} here tonight` : ""}
          </span>
          <nav className="flex flex-col gap-1" aria-label="Group">
            {tabs.map((t) => (
              <Link
                key={t.id}
                href={`/groups/${id}?tab=${t.id}`}
                replace
                scroll={false}
                aria-current={t.id === tab ? "page" : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-2xl px-3 font-semibold transition ${
                  t.id === tab ? "bg-accent text-on-accent" : "text-muted hover:-translate-y-px hover:bg-white/6 hover:text-foreground"
                }`}
              >
                <Icon name={t.icon} size={20} />
                <span className="flex-1">{t.label}</span>
                {t.id === "chain" && chainTurn && (
                  <span className={`rounded-full px-2 text-xs font-bold ${t.id === tab ? "bg-on-accent text-accent" : "bg-accent text-on-accent"}`}>
                    Your turn
                  </span>
                )}
                {t.id === "matches" && waiting > 0 && (
                  <span className={`grid min-w-5 place-items-center rounded-full px-1.5 text-xs font-bold ${t.id === tab ? "bg-on-accent text-accent" : "bg-accent text-on-accent"}`} aria-label="waiting for you">
                    {waiting}
                  </span>
                )}
              </Link>
            ))}
          </nav>
        </aside>

        <div className="flex min-w-0 flex-col gap-5">
          <div className="lg:hidden">
            <TopBar
              back="/?all=1"
              title={
                <span className="flex min-w-0 items-center gap-2">
                  <span className="min-w-0 truncate">{view.name}</span>
                  {view.session && <span className="tag tag-live">Live</span>}
                </span>
              }
              right={
                admin && (
                  <Link href={`/groups/${id}/invite`} className="btn shrink-0 px-3 min-[400px]:px-4" aria-label="QR invite">
                    <Icon name="qr" size={18} />
                    <span className="max-[399px]:sr-only">QR invite</span>
                  </Link>
                )
              }
            />
          </div>
          {/* Phones and tablets: every section at once, as icon buttons, like the computer's sidebar. */}
          <nav
            className="glass-card grid gap-1 !rounded-[22px] !p-1.5 lg:hidden"
            style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
            aria-label="Group"
          >
            {tabs.map((t) => (
              <Link
                key={t.id}
                href={`/groups/${id}?tab=${t.id}`}
                replace
                scroll={false}
                aria-current={t.id === tab ? "page" : undefined}
                className={`relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl px-0.5 text-[11px] font-semibold transition active:scale-[0.95] ${
                  t.id === tab ? "bg-accent text-on-accent" : "text-muted hover:bg-white/6 hover:text-foreground"
                }`}
              >
                <Icon name={t.icon} size={20} />
                <span className="max-w-full truncate">{"short" in t ? t.short : t.label}</span>
                {t.id === "chain" && chainTurn && (
                  <span className="absolute top-1.5 right-1.5 size-2.5 rounded-full bg-danger ring-2 ring-background" aria-label="your turn" />
                )}
                {t.id === "matches" && waiting > 0 && (
                  <span
                    className="absolute top-1 right-1 grid min-w-4.5 place-items-center rounded-full bg-danger px-1 text-[10px] leading-4.5 font-bold text-on-accent"
                    aria-label="waiting for you"
                  >
                    {waiting}
                  </span>
                )}
              </Link>
            ))}
          </nav>
          {/* Computers: where you are (the section, then the group), and the group's tools in round buttons. */}
          <header className="hidden items-center gap-4 lg:flex">
            <div className={`flex min-w-0 flex-1 flex-col gap-0.5 ${title.className}`} style={title.style}>
              <p className="flex items-center gap-1.5 text-sm font-medium text-muted">
                <Icon name={current.icon} size={16} className="text-accent" />
                {tab === "tonight" ? "Tonight at" : current.label}
              </p>
              <span className="flex min-w-0 items-center gap-2">
                <h1 className="min-w-0 truncate text-xl font-bold">{view.name}</h1>
                {view.session && <span className="tag tag-live">Live</span>}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2.5">
              {waiting > 0 && (
                <Link href={`/groups/${id}?tab=matches`} replace scroll={false} className={`tool group relative ${matchesTool.className}`} style={matchesTool.style} aria-label={`Matches: ${waiting} waiting for you`}>
                  <Icon name="list" size={22} />
                  <span className="absolute -top-0.5 -right-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-xs font-bold text-on-accent" aria-hidden>
                    {waiting}
                  </span>
                  <Tip>Matches · {waiting} waiting for you</Tip>
                </Link>
              )}
              {admin && (
                <Link href={`/groups/${id}/invite`} className={`tool group relative ${inviteTool.className}`} style={inviteTool.style} aria-label="Invite friends">
                  <Icon name="qr" size={22} />
                  <Tip>Invite friends</Tip>
                </Link>
              )}
              <Link href={`/groups/${id}/tv`} className={`tool group relative ${tvTool.className}`} style={tvTool.style} aria-label="TV mode">
                <Icon name="tv" size={22} />
                <Tip>A big screen for game night: who is on, who is next and the table</Tip>
              </Link>
            </div>
          </header>
          <PublicPageAsk />
          <div key={tab} className="animate-fade-in flex flex-col gap-5">
            {tab === "tonight" && <TonightTab />}
            {tab === "table" && <TableTab />}
            {tab === "matches" && <MatchesTab />}
            {tab === "players" && <PlayersTab />}
            {tab === "chain" && <ChainTab />}
            {tab === "badges" && <BadgesTab />}
            {tab === "settings" && <SettingsTab />}
          </div>
        </div>
      </div>
    </Screen>
  );
}
