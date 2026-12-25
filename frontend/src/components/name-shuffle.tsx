"use client";

import { useEffect, useState } from "react";

/** A random side of `count` names from `names`, joined like a team ("Ali + Sara"). */
function randomSide(names: string[], count: number) {
  const pool = [...names];
  const side: string[] = [];
  while (side.length < count && pool.length) side.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  return side.join(" + ");
}

/**
 * A name (or a team, "Ali + Sara") that lands like a roulette: random names from `names` flick
 * past, slowing down, then the real one lands with a pop. Without `spin` (or under reduced motion)
 * it is just the text. It spins once, when it first shows: give it a new key for a new draw.
 */
export function NameShuffle({ text, names, count = 1, spin, duration = 2000 }: { text: string; names: string[]; count?: number; spin: boolean; duration?: number }) {
  // Starts on someone else, so the answer never shows before the spin.
  const [shown, setShown] = useState(() => (spin ? names.find((n) => !text.includes(n)) ?? "" : text));
  const [landed, setLanded] = useState(!spin);

  useEffect(() => {
    if (!spin) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || names.length < 2) {
      const t = setTimeout(() => {
        setShown(text);
        setLanded(true);
      });
      return () => clearTimeout(t);
    }
    let timer: ReturnType<typeof setTimeout>;
    let elapsed = 0;
    let gap = 55;
    let last = "";
    const tick = () => {
      if (elapsed >= duration) {
        setShown(text);
        setLanded(true);
        return;
      }
      let next = randomSide(names, count);
      // A new name each flick, and never the answer until it lands.
      for (let i = 0; i < 8 && (next === last || next === text); i++) next = randomSide(names, count);
      last = next;
      setShown(next);
      elapsed += gap;
      gap = Math.min(gap * 1.13, 320);
      timer = setTimeout(tick, gap);
    };
    timer = setTimeout(tick, 0);
    return () => clearTimeout(timer);
    // Spins once per mount: a new draw remounts it with a new key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!spin) return <>{text}</>;
  return (
    <>
      <span aria-hidden className={landed ? "name-land" : "name-roll"}>
        {shown}
      </span>
      <span className="sr-only">{landed ? text : "Drawing names…"}</span>
    </>
  );
}
