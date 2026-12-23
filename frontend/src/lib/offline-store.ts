// The last data each screen loaded, kept on this phone so it can be shown when there is no
// connection. Saved per user and removed on sign-out; when someone else signs in, the previous
// person's data is removed too.

const PREFIX = "gamenight-offline:";

export type Saved<T> = { value: T; savedAt: string };

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

const storage = (): Store | null => (typeof localStorage === "undefined" ? null : localStorage);

const keyFor = (userId: string, name: string) => `${PREFIX}${userId}:${name}`;

function keys(store: Store): string[] {
  const all: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k?.startsWith(PREFIX)) all.push(k);
  }
  return all;
}

/** Keeps `value` as this user's latest `name`, and drops anything saved for other users. */
export function saveOffline<T>(userId: string, name: string, value: T, store: Store | null = storage(), now = new Date()): void {
  if (!store) return;
  for (const k of keys(store)) if (!k.startsWith(`${PREFIX}${userId}:`)) store.removeItem(k);
  try {
    store.setItem(keyFor(userId, name), JSON.stringify({ value, savedAt: now.toISOString() } satisfies Saved<T>));
  } catch {
    // Storage full: showing saved data is a bonus, never a reason to fail.
  }
}

export function loadOffline<T>(userId: string, name: string, store: Store | null = storage()): Saved<T> | null {
  const raw = store?.getItem(keyFor(userId, name));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Saved<T>;
  } catch {
    return null;
  }
}

/** On sign-out: nothing of the signed-out user stays on the phone. */
export function clearOffline(store: Store | null = storage()): void {
  if (!store) return;
  for (const k of keys(store)) store.removeItem(k);
}

/** The browser says there is no connection. */
export const offline = () => typeof navigator !== "undefined" && navigator.onLine === false;
