import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { gameData, onUnexpectedDataError } from "../src/lib/data";
import { ago } from "../src/lib/format";
import { MAX_PER_PAGE, describe as describeError, isNoise, reporter, routeOf, type ReportArgs } from "../src/lib/report";

describe("error reports", () => {
  test("addresses become routes: ids, invite and share codes blanked, no query string", () => {
    assert.equal(routeOf("/groups/3d2abac5-8755-4151-a16e-25b40f92b83a/year?year=2026"), "/groups/:id/year");
    assert.equal(routeOf("/join/AB12CD"), "/join/:code");
    assert.equal(routeOf("/s/wv64k9kjh566/image"), "/s/:code/image");
    assert.equal(routeOf("/u/ali"), "/u/:name");
    assert.equal(routeOf("/friends?add=ali#x"), "/friends");
    assert.equal(routeOf(""), "/");
  });

  test("noise from extensions and the browser is left out", () => {
    assert.ok(isNoise("ResizeObserver loop completed with undelivered notifications."));
    assert.ok(isNoise("Script error."));
    assert.ok(isNoise("boom", "chrome-extension://abc/content.js"));
    assert.ok(!isNoise("Could not find the table 'public.tournaments' in the schema cache"));
  });

  test("each error is sent once per page, at most MAX_PER_PAGE, and reporting stops when the database can't take it", async () => {
    const sent: ReportArgs[] = [];
    const report = reporter(async (args) => (sent.push(args), null));
    assert.ok(report({ source: "data", message: "table missing", code: "PGRST205", path: "/groups/3d2abac5-8755-4151-a16e-25b40f92b83a" }));
    assert.ok(!report({ source: "data", message: "table missing", code: "PGRST205", path: "/groups/11111111-2222-4333-8444-555555555555" }), "same route, same error");
    assert.deepEqual(sent[0], { source: "data", message: "table missing", code: "PGRST205", path: "/groups/:id", detail: "", version: "" });
    for (let i = 0; i < 40; i++) report({ source: "page", message: `crash ${i}` });
    assert.equal(sent.length, MAX_PER_PAGE);

    let calls = 0;
    const missing = reporter(async () => (calls++, { code: "PGRST202" }));
    missing({ source: "page", message: "a" });
    await new Promise((r) => setTimeout(r, 0));
    assert.ok(!missing({ source: "page", message: "b" }));
    assert.equal(calls, 1);
  });

  test("a failure to report is swallowed", async () => {
    const report = reporter(() => Promise.reject(new Error("offline")));
    assert.ok(report({ source: "page", message: "x" }));
    await new Promise((r) => setTimeout(r, 0));
  });

  test("anything thrown can be described", () => {
    const e = Object.assign(new Error("boom"), { digest: "123" });
    assert.deepEqual({ ...describeError(e), detail: "" }, { message: "boom", detail: "", digest: "123" });
    assert.equal(describeError("plain").message, "plain");
    assert.equal(describeError({ a: 1 }).message, '{"a":1}');
    assert.equal(describeError(undefined).message, "undefined");
  });

  test("times read as how long ago", () => {
    const now = Date.parse("2027-01-02T12:00:00Z");
    assert.equal(ago("2027-01-02T11:59:50Z", now), "just now");
    assert.equal(ago("2027-01-02T11:55:00Z", now), "5 min ago");
    assert.equal(ago("2027-01-02T09:00:00Z", now), "3 h ago");
    assert.equal(ago("2026-12-31T12:00:00Z", now), "2 days ago");
  });

  test("database errors are reported when the database answered, not when the connection dropped", async () => {
    const seen: { message: string; code: string }[] = [];
    onUnexpectedDataError((e) => seen.push(e));
    const answering = (error: { code: string; message: string }) =>
      gameData({ rpc: async () => ({ data: null, error }) } as unknown as SupabaseClient);
    await assert.rejects(answering({ code: "PGRST205", message: "Could not find the table" }).myChallenges(), /Something went wrong/);
    await assert.rejects(answering({ code: "", message: "TypeError: Failed to fetch" }).myChallenges());
    await assert.rejects(answering({ code: "42501", message: "Only admins" }).myChallenges(), /Only admins/);
    onUnexpectedDataError(null);
    assert.deepEqual(seen, [{ message: "Could not find the table", code: "PGRST205" }]);
  });
});
