import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient, type Session } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const secret = process.env.SUPABASE_SECRET_KEY!;
const admin = createClient(url, secret, { auth: { persistSession: false } });

type Seed = { session: Session; userId: string; username: string; group: string; guest: string; invite: string };
let seed: Seed;

/** One signed-in user with a group, results, a card game, a live session and a public profile. */
test.beforeAll(async () => {
  expect(url && publishable && secret, "needs frontend/.env.local and frontend/.env.test.local").toBeTruthy();
  const username = `smoke${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
  const email = `${username}@example.test`;
  const password = `pw-${username}`;
  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (made.error) throw made.error;
  const db = createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
  const signedIn = await db.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  const rpc = async <T>(fn: string, args: Record<string, unknown> = {}) => {
    const r = await db.rpc(fn, args);
    if (r.error) throw new Error(`${fn}: ${r.error.message}`);
    return r.data as T;
  };

  await rpc("set_username", { username });
  await rpc("confirm_adult");
  await rpc("set_global_profile", { public_profile: true, country: "PK", psn_id: "PsnSmoke" });
  const group = await rpc<string>("create_group", { name: "Smoke FC", guests: ["Hamza", "Bilal", "Usman"] });
  const { data: players } = await db.from("players").select("id, name, user_id").eq("group_id", group);
  const me = players!.find((p) => p.user_id === made.data.user.id)!.id;
  const id = (name: string) => players!.find((p) => p.name === name)!.id;
  const save = (a: string, b: string, goalsA: number, goalsB: number) =>
    rpc("save_match", { g: group, match_id: null, side_a: [a], side_b: [b], goals_a: goalsA, goals_b: goalsB });
  await save(me, id("Hamza"), 2, 1);
  await save(id("Bilal"), id("Usman"), 0, 0);
  await save(me, id("Bilal"), 1, 3);
  const uno = await rpc<string>("add_game", { g: group, name: "UNO", format: "ffa" });
  await rpc("save_card_result", { g: group, result_id: null, game_id: uno, placings: [me, id("Hamza"), id("Bilal")] });
  await rpc("set_session", { g: group, mode: "winner", size: 1, present: [me, id("Hamza"), id("Bilal"), id("Usman")] });
  await save(me, id("Usman"), 3, 0);
  const invite = await rpc<string>("invite_code", { g: group });
  seed = { session: signedIn.data.session, userId: made.data.user.id, username, group, guest: id("Hamza"), invite };
});

test.afterAll(async () => {
  if (seed) await admin.auth.admin.deleteUser(seed.userId);
});

/** A page as the seeded user: the session goes where the app keeps it before any script runs. */
async function signedInPage(browser: Browser, options: Parameters<Browser["newContext"]>[0]) {
  const context = await browser.newContext(options);
  const key = `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
  await context.addInitScript(([k, v]) => localStorage.setItem(k, v), [key, JSON.stringify(seed.session)] as const);
  return context.newPage();
}

/**
 * Opens a page and checks it loaded properly: the expected text shows, nothing is still
 * loading, there is no error message, and the browser saw no crash or console error.
 */
async function visit(page: Page, path: string, expected: string | RegExp) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`crash: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console: ${m.text()}`);
  });
  const response = await page.goto(path);
  expect(response?.status(), `${path} status`).toBeLessThan(400);
  await expect(page.getByText(expected).filter({ visible: true }).first(), `${path} shows ${expected}`).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("status").filter({ hasText: "Loading" }), `${path} still loading`).toHaveCount(0, { timeout: 20_000 });
  // Next.js keeps an empty role="alert" for announcing page changes; any other alert is an error message.
  const errors = page.locator('[role="alert"]:not(#__next-route-announcer__)').filter({ hasText: /\S/ });
  await expect(errors, `${path} shows an error`).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(problems, `${path} browser errors`).toEqual([]);
}

test.describe("signed in", () => {
  let page: Page;
  test.beforeAll(async ({ browser }, info) => {
    page = await signedInPage(browser, info.project.use);
  });
  test.afterAll(async () => page?.context().close());

  test("home", async () => visit(page, "/?all=1", "My groups"));
  test("new group", async () => visit(page, "/new", "New group"));
  test("global", async () => visit(page, "/global", "Global"));
  test("friends", async () => visit(page, "/friends", "Friends"));
  test("rules", async () => visit(page, "/rules", "How points work"));
  for (const tab of ["tonight", "table", "matches", "players", "badges", "settings"]) {
    test(`group: ${tab}`, async () => visit(page, `/groups/${seed.group}?tab=${tab}`, "Smoke FC"));
  }
  test("group: a card game table", async () => visit(page, `/groups/${seed.group}?tab=table`, "UNO"));
  test("player page", async () => visit(page, `/groups/${seed.group}/players/${seed.guest}`, "Hamza"));
  test("invite", async () => visit(page, `/groups/${seed.group}/invite`, "Invite players"));
  // Service worker tests: each uses its own fresh page, not the signed-in one.
  test("offline: a page opened before opens from the saved copy", async ({ page, context }) => {
    await page.goto("/rules");
    await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 20_000 });
    // Opened again now that the service worker is in charge: the page and its files are saved.
    await visit(page, "/rules", "How points work");
    await context.setOffline(true);
    try {
      await page.reload();
      await expect(page.getByRole("heading", { name: /how points work/i }).first()).toBeVisible({ timeout: 10_000 });
      // Styled from the saved CSS, not a bare page.
      expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
    } finally {
      await context.setOffline(false);
    }
  });
  test("offline: a saved group page says to check the connection instead of loading forever", async ({ browser }, info) => {
    const saved = await signedInPage(browser, info.project.use);
    try {
      await saved.goto(`/groups/${seed.group}`);
      await saved.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 20_000 });
      await visit(saved, `/groups/${seed.group}`, "Smoke FC");
      // Nothing saved for offline use (as on a phone that never loaded this data).
      await saved.evaluate(() => Object.keys(localStorage).forEach((k) => k.startsWith("gamenight-offline:") && localStorage.removeItem(k)));
      await saved.context().setOffline(true);
      await saved.reload();
      await expect(saved.getByText("Check your connection").first()).toBeVisible({ timeout: 15_000 });
    } finally {
      await saved.context().close();
    }
  });
  test("update: a new version waits until Reload is tapped", async ({ page }) => {
    await page.goto("/rules");
    await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 20_000 });
    // A "new version": the worker under another script URL counts as an update, like a changed sw.js.
    // (Playwright can't intercept the browser's own fetch of sw.js to change its bytes.)
    await page.evaluate(() => navigator.serviceWorker.register("/sw.js?v=next", { scope: "/" }));
    const banner = page.getByRole("status").filter({ hasText: "A new version of GameNight is ready" });
    await expect(banner).toBeVisible({ timeout: 20_000 });
    // It waits: the page is still run by the old version until the tap.
    const active = () => page.evaluate(async () => (await navigator.serviceWorker.getRegistration("/"))?.active?.scriptURL ?? "");
    expect(await active()).not.toContain("v=next");
    await Promise.all([page.waitForEvent("load"), banner.getByRole("button", { name: "Reload" }).click()]);
    await expect.poll(active).toContain("v=next");
  });
  test("TV mode", async () => visit(page, `/groups/${seed.group}/tv`, "Now playing"));
  test("offline: a group and Global show their saved data with an Offline bar", async ({ browser }, info) => {
    const saved = await signedInPage(browser, info.project.use);
    try {
      await saved.goto(`/groups/${seed.group}`);
      await saved.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 20_000 });
      // Opened once online: the pages and their data are saved.
      await visit(saved, `/groups/${seed.group}`, "Smoke FC");
      await visit(saved, "/global", "Global");
      await saved.context().setOffline(true);
      const bar = saved.getByRole("status").filter({ hasText: /^Offline · last updated/ });
      await saved.goto(`/groups/${seed.group}`).catch(() => {});
      await expect(bar).toBeVisible({ timeout: 10_000 });
      await expect(saved.getByText("Hamza", { exact: true }).filter({ visible: true }).first()).toBeVisible();
      await saved.goto("/global").catch(() => {});
      await expect(bar).toBeVisible({ timeout: 10_000 });
      await expect(saved.getByText(`@${seed.username}`).filter({ visible: true }).first()).toBeVisible();
      // The next day, still offline: the sign-in has expired and can't be renewed yet.
      const key = `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
      await saved.evaluate((k) => {
        const session = JSON.parse(localStorage.getItem(k)!);
        localStorage.setItem(k, JSON.stringify({ ...session, expires_at: Math.floor(Date.now() / 1000) - 3600 }));
      }, key);
      await saved.goto(`/groups/${seed.group}`).catch(() => {});
      await expect(bar).toBeVisible({ timeout: 10_000 });
      await expect(saved).toHaveURL(new RegExp(`/groups/${seed.group}`));
      await expect(saved.getByText("Smoke FC", { exact: true }).filter({ visible: true }).first()).toBeVisible();
      // Back online: live data, no bar.
      await saved.context().setOffline(false);
      await expect(bar).toHaveCount(0, { timeout: 10_000 });
    } finally {
      await saved.context().close();
    }
  });
  test("public profile", async () => visit(page, `/u/${seed.username}`, seed.username));
});

test.describe("visitor", () => {
  test("welcome", async ({ page }) => visit(page, "/welcome", /./));
  test("rules", async ({ page }) => visit(page, "/rules", "How points work"));
  test("offline: a page that can't load shows the offline page", async ({ page, context }) => {
    await page.goto("/rules");
    // The service worker installs (saving the offline page) and takes over this tab.
    await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 20_000 });
    await context.setOffline(true);
    try {
      await page.goto("/global").catch(() => {});
      await expect(page.getByRole("heading", { name: "You’re offline" })).toBeVisible({ timeout: 10_000 });
      // The icon comes from the saved copy too.
      expect(await page.locator("main img").evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
    } finally {
      await context.setOffline(false);
    }
  });
  test("invite link", async ({ page }) => visit(page, `/join/${seed.invite}`, "Smoke FC"));
  test("public profile", async ({ page }) => visit(page, `/u/${seed.username}`, seed.username));
});
