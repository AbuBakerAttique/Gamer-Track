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
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

export const soundOn = () =>
  typeof localStorage === "undefined" || localStorage.getItem(KEY) !== "off";

export function setSoundOn(on: boolean) {
  localStorage.setItem(KEY, on ? "on" : "off");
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
  const a = soundOn() ? audio() : null;
  if (!a || a.state !== "running") return;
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
