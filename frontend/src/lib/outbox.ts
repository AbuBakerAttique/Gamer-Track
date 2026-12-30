// Results entered with no connection wait here, on the phone, and are sent once it is back.
// Each one carries the id the phone chose for it and when it was entered (see save_match_once in
// 20261230120000_offline_results.sql), so a send that is repeated (the connection dropped before
// the answer came back) still saves it once, dated when it was played.
// From Safwan's #64.
import { DataError, type GameData, type MatchFields } from "./data";

type Common = {
  id: string;
  userId: string;
  groupId: string;
  /** When it was entered on the phone: the result is dated then. */
  createdAt: string;
  /** How the result reads, e.g. "Ali 2-1 Hamza". */
  label: string;
  /** Set when the server refused it (a rule, not the connection): kept until the player dismisses it. */
  refused?: string;
};

export type Outgoing = Common & ({ kind: "match"; match: MatchFields } | { kind: "card"; gameId: string; placings: string[] });

/** Where waiting results are kept: IndexedDB in the browser, memory in tests. */
export type OutboxStore = {
  all(): Promise<Outgoing[]>;
  put(item: Outgoing): Promise<void>;
  remove(id: string): Promise<void>;
};

/** This user's results for a group, oldest first. */
export const outboxFor = async (store: OutboxStore, userId: string, groupId: string) =>
  (await store.all()).filter((i) => i.userId === userId && i.groupId === groupId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));

/**
 * Sends this user's waiting results for a group, oldest first. Each is removed once the server
 * has it. A connection or server failure stops here and keeps the rest for next time. A refusal
 * (4xx: a rule) is marked with its reason and kept, so the player sees it wasn't saved instead of
 * it being retried forever.
 */
export async function flushOutbox(
  store: OutboxStore,
  data: Pick<GameData, "saveMatchOnce" | "saveCardResultOnce">,
  userId: string,
  groupId: string,
): Promise<{ sent: number; refused: number }> {
  let sent = 0;
  let refused = 0;
  for (const item of await outboxFor(store, userId, groupId)) {
    if (item.refused) continue;
    try {
      if (item.kind === "match") await data.saveMatchOnce(item.groupId, item.match, item.id, item.createdAt);
      else await data.saveCardResultOnce(item.groupId, item.gameId, item.placings, item.id, item.createdAt);
      await store.remove(item.id);
      sent++;
    } catch (e) {
      // No answer, or signed out: try again later. Anything else is the server's answer: show it.
      if (isConnectionProblem(e) || (e instanceof DataError && e.status === 401) || !(e instanceof DataError)) break;
      await store.put({ ...item, refused: e.status === 500 ? "the server couldn't save it" : e.message });
      refused++;
    }
  }
  return { sent, refused };
}

/**
 * The saved-for-later answer: the browser says there is no connection, or the request never got an
 * answer (no error code). A server error with a code is an answer, and is shown instead.
 */
export const isConnectionProblem = (e: unknown) =>
  (typeof navigator !== "undefined" && navigator.onLine === false) || (e instanceof DataError && e.status === 500 && !e.code);

export function memoryOutbox(): OutboxStore {
  const items = new Map<string, Outgoing>();
  return {
    all: async () => [...items.values()],
    put: async (i) => void items.set(i.id, i),
    remove: async (id) => void items.delete(id),
  };
}

const DB = "gamenight";
const STORE = "outbox";

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

let opened: Promise<IDBDatabase> | null = null;
function database(): Promise<IDBDatabase> {
  opened ??= new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE, { keyPath: "id" });
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => {
      opened = null;
      reject(open.error);
    };
  });
  return opened;
}

const tx = async (mode: IDBTransactionMode) => (await database()).transaction(STORE, mode).objectStore(STORE);

/** The phone's outbox, in IndexedDB (kept when the app is closed, like localStorage but for more data). */
export const browserOutbox: OutboxStore = {
  all: async () => request((await tx("readonly")).getAll() as IDBRequest<Outgoing[]>),
  put: async (i) => void (await request((await tx("readwrite")).put(i))),
  remove: async (id) => void (await request((await tx("readwrite")).delete(id))),
};

export const OUTBOX_CHANGED = "gamenight:outbox";
/** Tells the group screen to show the new list and try sending. */
export const outboxChanged = () => typeof window !== "undefined" && window.dispatchEvent(new Event(OUTBOX_CHANGED));

/** Keeps a result for later on this phone, and tells the group screen. */
export async function queueResult(item: Outgoing, store: OutboxStore = browserOutbox): Promise<void> {
  await store.put(item);
  outboxChanged();
}
