// Little sounds made in the browser (no sound files): the random draw's reel ticks, stops and chime.
// Browsers only play sound after the person has tapped or pressed a key on the page, so
// useSoundUnlock() wakes the audio up on the first tap. Sound can be turned off; it is remembered.
import { useEffect, useSyncExternalStore } from "react";

const KEY = "gamenight-sound";
let ctx: AudioContext | null = null;
const listeners = new Set<() => void>();

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const C =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  // "interrupted" is iOS after a call or the screen locking: it needs waking up like "suspended".
  if (ctx.state !== "running" && ctx.state !== "closed") ctx.resume().catch(() => {});
  return ctx;
}

/** Runs a sound now, or as soon as the audio wakes. Waking right after a tap takes a moment, so
 *  the first sound would be lost; one that waits longer is dropped, so a pile of sounds made
 *  before any tap does not all play at once on the first one. */
function ready(run: (a: AudioContext) => void) {
  const a = soundOn() ? audio() : null;
  if (!a || a.state === "closed") return;
  if (a.state === "running") return run(a);
  const asked = Date.now();
  a.resume()
    .then(() => {
      if (a.state === "running" && Date.now() - asked < 500) run(a);
    })
    .catch(() => {});
}

export function soundOn() {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true; // No storage (the server, or a browser that blocks it): sound stays on.
  }
}

export function setSoundOn(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {}
  if (on) audio();
  listeners.forEach((l) => l());
}

/** Whether sound is on, kept in step with the toggle. */
export function useSoundOn() {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    soundOn,
    () => true,
  );
}

/** Wakes the audio on any tap or key press, so later sounds can play without one. */
export function useSoundUnlock() {
  useEffect(() => {
    const wake = () => {
      if (soundOn()) audio();
    };
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    return () => {
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
    };
  }, []);
}

function tone(
  freq: number,
  {
    at = 0,
    length = 0.1,
    type = "sine" as OscillatorType,
    volume = 0.2,
    slideTo,
  }: {
    at?: number;
    length?: number;
    type?: OscillatorType;
    volume?: number;
    slideTo?: number;
  } = {},
) {
  ready((a) => {
    const start = a.currentTime + at;
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo)
      osc.frequency.exponentialRampToValueAtTime(slideTo, start + length);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(gain).connect(a.destination);
    osc.start(start);
    osc.stop(start + length + 0.02);
  });
}

/** A reel clicking past one name. */
export const tick = () =>
  tone(1900 + Math.random() * 200, {
    length: 0.03,
    type: "square",
    volume: 0.05,
  });

/** A reel stopping on its name. */
export function thunk() {
  tone(180, { length: 0.18, type: "triangle", volume: 0.35, slideTo: 90 });
  tone(1200, { length: 0.08, type: "sine", volume: 0.08 });
}

/** The draw is done: a bright rising chime. */
export function chime() {
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
    tone(f, { at: i * 0.09, length: 0.6, type: "sine", volume: 0.16 }),
  );
  tone(1567.98, { at: 0.36, length: 0.9, type: "triangle", volume: 0.06 });
}

/** A short burst of filtered noise: the click of clay on felt. */
function noise({
  at = 0,
  length = 0.05,
  freq = 3000,
  q = 1.2,
  volume = 0.3,
}: {
  at?: number;
  length?: number;
  freq?: number;
  q?: number;
  volume?: number;
} = {}) {
  ready((a) => {
    const start = a.currentTime + at;
    const frames = Math.ceil(a.sampleRate * length);
    const buffer = a.createBuffer(1, frames, a.sampleRate);
    const data = buffer.getChannelData(0);
    // Noise that dies away fast, so it clicks rather than hisses.
    for (let i = 0; i < frames; i++)
      data[i] = (Math.random() * 2 - 1) * (1 - i / frames) ** 3;
    const src = a.createBufferSource();
    src.buffer = buffer;
    const filter = a.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = a.createGain();
    gain.gain.value = volume;
    src.connect(filter).connect(gain).connect(a.destination);
    src.start(start);
  });
}

/** Chain Five: a chip put down on the board. A sharp click, a little bounce, a soft thud. */
export function chipDown() {
  noise({ length: 0.045, freq: 3200, volume: 0.55 });
  noise({ at: 0.055, length: 0.03, freq: 3800, volume: 0.18 });
  tone(240, { length: 0.09, type: "triangle", volume: 0.22, slideTo: 120 });
}

/** Chain Five: a chip taken off by a one-eyed Jack. A scrape that rises. */
export function chipUp() {
  noise({ length: 0.09, freq: 1800, q: 0.8, volume: 0.3 });
  tone(300, { length: 0.14, type: "triangle", volume: 0.14, slideTo: 620 });
}

/** Chain Five: a line of five made. */
export function lineMade() {
  [659.25, 783.99, 987.77].forEach((f, i) =>
    tone(f, { at: 0.12 + i * 0.08, length: 0.4, type: "sine", volume: 0.14 }),
  );
}
