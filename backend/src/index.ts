import { randomUUID } from "node:crypto";
import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { suggest } from "./queue.js";
import { rankings } from "./rankings.js";
import { groups, save } from "./store.js";
import type { Group } from "./types.js";

const app = new Hono();
app.use("*", cors({ origin: process.env.FRONTEND_URL ?? "http://localhost:3000" }));

const fail = (message: string, status: 400 | 404 = 400): never => {
  throw new HTTPException(status, { res: Response.json({ error: message }, { status }) });
};
const text = (value: unknown, label: string) => {
  const result = typeof value === "string" ? value.trim().slice(0, 40) : "";
  return result || fail(`${label} is required`);
};
const find = (id: string): Group => groups.find((g) => g.id === id) ?? fail("Group not found", 404);

// Every field is validated by the route that reads it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const readBody = (c: Context): Promise<any> =>
  c.req.json().catch(() => fail("Send a JSON body"));

const view = (group: Group) => ({
  ...group,
  tables: {
    "1v1": rankings(group.players, group.matches, 1),
    "2v2": rankings(group.players, group.matches, 2),
  },
  suggestion: suggest(group),
});

function addPlayer(group: Group, value: unknown) {
  const name = text(value, "Player name");
  if (group.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) fail(`${name} is already in the group`);
  group.players.push({ id: randomUUID(), name });
}

const members = (group: Group, ids: unknown): string[] => {
  if (!Array.isArray(ids) || new Set(ids).size !== ids.length) return fail("Pick each player once");
  if (!ids.every((id) => group.players.some((p) => p.id === id))) return fail("Unknown player");
  return ids;
};

app.get("/groups", (c) => c.json(groups.map((g) => ({ id: g.id, name: g.name, players: g.players.length }))));

app.post("/groups", async (c) => {
  const body = await readBody(c);
  const group: Group = { id: randomUUID(), name: text(body.name, "Group name"), players: [], matches: [], session: null };
  for (const name of body.players ?? []) addPlayer(group, name);
  groups.push(group);
  save();
  return c.json(view(group), 201);
});

app.get("/groups/:id", (c) => c.json(view(find(c.req.param("id")))));

app.post("/groups/:id/players", async (c) => {
  const group = find(c.req.param("id"));
  addPlayer(group, (await readBody(c)).name);
  save();
  return c.json(view(group), 201);
});

app.post("/groups/:id/matches", async (c) => {
  const group = find(c.req.param("id"));
  const body = await readBody(c);
  const sideA = members(group, body.sideA);
  const sideB = members(group, body.sideB);
  members(group, [...sideA, ...sideB]);
  if (sideA.length !== sideB.length || ![1, 2].includes(sideA.length)) fail("Matches are 1v1 or 2v2");
  const goals = [body.goalsA, body.goalsB];
  if (!goals.every((g) => Number.isInteger(g) && g >= 0 && g <= 99)) fail("Goals must be whole numbers from 0 to 99");
  if (![3, 4, 5, 6].includes(body.halfLength)) fail("Half length must be 3, 4, 5 or 6");

  group.matches.push({
    id: randomUUID(),
    sideA,
    sideB,
    goalsA: body.goalsA,
    goalsB: body.goalsB,
    halfLength: body.halfLength,
    clubA: String(body.clubA ?? "").trim().slice(0, 40),
    clubB: String(body.clubB ?? "").trim().slice(0, 40),
    playedAt: new Date().toISOString(),
    sessionId: group.session?.id ?? null,
  });
  save();
  return c.json(view(group), 201);
});

app.delete("/groups/:id/matches/:matchId", (c) => {
  const group = find(c.req.param("id"));
  const index = group.matches.findIndex((m) => m.id === c.req.param("matchId"));
  if (index < 0) fail("Match not found", 404);
  group.matches.splice(index, 1);
  save();
  return c.json(view(group));
});

// Starts a session, or updates the one already running.
app.put("/groups/:id/session", async (c) => {
  const group = find(c.req.param("id"));
  const body = await readBody(c);
  if (!["fair", "winner"].includes(body.mode)) fail("Unknown rotation mode");
  if (![1, 2].includes(body.size)) fail("Size must be 1 or 2");
  group.session = {
    id: group.session?.id ?? randomUUID(),
    present: members(group, body.present),
    mode: body.mode,
    size: body.size,
  };
  save();
  return c.json(view(group));
});

app.delete("/groups/:id/session", (c) => {
  const group = find(c.req.param("id"));
  group.session = null;
  save();
  return c.json(view(group));
});

export default app;
