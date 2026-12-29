"use client";

import { useEffect, useRef, useState } from "react";
import { isInstalled } from "@/lib/push";

const TRIGGER = 70;

/** True when the touch started inside something scrolled down, in an open sheet, or in a full-screen game. */
function insideScrolled(target: EventTarget | null): boolean {
  if (document.querySelector("dialog[open]")) return true;
  for (let el = target as HTMLElement | null; el && el !== document.body; el = el.parentElement) {
    if (el.scrollTop > 0 || el.hasAttribute("data-no-pull")) return true;
  }
  return false;
}

/**
 * Pull down to reload, for the app opened from the home screen: phones give installed apps no
 * pull-to-refresh of their own. In a browser tab the browser's own one is used.
 */
export function PullToRefresh() {
  const [pull, setPull] = useState(0);
  const [loading, setLoading] = useState(false);
  const start = useRef<number | null>(null);
  const distance = useRef(0);

  useEffect(() => {
    if (!isInstalled()) return;
    const down = (e: TouchEvent) => {
      start.current = window.scrollY <= 0 && e.touches.length === 1 && !insideScrolled(e.target) ? e.touches[0].clientY : null;
    };
    const move = (e: TouchEvent) => {
      if (start.current === null) return;
      const dy = e.touches[0].clientY - start.current;
      distance.current = dy > 0 && window.scrollY <= 0 ? Math.min(dy * 0.5, 110) : 0;
      setPull(distance.current);
    };
    const up = () => {
      if (start.current !== null && distance.current >= TRIGGER) {
        setLoading(true);
        setPull(TRIGGER);
        location.reload();
      } else setPull(0);
      start.current = null;
      distance.current = 0;
    };
    window.addEventListener("touchstart", down, { passive: true });
    window.addEventListener("touchmove", move, { passive: true });
    window.addEventListener("touchend", up);
    window.addEventListener("touchcancel", up);
    return () => {
      window.removeEventListener("touchstart", down);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("touchend", up);
      window.removeEventListener("touchcancel", up);
    };
  }, []);

  if (!pull && !loading) return null;
  const ready = pull >= TRIGGER;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center" style={{ transform: `translateY(${pull - 44}px)` }} aria-hidden>
      <span className={`grid size-10 place-items-center glass-chip rounded-full ${ready ? "text-accent" : "text-muted"}`}>
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          className={loading ? "animate-spin" : ""}
          style={loading ? undefined : { transform: `rotate(${pull * 3}deg)` }}
        >
          <path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" />
        </svg>
      </span>
    </div>
  );
}
