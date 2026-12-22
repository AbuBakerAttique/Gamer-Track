"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { SignedIn } from "@/components/signed-in";
import { ErrorNote, Icon, Screen, Spinner, TopBar } from "@/components/ui";
import { useGroup } from "@/lib/use-group";
import { BadgesTab } from "./badges-tab";
import { GroupContext, useGroupContext, type Group } from "./context";
import { MatchesTab } from "./matches-tab";
import { PlayersTab } from "./players-tab";
import { PublicPageAsk } from "./public-page";
import { SettingsTab } from "./settings-tab";
import { TableTab } from "./table-tab";
import { TonightTab } from "./tonight-tab";

const TABS = [
  { id: "tonight", label: "Tonight" },
  { id: "table", label: "Table" },
  { id: "matches", label: "Matches" },
  { id: "players", label: "Players" },
  { id: "badges", label: "Badges" },
  { id: "settings", label: "Settings", admin: true },
] as const;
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
      {children}
    </GroupContext.Provider>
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
  return (
    <Screen wide>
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
      <nav className="segmented -mx-1 overflow-x-auto md:mx-0 md:self-start" aria-label="Group">
        {tabs.map((t) => (
          <Link key={t.id} href={`/groups/${id}?tab=${t.id}`} replace scroll={false} aria-current={t.id === tab ? "page" : undefined} className="!px-3 md:!px-5">
            {t.label}
            {t.id === "matches" && view.toConfirm.length + (admin ? view.disputed.length : 0) > 0 && (
              <span className="ml-1 inline-grid min-w-5 place-items-center rounded-full bg-accent px-1 text-xs font-bold text-background" aria-label="waiting for you">
                {view.toConfirm.length + (admin ? view.disputed.length : 0)}
              </span>
            )}
          </Link>
        ))}
      </nav>
      <PublicPageAsk />
      <div key={tab} className="animate-fade-in flex flex-col gap-5">
        {tab === "tonight" && <TonightTab />}
        {tab === "table" && <TableTab />}
        {tab === "matches" && <MatchesTab />}
        {tab === "players" && <PlayersTab />}
        {tab === "badges" && <BadgesTab />}
        {tab === "settings" && <SettingsTab />}
      </div>
    </Screen>
  );
}
