"use client";

import { useEffect, useRef, useState } from "react";
import { chime, setSoundOn, thunk, tick, useSoundOn } from "@/lib/sound";
import { Icon } from "./ui";

/** A random side of `count` names, joined like a team ("Ali + Sara"). */
function randomSide(names: string[], count: number) {
  const pool = [...names];
  const side: string[] = [];
  while (side.length < count && pool.length)
    side.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  return side.join(" + ");
}

/**
 * The names a reel rolls past: random sides, never the same twice in a row, then the answer, then
 * two more so the row under the answer is not empty when it stops. Returns the strip and where the answer is.
 */
function reelStrip(
  answer: string,
  names: string[],
  count: number,
  length: number,
) {
  const strip: string[] = [];
  const add = () => {
    let next = randomSide(names, count);
    for (let j = 0; j < 8 && (next === strip.at(-1) || next === answer); j++)
      next = randomSide(names, count);
    strip.push(next);
  };
  for (let i = 0; i < length - 1; i++) add();
  strip.push(answer);
  add();
  add();
  return { strip, at: length - 1 };
}

const ROW = 1.5; // em: one name's row in a reel
const HOLD_MS = 2600; // the result stays up this long after the last reel stops

/**
 * The random draw, full screen: one slot-machine reel per side rolls through the names of the
 * players who are here, slows down and stops on the drawn side, with a tick per name, a thunk per
 * stop and a chime at the end. Then it fades away by itself (or on a tap) and calls onDone.
 */
export function RandomDraw({
  sideA,
  sideB,
  names,
  count,
  onDone,
}: {
  sideA: string;
  sideB: string;
  names: string[];
  count: number;
  onDone: () => void;
}) {
  const [stopped, setStopped] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const sound = useSoundOn();
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    if (stopped < 2) return;
    chime();
    const out = setTimeout(() => setLeaving(true), HOLD_MS);
    return () => clearTimeout(out);
  }, [stopped]);

  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => done.current(), 350);
    return () => clearTimeout(t);
  }, [leaving]);

  const onStop = () => {
    thunk();
    setStopped((n) => n + 1);
  };

  return (
    <div
      className={`fixed inset-0 z-30 grid place-items-center overflow-hidden bg-background/95 p-4 backdrop-blur-md ${leaving ? "draw-out" : "animate-fade-in"}`}
      role="status"
      aria-live="polite"
      onClick={() => stopped >= 2 && setLeaving(true)}
    >
      <span className="sr-only">
        {stopped >= 2 ? `${sideA} versus ${sideB}` : "Drawing names…"}
      </span>
      <button
        type="button"
        className="btn-quiet absolute top-3 right-3 text-foreground"
        onClick={(e) => (e.stopPropagation(), setSoundOn(!sound))}
        aria-label={sound ? "Turn sound off" : "Turn sound on"}
        title={sound ? "Sound on" : "Sound off"}
      >
        <Icon name={sound ? "volume" : "mute"} />
      </button>
      <div
        aria-hidden
        className="flex w-full max-w-[min(96vw,170vh)] flex-col items-center gap-[2.5vh]"
      >
        <span
          className={`label text-[clamp(1rem,2.6vh,2rem)] ${stopped >= 2 ? "text-gain" : "text-accent"}`}
        >
          {stopped >= 2 ? "The draw is in" : "Random draw"}
        </span>
        <div className="flex w-full flex-col items-stretch gap-[2vh] text-[clamp(1.75rem,min(7vh,8vw),6.5rem)] lg:flex-row lg:items-center">
          <Reel
            answer={sideA}
            names={names}
            count={count}
            length={26}
            duration={2600}
            onStop={onStop}
          />
          <span
            className={`display shrink-0 self-center text-[0.6em] text-foreground/80 italic transition ${stopped >= 2 ? "scale-125 text-accent" : ""}`}
          >
            v
          </span>
          <Reel
            answer={sideB}
            names={names}
            count={count}
            length={40}
            duration={4000}
            onStop={onStop}
            glow
          />
        </div>
        <span
          className={`text-[clamp(0.9rem,2vh,1.4rem)] text-foreground/80 transition-opacity ${stopped >= 2 ? "opacity-100" : "opacity-0"}`}
        >
          Tap to close
        </span>
      </div>
    </div>
  );
}

/** One slot-machine reel: names roll up fast, slow down with a tick for each, and stop on `answer`. */
function Reel({
  answer,
  names,
  count,
  length,
  duration,
  onStop,
  glow,
}: {
  answer: string;
  names: string[];
  count: number;
  length: number;
  duration: number;
  onStop: () => void;
  glow?: boolean;
}) {
  const [{ strip, at }] = useState(() =>
    reelStrip(answer, names, count, length),
  );
  const [landed, setLanded] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const stop = useRef(onStop);
  useEffect(() => {
    stop.current = onStop;
  });

  useEffect(() => {
    const last = at;
    const place = (pos: number) => {
      if (track.current)
        track.current.style.transform = `translateY(${(1 - pos) * ROW}em)`;
    };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      place(last);
      const t = setTimeout(() => (setLanded(true), stop.current()), 300);
      return () => clearTimeout(t);
    }
    let frame = 0;
    let start = 0;
    let row = 0;
    let lastTick = 0;
    const step = (now: number) => {
      if (!start) start = now;
      const t = Math.min(1, (now - start) / duration);
      // Fast at first, then a long slow-down, like a real reel.
      const pos = (1 - Math.pow(1 - t, 4)) * last;
      place(pos);
      const r = Math.round(pos);
      if (r !== row) {
        row = r;
        if (now - lastTick > 28) {
          tick();
          lastTick = now;
        }
      }
      if (t < 1) frame = requestAnimationFrame(step);
      else {
        setLanded(true);
        stop.current();
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [at, duration]);

  return (
    <div
      className={`relative w-full min-w-0 shrink-0 overflow-hidden rounded-[0.4em] lg:w-auto lg:flex-1 border-2 bg-black/40 shadow-[inset_0_0.15em_0.6em_rgba(0,0,0,0.6)] transition-colors ${landed ? "border-accent" : "border-white/15"}`}
      style={{ height: `${ROW * 3}em` }}
    >
      {/* The pay line across the middle row. */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-1/2 z-10 -translate-y-1/2 border-y-2 ${landed ? "border-accent bg-accent/15" : "border-white/25 bg-white/5"}`}
        style={{ height: `${ROW}em` }}
      />
      <div
        ref={track}
        className="will-change-transform"
        style={{ transform: `translateY(${ROW}em)` }}
      >
        {strip.map((n, i) => (
          <div
            key={i}
            className={`display flex items-center justify-center truncate px-[0.4em] whitespace-nowrap ${i === at && landed ? `name-land ${glow ? "glow" : ""}` : ""}`}
            style={{ height: `${ROW}em` }}
          >
            {n}
          </div>
        ))}
      </div>
      {/* Fades top and bottom, so names roll in and out like on a drum. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[1.1em] bg-gradient-to-b from-black/80 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[1.1em] bg-gradient-to-t from-black/80 to-transparent" />
    </div>
  );
}
