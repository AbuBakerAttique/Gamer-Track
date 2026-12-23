"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { OutboxCard } from "@/components/outbox-card";
import { SignedIn } from "@/components/signed-in";
import { ErrorNote, Icon, Screen, Spinner, TopBar, type IconName } from "@/components/ui";
import { useGroup } from "@/lib/use-group";
import { useOutbox } from "@/lib/use-outbox";
import { BadgesTab } from "./badges-tab";
import { GroupContext, useGroupContext, type Group } from "./context";
import { MatchesTab } from "./matches-tab";
import { PlayersTab } from "./players-tab";
import { PublicPageAsk } from "./public-page";
import { SettingsTab } from "./settings-tab";
import { TableTab } from "./table-tab";
import { TonightTab } from "./tonight-tab";

const TABS = [
  { id: "tonight", label: "Tonight", icon: "live" },
  { id: "table", label: "Table", icon: "table" },
  { id: "matches", label: "Matches", icon: "list" },
  { id: "players", label: "Players", icon: "users" },
  { id: "badges", label: "Badges", icon: "medal" },
  { id: "settings", label: "Settings", icon: "settings", admin: true },
] as const satisfies readonly { id: string; label: string; icon: IconName; admin?: boolean }[];
type Tab = (typeof TABS)[number]["id"];

export default function GroupScreen() {
  return <SignedIn>{(userId) => <Loaded userId={userId} />}</SignedIn>;
}

/** Loads the group, then renders its tabs. Also used by the player and invite pages. */
export function GroupLoader({ userId, children }: { userId: string; children: React.ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const { view, data, profiles, error, missing, reload } = useGroup(id, userId);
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
      {error && (
        <div className="mx-auto w-full max-w-md px-4 pt-3 md:max-w-3xl md:px-8 lg:max-w-5xl">
          <ErrorNote message={error.message} onRetry={reload} />
        </div>
      )}
      <GroupOutbox />
      {children}
    </GroupContext.Provider>
  );
}

/** Results entered offline on this phone: what is waiting to send, or was refused. */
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
  const { view, admin } = useGroupContext();
  const tabs = TABS.filter((t) => !("admin" in t) || admin);
  const wanted = params.get("tab") as Tab | null;
  const tab: Tab = tabs.some((t) => t.id === wanted) ? wanted! : "tonight";
  const waiting = view.toConfirm.length + (admin ? view.disputed.length : 0);
  const current = tabs.find((t) => t.id === tab)!;
  return (
    <Screen wide full>
      {/* Computers: the group's sections in a sidebar, like a chat app's channels. Phones: tabs on top. */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start lg:gap-10">
        <aside className="sticky top-4 hidden flex-col gap-4 lg:flex" aria-label={view.name}>
          <div className="flex flex-col gap-1 px-3">
            <span className="flex items-center gap-2">
              <h1 className="min-w-0 truncate text-xl font-black">{view.name}</h1>
              {view.session && <span className="tag tag-live">Live</span>}
            </span>
            <span className="text-sm text-muted">
              {view.players.filter((p) => !p.removed).length} players{view.session ? ` · ${view.session.present.length} here tonight` : ""}
            </span>
          </div>
          <nav className="flex flex-col gap-1" aria-label="Group">
            {tabs.map((t) => (
              <Link
                key={t.id}
                href={`/groups/${id}?tab=${t.id}`}
                replace
                scroll={false}
                aria-current={t.id === tab ? "page" : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-2xl px-3 font-semibold transition ${
                  t.id === tab ? "bg-surface text-foreground shadow-sm" : "text-muted hover:bg-surface/60 hover:text-foreground"
                }`}
              >
                <Icon name={t.icon} size={20} className={t.id === tab ? "text-accent" : ""} />
                <span className="flex-1">{t.label}</span>
                {t.id === "matches" && waiting > 0 && (
                  <span className="grid min-w-5 place-items-center rounded-full bg-accent px-1.5 text-xs font-bold text-white" aria-label="waiting for you">
                    {waiting}
                  </span>
                )}
              </Link>
            ))}
          </nav>
          {admin && (
            <Link href={`/groups/${id}/invite`} className="btn mx-1">
              <Icon name="qr" size={18} />
              Invite friends
            </Link>
          )}
          <Link href={`/groups/${id}/tv`} className="btn mx-1" title="A big screen for game night: who is on, who is next and the table">
            <Icon name="tv" size={18} />
            TV mode
          </Link>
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
          <nav className="segmented -mx-1 overflow-x-auto md:mx-0 md:self-start lg:hidden" aria-label="Group">
            {tabs.map((t) => (
              <Link key={t.id} href={`/groups/${id}?tab=${t.id}`} replace scroll={false} aria-current={t.id === tab ? "page" : undefined} className="!px-3 md:!px-5">
                {t.label}
                {t.id === "matches" && waiting > 0 && (
                  <span className="ml-1 inline-grid min-w-5 place-items-center rounded-full bg-accent px-1 text-xs font-bold text-background" aria-label="waiting for you">
                    {waiting}
                  </span>
                )}
              </Link>
            ))}
          </nav>
          {/* Computers: the section's name, like a channel header. */}
          <header className="hidden items-center gap-3 border-b border-foreground/10 pb-4 lg:flex">
            <Icon name={current.icon} size={24} className="text-accent" />
            <h2 className="text-2xl font-black">{current.label}</h2>
          </header>
          <PublicPageAsk />
          <div key={tab} className="animate-fade-in flex flex-col gap-5">
            {tab === "tonight" && <TonightTab />}
            {tab === "table" && <TableTab />}
            {tab === "matches" && <MatchesTab />}
            {tab === "players" && <PlayersTab />}
            {tab === "badges" && <BadgesTab />}
            {tab === "settings" && <SettingsTab />}
          </div>
        </div>
      </div>
    </Screen>
  );
}
