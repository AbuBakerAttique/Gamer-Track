"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

// ---------- icons (stroke, 24px grid) ----------

const paths = {
  trophy:
    "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4ZM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4",
  arrow: "M5 12h14M13 6l6 6-6 6",
  back: "M19 12H5M11 18l-6-6 6-6",
  plus: "M12 5v14M5 12h14",
  qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z",
  scan: "M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10",
  share: "M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6",
  copy: "M9 9h10v10H9zM5 15V5h10",
  download: "M12 3v12M7 10l5 5 5-5M5 21h14",
  close: "M6 6l12 12M18 6 6 18",
  flame:
    "M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 2-7 2 1 3 3 3 5 1-2 1-5 0-8Z",
  users:
    "M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 20v-1a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5a7.5 7.5 0 0 1 15 0",
  settings:
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z",
  edit: "M4 20h4L19 9l-4-4L4 16v4ZM13 7l4 4",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  check: "M5 12l5 5 9-10",
  bell: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0",
  skip: "M5 5l9 7-9 7V5ZM18 5v14",
  swap: "M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7",
  shuffle: "M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5",
  live: "M12 12h.01M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8",
  signout: "M15 12H3M7 8l-4 4 4 4M13 4h6a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6",
  home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1v-9Z",
  globe:
    "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18",
  table: "M3 5h18v14H3zM3 10h18M3 15h18M9 5v14",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  medal: "M12 22a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM8 11 5 2h4l3 6 3-6h4l-3 9",
  tv: "M3 6h18v11H3zM8 21h8M12 17v4",
  // Two playing cards, fanned.
  cards:
    "M4 7.5 11 5l4 12-7 2.5L4 7.5ZM14 4.5h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-2",
  volume:
    "M4 9h4l5-4v14l-5-4H4V9ZM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12",
  mute: "M4 9h4l5-4v14l-5-4H4V9ZM17 9l5 6M22 9l-5 6",
  expand: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  // A four-point star, drawn filled: champions and first place.
  star: "M12 2.5c.7 5.2 2.9 7.6 9.5 9.5-6.6 1.9-8.8 4.3-9.5 9.5-.7-5.2-2.9-7.6-9.5-9.5 6.6-1.9 8.8-4.3 9.5-9.5Z",
  google: "",
} as const;

export type IconName = keyof typeof paths;

export function Icon({
  name,
  size = 20,
  className = "",
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  if (name === "google") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        aria-hidden
        className={className}
      >
        <path
          fill="#4285F4"
          d="M22.6 12.2c0-.8-.1-1.4-.2-2H12v3.9h6c-.1 1-.8 2.5-2.3 3.5v2.8h3.7c2.1-2 3.2-4.9 3.2-8.2Z"
        />
        <path
          fill="#34A853"
          d="M12 23c3 0 5.6-1 7.4-2.7l-3.7-2.8c-1 .7-2.3 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2v2.9A11 11 0 0 0 12 23Z"
        />
        <path
          fill="#FBBC05"
          d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7H2a11 11 0 0 0 0 10l3.8-2.9Z"
        />
        <path
          fill="#EA4335"
          d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2 7l3.8 2.9C6.7 7.3 9.1 5.4 12 5.4Z"
        />
      </svg>
    );
  }
  if (name === "star") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden
        className={className}
      >
        <path d={paths.star} />
      </svg>
    );
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      <path d={paths[name]} />
    </svg>
  );
}

// ---------- layout ----------

/**
 * A page. Phone width everywhere; "wide" pages grow on tablets and computers, and "full"
 * pages (a group, with its own sidebar) use the width of a computer screen.
 */
export function Screen({
  children,
  className = "",
  wide = false,
  full = false,
}: {
  children: React.ReactNode;
  className?: string;
  wide?: boolean;
  full?: boolean;
}) {
  // Narrow pages (a form, a sign-in step) sit in a panel on computers instead of a phone-wide strip.
  const width = full
    ? "max-w-md md:max-w-3xl lg:max-w-7xl md:px-8 lg:px-10"
    : wide
      ? "max-w-md md:max-w-3xl lg:max-w-5xl md:px-8"
      : "screen-panel max-w-md lg:my-12 lg:max-w-xl lg:flex-none lg:p-10";
  return (
    <main
      className={`mx-auto flex w-full flex-1 flex-col gap-5 px-4 pt-4 pb-28 ${width} ${className}`}
    >
      {children}
    </main>
  );
}

export function TopBar({
  back,
  title,
  right,
}: {
  back?: string;
  title?: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <header className="flex min-h-11 items-center gap-2">
      {back && (
        <Link href={back} className="btn-quiet -ml-3 px-3" aria-label="Back">
          <Icon name="back" />
        </Link>
      )}
      <div className="min-w-0 flex-1 truncate text-lg font-bold">{title}</div>
      {right}
    </header>
  );
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div
      role="status"
      className="flex flex-1 items-center justify-center py-16 text-muted"
    >
      <span
        className="size-6 animate-spin rounded-full border-2 border-foreground/20 border-t-accent"
        aria-hidden
      />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function ErrorNote({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-2xl border border-danger/50 bg-danger/10 p-3 text-sm"
    >
      <span className="flex-1">{message}</span>
      {onRetry && (
        <button
          className="min-h-11 -my-3 font-bold text-danger underline"
          onClick={onRetry}
        >
          Try again
        </button>
      )}
    </div>
  );
}

export function Empty({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="card flex flex-col items-center gap-2 py-8 text-center">
      <p className="font-semibold">{title}</p>
      {children && <div className="text-sm text-muted">{children}</div>}
    </div>
  );
}

// ---------- controls ----------

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: React.ReactNode; disabled?: boolean }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={o.value === value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className="disabled:opacity-30"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A bottom sheet on a phone, a centred box on wider screens. Uses the native <dialog>, so Escape and focus work. */
export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="glass-sheet m-0 mt-auto mx-auto w-full max-w-md rounded-t-[28px] border-b-0 md:my-auto md:w-[calc(100%-2rem)] md:rounded-[28px] md:border-b p-0 text-foreground open:animate-slide-in"
      aria-label={title}
    >
      <div className="flex max-h-[88dvh] flex-col gap-4 overflow-y-auto p-5 pb-[max(2rem,env(safe-area-inset-bottom))] md:pb-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <button
            className="btn-quiet -mr-3"
            onClick={onClose}
            aria-label="Close"
          >
            <Icon name="close" />
          </button>
        </div>
        {open && children}
      </div>
    </dialog>
  );
}

/** A confirm step that is not the browser's confirm(). */
export function Confirm({
  open,
  title,
  body,
  action,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body: React.ReactNode;
  action: string;
  onConfirm: () => Promise<unknown> | void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="text-muted">{body}</div>
      {error && <ErrorNote message={error} />}
      <div className="flex gap-3">
        <button className="btn flex-1" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn-danger flex-1"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              await onConfirm();
              onClose();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {action}
        </button>
      </div>
    </Sheet>
  );
}

// ---------- entry choreography ----------

/**
 * True for the first moments after a screen appears, then false: a screen's entry choreography
 * runs on its first paint only, not again when data refreshes or a card is replaced.
 */
export function useIntro(ms = 3800) {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setOn(false), ms);
    return () => clearTimeout(t);
  }, [ms]);
  return on;
}

/**
 * One step of an entry choreography: a motion class from globals.css (enter-rise, enter-slide-r,
 * enter-line, ...), its delay and its duration in seconds. Nothing once `on` is false.
 */
export function enter(
  on: boolean,
  motion: string,
  delay: number,
  duration?: number,
): { className: string; style?: React.CSSProperties } {
  if (!on) return { className: "" };
  return {
    className: `enter ${motion}`,
    style: {
      "--d": `${delay}s`,
      ...(duration ? { "--t": `${duration}s` } : {}),
    } as React.CSSProperties,
  };
}

/** Runs an async action with a busy flag and an error message. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // A disabled button stops a second click, but not a second submit (Enter, the keyboard's Go):
  // this stops anything run while the first is still going (Safwan's #53).
  const running = useRef(false);
  async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
    if (running.current) return undefined;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      return await fn();
    } catch (e) {
      setError((e as Error).message);
      return undefined;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { busy, error, setError, run };
}

/** A number that counts to its new value. Stops under reduced motion (via CSS check). */
export function CountUp({
  value,
  className = "",
}: {
  value: number;
  className?: string;
}) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    from.current = value;
    if (
      start === value ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      // Snap straight to the value.
      setShown(value);
      return;
    }
    const began = performance.now();
    let frame = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - began) / 600);
      setShown(Math.round(start + (value - start) * (1 - (1 - k) ** 3)));
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span className={`tabular-nums ${className}`}>{shown}</span>;
}

/**
 * A place in a table: 1, 2 and 3 in gold, silver and bronze medals, anything else as a plain number,
 * and "–" with no place yet.
 */
export function Medal({ rank }: { rank: number | null }) {
  if (rank === null) return <span className="text-muted">–</span>;
  if (rank > 3) return <span className="text-muted">{rank}</span>;
  return (
    <span className={`medal medal-${rank}`} aria-label={`${rank === 1 ? "1st" : rank === 2 ? "2nd" : "3rd"} place`}>
      {rank}
    </span>
  );
}

/** The leader's crown, before their name. */
export function Crown() {
  return (
    <span role="img" aria-label="Leader" title="Leader" className="text-[1.05em] leading-none">
      👑
    </span>
  );
}

/** Row classes for the top three: a medal-coloured edge and wash. */
export const podiumClass = (rank: number | null) => (rank !== null && rank <= 3 ? `podium podium-${rank}` : "");

export const signed = (n: number) =>
  n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0";
