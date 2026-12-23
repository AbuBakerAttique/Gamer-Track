import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { clearOffline, loadOffline, saveOffline } from "../src/lib/offline-store";

/** A Storage-like map, as localStorage behaves. */
function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
    map: m,
  };
}

describe("offline store", () => {
  test("keeps the last value with when it was saved", () => {
    const store = memory();
    saveOffline("u1", "groups", [{ id: "g" }], store, new Date("2026-12-23T09:41:00Z"));
    assert.deepEqual(loadOffline("u1", "groups", store), { value: [{ id: "g" }], savedAt: "2026-12-23T09:41:00.000Z" });
    assert.equal(loadOffline("u1", "global", store), null);
  });

  test("another user signing in removes the previous user's data", () => {
    const store = memory();
    saveOffline("u1", "groups", [1], store);
    saveOffline("u1", "global", { a: 1 }, store);
    saveOffline("u2", "groups", [2], store);
    assert.equal(loadOffline("u1", "groups", store), null);
    assert.equal(loadOffline("u1", "global", store), null);
    assert.deepEqual(loadOffline("u2", "groups", store)?.value, [2]);
  });

  test("sign-out clears everything saved, and leaves other app keys alone", () => {
    const store = memory();
    store.setItem("sb-127-auth-token", "session");
    saveOffline("u1", "groups", [1], store);
    clearOffline(store);
    assert.equal(loadOffline("u1", "groups", store), null);
    assert.equal(store.getItem("sb-127-auth-token"), "session");
  });

  test("a full or broken store never throws", () => {
    const store = memory();
    store.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    assert.doesNotThrow(() => saveOffline("u1", "groups", [1], store));
    const broken = memory();
    broken.map.set("gamenight-offline:u1:groups", "{not json");
    assert.equal(loadOffline("u1", "groups", broken), null);
  });
});
