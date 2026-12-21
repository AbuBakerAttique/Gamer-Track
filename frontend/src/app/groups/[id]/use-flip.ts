"use client";

import { useCallback, useLayoutEffect, useRef } from "react";

/**
 * Slides list rows to their new place when the order changes (FLIP). Rows need a
 * `data-flip` key. Does nothing under reduced motion.
 */
export function useFlip(order: string) {
  const list = useRef<HTMLElement | null>(null);
  const before = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const rows = [...el.querySelectorAll<HTMLElement>("[data-flip]")];
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const row of rows) {
      const key = row.dataset.flip!;
      const top = row.getBoundingClientRect().top;
      const old = before.current.get(key);
      if (!reduced && old !== undefined && old !== top) {
        row.animate([{ transform: `translateY(${old - top}px)` }, { transform: "none" }], { duration: 300, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
      }
    }
    before.current = new Map(rows.map((r) => [r.dataset.flip!, r.getBoundingClientRect().top]));
  }, [order]);

  return useCallback((node: HTMLElement | null) => {
    list.current = node;
  }, []);
}
