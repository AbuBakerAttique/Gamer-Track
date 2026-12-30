// The random match and "play these players next", shared by the Tonight tab and the TV.
import { seededShuffle, withTeamsInOrder } from "@/lib/game/queue";
import type { Session } from "@/lib/game/types";
import { db } from "@/lib/supabase";

export type Sides = { sideA: string[]; sideB: string[] };

/**
 * Draws the next match at random from everyone who is here: not the same match as `current` when
 * others could play. Null when too few are here.
 */
export function drawSides(
  session: Session,
  current: Sides | null,
): Sides | null {
  const size = session.size;
  const pool = session.present;
  if (pool.length < size * 2) return null;
  const now = current ? [...current.sideA, ...current.sideB].sort().join() : "";
  const shuffle = () =>
    seededShuffle(pool, Math.floor(Math.random() * 2 ** 32));
  let draw = shuffle();
  for (
    let i = 0;
    i < 20 &&
    pool.length > size * 2 &&
    draw
      .slice(0, size * 2)
      .sort()
      .join() === now;
    i++
  )
    draw = shuffle();
  return { sideA: draw.slice(0, size), sideB: draw.slice(size, size * 2) };
}

/**
 * Plays exactly these players next. Everyone else who is here sits this one out, so every phone
 * and the TV suggest the same match; saving the result clears it, as with any skip.
 */
export async function playSides(
  groupId: string,
  session: Session,
  sides: Sides,
) {
  const picked = [...sides.sideA, ...sides.sideB];
  const stillSkipped = picked.filter((id) => session.skipped.includes(id));
  // 2v2 and round robin: the order of who is here carries the sides to every screen (see suggest).
  const ordered =
    session.size === 2 || session.mode === "round_robin"
      ? withTeamsInOrder(session.present, sides.sideA, sides.sideB)
      : session.present;
  if (stillSkipped.length) {
    // A skip cannot be undone directly: leaving and coming back clears it.
    await db().setSession(
      groupId,
      session.mode,
      session.size,
      session.present.filter((id) => !stillSkipped.includes(id)),
    );
  }
  if (stillSkipped.length || ordered.join() !== session.present.join())
    await db().setSession(groupId, session.mode, session.size, ordered);
  const others = session.present.filter((id) => !picked.includes(id));
  if (others.length) await db().skip(groupId, others);
}
