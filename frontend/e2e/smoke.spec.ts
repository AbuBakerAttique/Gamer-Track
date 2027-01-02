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
  await rpc("set_first_name", { first_name: "Smoke" });
  await rpc("confirm_adult");
  await rpc("set_global_profile", { public_profile: true, country: "PK", psn_id: "PsnSmoke" });
  const group = await rpc<string>("create_group", { name: "Smoke FC", guests: ["Hamza", "Bilal", "Usman"] });
  await rpc("set_chain_five", { g: group, turn_on: true });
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
async function signedInPage(browser: Browser, options: Parameters<Browser["newContext"]>[0], session: Session = seed.session) {
  const context = await browser.newContext(options);
  const key = `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
  await context.addInitScript(([k, v]) => localStorage.setItem(k, v), [key, JSON.stringify(session)] as const);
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
  // The page stayed where it was opened (a tab in the address is not lost, nothing redirected).
  expect(new URL(page.url()).pathname + new URL(page.url()).search, `${path} address`).toBe(path);
}

test.describe("signed in", () => {
  let page: Page;
  test.beforeAll(async ({ browser }, info) => {
    page = await signedInPage(browser, info.project.use);
  });
  test.afterAll(async () => page?.context().close());

  test("home", async () => visit(page, "/?all=1", "My groups"));
  test("account: pick a theme, and it stays after a reload", async () => {
    await visit(page, "/account", "Account");
    const html = page.locator("html");
    await expect(html).toHaveAttribute("data-theme", "mono");
    await page.getByText("Galaxy", { exact: true }).click();
    await expect(html).toHaveAttribute("data-theme", "galaxy");
    await page.reload();
    await expect(html).toHaveAttribute("data-theme", "galaxy");
    await expect(page.getByRole("radio", { name: /Galaxy/ })).toBeChecked();
    await page.getByText("Warm Sunset", { exact: true }).click();
    await expect(html).toHaveAttribute("data-theme", "sunset");
    await page.goto("/account");
    await page.getByText("Black and white", { exact: true }).click();
    await expect(html).toHaveAttribute("data-theme", "mono");
  });
  test("account: change username", async () => {
    await visit(page, "/account", "Account");
    const field = page.getByLabel("Username", { exact: true });
    await expect(field).toHaveValue(seed.username);
    const renamed = `${seed.username}x`;
    try {
      await field.fill(renamed);
      await page.getByRole("button", { name: "Save username" }).click();
      await expect(page.getByRole("status").filter({ hasText: `You are now @${renamed}` })).toBeVisible();
    } finally {
      // Later tests open /u/<username>.
      await admin.from("profiles").update({ username: seed.username }).eq("id", seed.userId);
    }
  });
  test("no first name yet: a popup asks for it, then the table shows it with the username", async ({ browser }, info) => {
    const username = `nofn${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
    const email = `${username}@example.test`;
    const made = await admin.auth.admin.createUser({ email, password: `pw-${username}`, email_confirm: true });
    if (made.error) throw made.error;
    try {
      const db = createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
      const signedIn = await db.auth.signInWithPassword({ email, password: `pw-${username}` });
      if (signedIn.error) throw signedIn.error;
      expect((await db.rpc("set_username", { username })).error).toBeNull();
      const created = await db.rpc("create_group", { name: "Names FC", guests: ["Hamza"] });
      expect(created.error).toBeNull();
      const { data: players } = await db.from("players").select("id, user_id").eq("group_id", created.data as string);
      const me = players!.find((p) => p.user_id)!.id;
      const hamza = players!.find((p) => !p.user_id)!.id;
      const saved = await db.rpc("save_match", {
        g: created.data, match_id: null, side_a: [me], side_b: [hamza], goals_a: 2, goals_b: 1,
        half_length: 4, club_a: "", club_b: "", penalty_winner: null,
      });
      expect(saved.error).toBeNull();

      const page = await signedInPage(browser, info.project.use, signedIn.data.session);
      await page.goto("/?all=1");
      const popup = page.getByRole("dialog", { name: "What's your first name?" });
      await expect(popup).toBeVisible({ timeout: 20_000 });
      await popup.getByLabel("First name").fill("Zara");
      await popup.getByRole("button", { name: "Save" }).click();
      await expect(popup).toBeHidden();

      await page.goto(`/groups/${created.data}?tab=table`);
      const table = page.getByRole("table").first();
      await expect(table.getByText("Zara", { exact: true })).toBeVisible({ timeout: 20_000 });
      await expect(table.getByText(`(@${username})`)).toBeVisible();
      await page.context().close();
    } finally {
      await admin.auth.admin.deleteUser(made.data.user.id);
    }
  });
  test("delete account: typed confirmation, then the player stays as a guest", async ({ browser }, info) => {
    const username = `gone${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
    const email = `${username}@example.test`;
    const made = await admin.auth.admin.createUser({ email, password: `pw-${username}`, email_confirm: true });
    if (made.error) throw made.error;
    const db = createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
    const signedIn = await db.auth.signInWithPassword({ email, password: `pw-${username}` });
    if (signedIn.error) throw signedIn.error;
    let group = "";
    try {
      expect((await db.rpc("set_username", { username })).error).toBeNull();
      expect((await db.rpc("set_first_name", { first_name: "Gone" })).error).toBeNull();
      const created = await db.rpc("create_group", { name: "Gone FC", guests: ["Hamza"] });
      expect(created.error).toBeNull();
      group = created.data as string;

      const page = await signedInPage(browser, info.project.use, signedIn.data.session);
      await visit(page, "/account", "Account");
      await page.getByRole("button", { name: "Delete my account" }).click();
      const sheet = page.getByRole("dialog", { name: "Delete your account?" });
      const confirm = sheet.getByRole("button", { name: "Delete my account" });
      await expect(confirm).toBeDisabled();
      await sheet.getByLabel(`Type ${username} to confirm`).fill(username);
      await confirm.click();
      await page.waitForURL((u) => u.pathname === "/");
      await page.context().close();

      expect((await admin.auth.admin.getUserById(made.data.user.id)).data.user).toBeNull();
      const players = await admin.from("players").select("name, user_id").eq("group_id", group);
      expect(players.data).toContainEqual({ name: username, user_id: null });
    } finally {
      if (group) await admin.from("groups").delete().eq("id", group);
      await admin.auth.admin.deleteUser(made.data.user.id).catch(() => {});
    }
  });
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
    await expect(page.getByRole("dialog", { name: /^Scan/ })).toBeVisible({ timeout: 20_000 });
  });
  test("global", async () => visit(page, "/global", "Global"));
  test("sharing is set up: the server says so and Share buttons show", async () => {
    // The key is read per request: CI builds without it and only the server gets it.
    expect(await (await page.request.get("/api/share")).json()).toEqual({ configured: true });
    await visit(page, "/global", "Global");
    await expect(page.getByRole("button", { name: "Player card" })).toBeVisible();
  });
  test("friends", async () => visit(page, "/friends", "Friends"));
  test("tab bar: five tabs on phones, the current one marked; none on computers (#72)", async ({}, info) => {
    await visit(page, "/friends", "Friends");
    const bar = page.getByRole("navigation", { name: "Main" });
    if (info.project.name === "computer") {
      await expect(bar).toBeHidden();
      return;
    }
    await expect(bar).toBeVisible();
    await expect(bar.getByRole("link")).toHaveText(["Groups", "Global", "Friends", "Badges", "Account"]);
    await expect(bar.locator('[aria-current="page"]')).toHaveText("Friends");
    await bar.getByRole("link", { name: "Account" }).click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(bar.locator('[aria-current="page"]')).toHaveText("Account");
    // Floating at a fixed distance from the bottom (12px in the browser): the same on a short
    // page, a long page, and after scrolling to the end.
    // Measured on what you see: the outermost part of the bar that draws a background.
    const gap = () =>
      bar.evaluate((nav) => {
        const drawn = [nav, ...nav.querySelectorAll("*")].find((el) => getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)")!;
        return Math.round(innerHeight - drawn.getBoundingClientRect().bottom);
      });
    expect(await gap()).toBe(12);
    await bar.getByRole("link", { name: "Groups" }).click();
    await expect(page.getByText("Smoke FC").filter({ visible: true }).first()).toBeVisible();
    expect(await gap()).toBe(12);
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    expect(await gap()).toBe(12);
  });
  test("rules", async () => visit(page, "/rules", "How points work"));
  test("badges", async () => visit(page, "/badges", "Every badge"));
  test("global: My ranking chip when public, Join the global table when not", async () => {
    await visit(page, "/global", "Global");
    try {
      // Public: no profile form, a chip that jumps to your row.
      await expect(page.getByText("Public profile", { exact: true })).toHaveCount(0);
      const chip = page.getByRole("button", { name: /^My ranking: .*Show my row$/ });
      await expect(chip).toContainText(/matches to a place|of \d+ in the world/);
      await chip.click();
      await expect(page.locator("#me")).toBeInViewport();

      // Leave from the folded Edit profile, then join again.
      await page.getByText("Edit profile").click();
      await page.getByRole("button", { name: "Leave the global table" }).click();
      await page.getByRole("dialog", { name: "Leave the global table?" }).getByRole("button", { name: "Leave" }).click();
      const join = page.getByRole("button", { name: "Join the global table" });
      await expect(join).toBeVisible();
      await expect(chip).toHaveCount(0);
      await join.click();
      await expect(chip).toBeVisible();
    } finally {
      // Later tests need the public profile.
      await admin.from("profiles").update({ public_profile: true }).eq("id", seed.userId);
    }
  });
  for (const tab of ["tonight", "table", "matches", "players", "chain", "badges", "settings"]) {
    test(`group: ${tab}`, async () => visit(page, `/groups/${seed.group}?tab=${tab}`, "Smoke FC"));
  }
  test("chain five: make a game, then cancel it", async () => {
    await page.goto(`/groups/${seed.group}?tab=chain`);
    await page.getByRole("button", { name: "New game" }).click();
    await expect(page.getByRole("heading", { name: "Waiting to start" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Players in this game" })).toContainText("You");
    await page.getByRole("button", { name: "Cancel game" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Cancel game" }).click();
    await expect(page.getByRole("button", { name: "New game" })).toBeVisible();
  });
  test("group: a card game table", async () => visit(page, `/groups/${seed.group}?tab=table`, "UNO"));
  test("player page", async () => visit(page, `/groups/${seed.group}/players/${seed.guest}`, "Hamza"));
  test("invite", async () => visit(page, `/groups/${seed.group}/invite`, "Invite players"));
  test("year in review, shared as a card the server saves and draws", async () => {
    const year = new Date().getUTCFullYear();
    await visit(page, `/groups/${seed.group}/year?year=${year}`, "The awards");
    await page.getByRole("button", { name: "Share our year" }).click();
    const sheet = page.getByRole("dialog", { name: `Smoke FC: ${year} in review` });
    const image = sheet.getByRole("img", { name: `Smoke FC: ${year} in review` });
    await expect(image).toBeVisible({ timeout: 20_000 });
    const src = await image.getAttribute("src");
    const png = await page.request.get(src!);
    expect(png.status()).toBe(200);
    const body = await png.body();
    expect(`${body.readUInt32BE(16)}x${body.readUInt32BE(20)}`).toBe("1200x630");
    // The link anyone can open shows the card, titled for the year.
    const code = src!.match(/\/s\/([^/]+)\/image/)![1];
    await visit(page, `/s/${code}`, `Smoke FC: ${year} in review`);
  });
  test("problems: only app admins see error reports, and a crash in the page is reported", async () => {
    await visit(page, "/admin/errors", "Only app admins can see this");
    const message = `smoke crash ${Date.now().toString(36)}`;
    const saved = () => admin.from("error_reports").select("count, path, source").eq("message", message);
    try {
      expect((await admin.from("app_admins").insert({ user_id: seed.userId })).error).toBeNull();
      // A crash nobody catches, on a group page: it lands in the reports, with the route.
      await visit(page, `/groups/${seed.group}?tab=table`, "Smoke FC");
      await page.evaluate((m) => setTimeout(() => { throw new Error(m); }), message);
      await expect.poll(async () => (await saved()).data).toEqual([{ count: 1, path: "/groups/:id", source: "page" }]);
      await visit(page, "/admin/errors", "Problems");
      await expect(page.getByRole("list", { name: "Errors" }).getByText(message, { exact: true })).toBeVisible();
      await visit(page, "/account", "Account");
      await expect(page.getByRole("link", { name: /Problems/ })).toBeVisible();
    } finally {
      await admin.from("app_admins").delete().eq("user_id", seed.userId);
      await admin.from("error_reports").delete().eq("message", message);
    }
  });
  test("offline: a result entered with no connection waits, then is sent once (#46)", async ({ browser }, info) => {
    const phone = await signedInPage(browser, info.project.use);
    const count = async () => (await admin.from("matches").select("id", { count: "exact", head: true }).eq("group_id", seed.group)).count ?? 0;
    try {
      await visit(phone, `/groups/${seed.group}?tab=tonight`, "Smoke FC");
      const before = await count();
      await phone.context().setOffline(true);
      await phone.getByRole("button", { name: /Enter result/ }).filter({ visible: true }).first().click();
      await phone.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
      const waiting = phone.getByRole("region", { name: "Results on this phone" });
      await expect(waiting).toContainText("Waiting to send · 1");
      expect(await count()).toBe(before);
      await phone.context().setOffline(false);
      await expect(waiting).toHaveCount(0, { timeout: 15_000 });
      await expect.poll(count).toBe(before + 1);
    } finally {
      await phone.context().close();
    }
  });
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
  test("update: a new version takes over by itself, with no banner", async ({ page }) => {
    await page.goto("/rules");
    await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 20_000 });
    // A "new version": the worker under another script URL counts as an update, like a changed sw.js.
    // (Playwright can't intercept the browser's own fetch of sw.js to change its bytes.)
    await page.evaluate(() => navigator.serviceWorker.register("/sw.js?v=next", { scope: "/" }));
    const active = () => page.evaluate(async () => (await navigator.serviceWorker.getRegistration("/"))?.active?.scriptURL ?? "");
    await expect.poll(active, { timeout: 20_000 }).toContain("v=next");
    await expect(page.getByText("A new version of GameNight is ready")).toHaveCount(0);
    // The open page is not reloaded under the player.
    await expect(page.getByRole("heading", { name: "How points work" })).toBeVisible();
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
  test("scan a QR code without BarcodeDetector, then paste an invite link", async ({ browser }, info) => {
    // Safari on iPhone and Firefox have no BarcodeDetector: the button must still be there.
    const safari = await signedInPage(browser, info.project.use);
    await safari.addInitScript(() => delete (window as { BarcodeDetector?: unknown }).BarcodeDetector);
    await visit(safari, "/?all=1", "My groups");
    await safari.getByRole("button", { name: "Scan QR" }).click();
    await safari.getByLabel("Paste invite link").fill(`Join Smoke FC on GameNight: http://localhost/join/${seed.invite}`);
    await safari.getByRole("button", { name: "Open", exact: true }).click();
    await safari.waitForURL(new RegExp(`/join/${seed.invite}$`));
    await safari.context().close();
  });
});

test.describe("visitor", () => {
  test("front page", async ({ page }) => visit(page, "/", "Sign in"));
  test("installed app: sign-in leads with Sign in and explains its own sign-in", async ({ page }) => {
    // Opened from the Home Screen: (display-mode: standalone) matches.
    await page.addInitScript(() => {
      const real = window.matchMedia.bind(window);
      window.matchMedia = (q: string) => (q.includes("display-mode: standalone") ? ({ ...real(q), matches: true, media: q } as MediaQueryList) : real(q));
    });
    await visit(page, "/", "keeps its own sign-in");
    await expect(page.getByRole("button", { name: "Sign in", exact: true, pressed: true })).toBeVisible();
  });
  test("auth callback that can't finish here points to the Home Screen app", async ({ page }) => {
    // A code whose other half (the PKCE verifier) is not in this browser, as when a sign-in started
    // in the installed app opens in Safari.
    await page.goto("/auth/callback?code=00000000-0000-0000-0000-000000000000");
    await expect(page.getByText("Open GameNight from your Home Screen and sign in there")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("link", { name: "Sign in here instead" })).toBeVisible();
  });
  test("rules", async ({ page }) => visit(page, "/rules", "How points work"));
  test("badges", async ({ page }) => visit(page, "/badges", "Every badge"));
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
  test("global table", async ({ page }) => visit(page, "/global", seed.username));
});
