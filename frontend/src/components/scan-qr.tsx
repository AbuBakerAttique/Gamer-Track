"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { loadJsQrReader, pastedPath, scannedPath } from "@/lib/qr";
import { ErrorNote, Icon, Sheet } from "./ui";

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorClass = (new (options: { formats: string[] }) => Detector) & { getSupportedFormats?: () => Promise<string[]> };

/** Reads the QR codes in the current video frame. */
type Reader = (video: HTMLVideoElement) => Promise<string[]>;

/**
 * The browser's built-in barcode reader where it has one that reads QR codes (Chrome on
 * Android, Edge), and otherwise jsQR on frames drawn to a canvas (Safari on iPhone, Firefox).
 */
async function makeReader(): Promise<Reader> {
  const Native = (globalThis as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (Native) {
    const formats = (await Native.getSupportedFormats?.().catch(() => [])) ?? ["qr_code"];
    if (formats.includes("qr_code")) {
      const detector = new Native({ formats: ["qr_code"] });
      return async (video) => (await detector.detect(video)).map((c) => c.rawValue);
    }
  }
  const read = await loadJsQrReader();
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  return async (video) => {
    if (!context || !video.videoWidth) return [];
    // A smaller frame reads much faster and a QR code on a phone screen still fits.
    const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);
    canvas.width = width;
    canvas.height = height;
    context.drawImage(video, 0, 0, width, height);
    const value = read(context.getImageData(0, 0, width, height));
    return value ? [value] : [];
  };
}

/**
 * "Scan a QR code", for phones whose camera app does not read QR codes. Works in every browser
 * that can open the camera, and offers "Paste invite link" for when it can't.
 */
export function ScanQr({
  label = "Scan a QR code",
  hint = "Point the camera at the invite QR code.",
  pasteLabel = "Paste invite link",
  className = "btn",
  startOpen = false,
}: {
  label?: string;
  hint?: string;
  pasteLabel?: string;
  className?: string;
  /** Opened straight away, e.g. from the app icon's "Scan a QR code" shortcut. */
  startOpen?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}>
        <Icon name="scan" />
        {label}
      </button>
      <Sheet open={open} onClose={close} title={label}>
        <Scanner onDone={close} hint={hint} pasteLabel={pasteLabel} />
      </Sheet>
    </>
  );
}

function Scanner({ onDone, hint, pasteLabel }: { onDone: () => void; hint: string; pasteLabel: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const router = useRouter();
  const [camera, setCamera] = useState<"starting" | "on" | "off">("starting");
  const [error, setError] = useState("");
  const [pasted, setPasted] = useState("");

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCamera("off");
        return;
      }
      const stop = () => stream?.getTracks().forEach((t) => t.stop());
      try {
        // Load the reader while the browser asks for camera access.
        const loading = makeReader();
        loading.catch(() => {});
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        const reader = await loading;
        if (stopped || !video.current) return stop();
        video.current.srcObject = stream;
        await video.current.play();
        setCamera("on");
        while (!stopped) {
          const codes = await reader(video.current).catch(() => []);
          for (const raw of codes) {
            const path = scannedPath(raw, location.origin);
            if (path) {
              onDone();
              router.push(path);
              return;
            }
            setError("That QR code is not a GameNight code.");
          }
          await new Promise((r) => setTimeout(r, 250));
        }
      } catch {
        stop();
        if (!stopped) setCamera("off");
      }
    })();
    return () => {
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onDone, router]);

  const openPasted = (e: React.FormEvent) => {
    e.preventDefault();
    const path = pastedPath(pasted, location.origin);
    if (!path) {
      setError("That is not a GameNight link. Copy the whole link and try again.");
      return;
    }
    onDone();
    router.push(path);
  };

  return (
    <div className="flex flex-col gap-3">
      {camera === "off" ? (
        <p className="rounded-[20px] bg-foreground/[0.05] p-4 text-sm text-muted">
          The camera could not be opened here. Allow camera access and try again, or paste the link below.
        </p>
      ) : (
        <>
          <video ref={video} className="aspect-square w-full rounded-[20px] bg-black object-cover" muted playsInline />
          <p className="text-sm text-muted">{hint}</p>
        </>
      )}
      {error && <ErrorNote message={error} />}
      <form onSubmit={openPasted} className="flex flex-col gap-2">
        <label className="label" htmlFor="pasted-link">
          {pasteLabel}
        </label>
        <div className="flex gap-2">
          <input
            id="pasted-link"
            className="field"
            value={pasted}
            onChange={(e) => {
              setPasted(e.target.value);
              setError("");
            }}
            placeholder="https://…/join/…"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="go"
          />
          <button className="btn shrink-0" disabled={!pasted.trim()}>
            Open
          </button>
        </div>
      </form>
    </div>
  );
}
