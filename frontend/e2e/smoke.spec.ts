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
  test("manifest: screenshots and shortcut icons load at the sizes it states", async () => {
    const manifest = await (await page.request.get("/manifest.webmanifest")).json();
    expect(manifest.shortcuts.map((x: { url: string }) => x.url)).toEqual(["/?shortcut=result", "/?shortcut=scan"]);
    for (const image of [...manifest.screenshots, ...manifest.shortcuts.flatMap((x: { icons: unknown[] }) => x.icons)] as { src: string; sizes: string }[]) {
      const response = await page.request.get(image.src);
      expect(response.status(), image.src).toBe(200);
      const png = await response.body();
      // A PNG's width and height are bytes 16 to 24.
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, image.src).toBe(image.sizes);
    }
  });
  test("shortcut: Enter a result opens the live group's result sheet", async () => {
    await page.goto("/?shortcut=result");
    await expect(page).toHaveURL(new RegExp(`/groups/${seed.group}\\?tab=tonight$`), { timeout: 20_000 });
    await expect(page.getByRole("dialog").getByRole("button", { name: "Save", exact: true })).toBeVisible();
  });
  test("shortcut: Scan a QR code opens the scanner", async () => {
    await page.goto("/?shortcut=scan");
    await expect(page.getByRole("dialog", { name: "Scan a QR code" })).toBeVisible({ timeout: 20_000 });
  });
  test("global", async () => visit(page, "/global", "Global"));
  test("friends", async () => visit(page, "/friends", "Friends"));
  test("rules", async () => visit(page, "/rules", "How points work"));
  for (const tab of ["tonight", "table", "matches", "players", "badges", "settings"]) {
    test(`group: ${tab}`, async () => visit(page, `/groups/${seed.group}?tab=${tab}`, "Smoke FC"));
  }
  test("group: a card game table", async () => visit(page, `/groups/${seed.group}?tab=table`, "UNO"));
  // Opening the app on a tab link must land on that tab, not on Tonight (#20: the tab was lost on load).
  test("group: a link to a tab keeps the tab", async () => {
    await page.goto(`/groups/${seed.group}?tab=players`);
    await expect(page.locator('[aria-current="page"]', { hasText: "Players" }).filter({ visible: true }).first()).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1500);
    expect(new URL(page.url()).searchParams.get("tab")).toBe("players");
  });
  test("player page", async () => visit(page, `/groups/${seed.group}/players/${seed.guest}`, "Hamza"));
  test("invite", async () => visit(page, `/groups/${seed.group}/invite`, "Invite players"));
  test("TV mode", async () => visit(page, `/groups/${seed.group}/tv`, "Now playing"));
  test("public profile", async () => visit(page, `/u/${seed.username}`, seed.username));
  test("scan a QR code without BarcodeDetector, then paste an invite link", async ({ browser }, info) => {
    // Safari on iPhone and Firefox have no BarcodeDetector: the button must still be there.
    const safari = await signedInPage(browser, info.project.use);
    await safari.addInitScript(() => delete (window as { BarcodeDetector?: unknown }).BarcodeDetector);
    await visit(safari, "/?all=1", "My groups");
    await safari.getByRole("button", { name: "Scan a QR code" }).click();
    await safari.getByLabel("Paste invite link").fill(`Join Smoke FC on GameNight: http://localhost/join/${seed.invite}`);
    await safari.getByRole("button", { name: "Open", exact: true }).click();
    await safari.waitForURL(new RegExp(`/join/${seed.invite}$`));
    await safari.context().close();
  });
});

test.describe("visitor", () => {
  test("welcome", async ({ page }) => visit(page, "/welcome", /./));
  test("rules", async ({ page }) => visit(page, "/rules", "How points work"));
  test("invite link", async ({ page }) => visit(page, `/join/${seed.invite}`, "Smoke FC"));
  // Profiles are for signed-in players (README): a visitor is sent to sign in, then comes back.
  test("public profile asks to sign in", async ({ page }) => {
    await page.goto(`/u/${seed.username}`);
    await expect(page).toHaveURL(/\/(#start)?$/, { timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Sign in" }).first()).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("gamenight-next"))).toBe(`/u/${seed.username}`);
  });
});
