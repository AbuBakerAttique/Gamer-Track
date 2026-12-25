// A live session's admin buttons change the screen straight away, even with the realtime
// connection down (the app must not wait for a broadcast), and choosing players by hand
// saves nothing. Run with the smoke tests: npm run build, then npm run test:smoke.
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const admin = createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

let userId = "";
let group = "";
let group2v2 = "";
let groupRoundRobin = "";
let page: Page;

test.beforeAll(async ({ browser }, info) => {
  const username = `sess${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
  const email = `${username}@example.test`;
  const password = `pw-${username}`;
  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (made.error) throw made.error;
  userId = made.data.user.id;
  const db = createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
  const signedIn = await db.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  const rpc = async <T>(fn: string, args: Record<string, unknown> = {}) => {
    const r = await db.rpc(fn, args);
    if (r.error) throw new Error(`${fn}: ${r.error.message}`);
    return r.data as T;
  };
  await rpc("set_username", { username });
  await rpc("set_first_name", { first_name: "Session" });
  group = await rpc<string>("create_group", { name: "Session FC", guests: ["Hamza", "Bilal", "Usman"] });
  const { data: players } = await db.from("players").select("id").eq("group_id", group);
  await rpc("set_session", { g: group, mode: "fair", size: 1, present: players!.map((p) => p.id) });
  group2v2 = await rpc<string>("create_group", { name: "Doubles FC", guests: ["Hamza", "Bilal", "Usman", "Ali", "Omar"] });
  const { data: doubles } = await db.from("players").select("id").eq("group_id", group2v2).order("created_at");
  await rpc("set_session", { g: group2v2, mode: "fair", size: 2, present: doubles!.map((p) => p.id) });
  groupRoundRobin = await rpc<string>("create_group", { name: "League FC", guests: ["Hamza", "Bilal"] });
  const { data: league } = await db.from("players").select("id, name").eq("group_id", groupRoundRobin);
  const leagueId = (n: string) => league!.find((p) => p.name === n)!.id;
  await rpc("set_session", { g: groupRoundRobin, mode: "round_robin", size: 1, present: league!.map((p) => p.id) });
  await rpc("save_match", { g: groupRoundRobin, match_id: null, side_a: [leagueId("Hamza")], side_b: [leagueId("Bilal")], goals_a: 1, goals_b: 0 });

  const context = await browser.newContext(info.project.use);
  const key = `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
  await context.addInitScript(([k, v]) => localStorage.setItem(k, v), [key, JSON.stringify(signedIn.data.session)] as const);
  page = await context.newPage();
  // No realtime: every change has to show without a broadcast.
  await page.routeWebSocket(/realtime/, (ws) => ws.close());
  await page.goto(`/groups/${group}?tab=tonight`);
});

test.afterAll(async () => {
  await page?.context().close();
  if (userId) await admin.auth.admin.deleteUser(userId);
});

const upNext = () => page.locator("section", { hasText: "Now playing" }).locator("h2").filter({ visible: true }).first();

test("skip shows the next pairing straight away", async () => {
  await expect(upNext()).toBeVisible({ timeout: 20_000 });
  const before = await upNext().innerText();
  await page.getByRole("button", { name: "Skip" }).filter({ visible: true }).click();
  await expect(upNext()).not.toHaveText(before, { timeout: 10_000 });
});

test("change players changes the match being played, for everyone, and saves no result", async () => {
  await page.getByRole("button", { name: "Change players" }).filter({ visible: true }).click();
  await page.getByLabel("Home player 1").selectOption({ label: "Usman" });
  await page.getByLabel("Away player 1").selectOption({ label: "Hamza" });
  await page.getByRole("button", { name: "Play this match" }).click();
  await expect(upNext()).toHaveText(/Usman\s+v\s+Hamza/, { timeout: 10_000 });
  const { count } = await admin.from("matches").select("id", { count: "exact", head: true }).eq("group_id", group);
  expect(count).toBe(0);
  // Another screen (the TV) shows the same two players.
  const tv = await page.context().newPage();
  await tv.goto(`/groups/${group}/tv`);
  const now = tv.locator("section", { hasText: "Now playing" }).locator("p.display").first();
  await expect(now).toContainText("Usman", { timeout: 20_000 });
  await expect(now).toContainText("Hamza");
  await tv.close();
});

test("unticking a player in who is here shows straight away", async () => {
  await expect(page.getByText(/Who is here · 4/).filter({ visible: true }).first()).toBeVisible();
  await page.getByText(/Who is here · 4/).filter({ visible: true }).first().click();
  // The box follows the saved session, so it changes once the save is back.
  await page.getByRole("checkbox", { name: "Bilal" }).filter({ visible: true }).click();
  await expect(page.getByText(/Who is here · 3/).filter({ visible: true }).first()).toBeVisible({ timeout: 10_000 });
});

test("a saved match can have its players changed from tonight so far", async () => {
  await page.getByRole("button", { name: "Enter result" }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  // The full-time summary (points for each side) opens over the page after a save.
  await page.getByRole("dialog", { name: "Full time" }).getByRole("button", { name: "Done" }).click();
  const edit = page.getByRole("button", { name: /^Edit / }).filter({ visible: true }).first();
  await expect(edit).toBeVisible({ timeout: 10_000 });
  await edit.click();
  await page.getByRole("button", { name: "Change players" }).filter({ visible: true }).last().click();
  await page.getByLabel("Home player 1").selectOption({ label: "Usman" });
  await page.getByLabel("Away player 1").selectOption({ label: "Hamza" });
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("button", { name: /^Edit Usman 0-0 Hamza$/ }).filter({ visible: true }).first()).toBeVisible({ timeout: 10_000 });
  const { data } = await admin.from("matches").select("side_a, side_b").eq("group_id", group);
  expect(data).toHaveLength(1);
  const { data: named } = await admin.from("players").select("id, name").eq("group_id", group);
  const nameOf = (id: string) => named!.find((p) => p.id === id)!.name;
  expect([nameOf(data![0].side_a[0]), nameOf(data![0].side_b[0])]).toEqual(["Usman", "Hamza"]);
});

test("2v2 teams chosen with change players are the same on another screen", async () => {
  await page.goto(`/groups/${group2v2}?tab=tonight`);
  await page.getByRole("button", { name: "Change players" }).filter({ visible: true }).click();
  // Not the split the app would make on its own (ratings are equal, so it pairs by queue order).
  await page.getByLabel("Home player 1").selectOption({ label: "Hamza" });
  await page.getByLabel("Home player 2").selectOption({ label: "Usman" });
  await page.getByLabel("Away player 1").selectOption({ label: "Bilal" });
  await page.getByLabel("Away player 2").selectOption({ label: "Ali" });
  await page.getByRole("button", { name: "Play this match" }).click();
  await expect(upNext()).toHaveText(/Hamza \+ Usman\s+v\s+Bilal \+ Ali/, { timeout: 10_000 });
  const tv = await page.context().newPage();
  await tv.goto(`/groups/${group2v2}/tv`);
  const now = tv.locator("section", { hasText: "Now playing" }).locator("p.display").first();
  await expect(now).toHaveText(/Hamza \+ Usman\s+v\s+Bilal \+ Ali/, { timeout: 20_000 });
  await tv.close();
});

test("round robin: a rematch chosen with change players shows on another screen", async () => {
  await page.goto(`/groups/${groupRoundRobin}?tab=tonight`);
  await page.getByRole("button", { name: "Change players" }).filter({ visible: true }).click();
  await page.getByLabel("Home player 1").selectOption({ label: "Bilal" });
  await page.getByLabel("Away player 1").selectOption({ label: "Hamza" });
  await page.getByRole("button", { name: "Play this match" }).click();
  await expect(upNext()).toHaveText(/Bilal\s+v\s+Hamza/, { timeout: 10_000 });
  const tv = await page.context().newPage();
  await tv.goto(`/groups/${groupRoundRobin}/tv`);
  const now = tv.locator("section", { hasText: "Now playing" }).locator("p.display").first();
  await expect(now).toHaveText(/Bilal\s+v\s+Hamza/, { timeout: 20_000 });
  await tv.close();
});
