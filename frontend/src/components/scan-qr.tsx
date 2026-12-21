"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ErrorNote, Icon, Sheet } from "./ui";

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorClass = new (options: { formats: string[] }) => Detector;

const detectorClass = () => (globalThis as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
const subscribe = () => () => {};

/**
 * "Scan a QR code", for phones whose camera app does not read QR codes. Uses the browser's
 * built-in barcode reader; where there is none, the button is left out.
 */
export function ScanQr() {
  const supported = useSyncExternalStore(subscribe, () => !!detectorClass(), () => false);
  const [open, setOpen] = useState(false);
  if (!supported) return null;
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}>
        <Icon name="scan" />
        Scan a QR code
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Scan a QR code">
        <Scanner onDone={() => setOpen(false)} />
      </Sheet>
    </>
  );
}

function Scanner({ onDone }: { onDone: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const router = useRouter();
  const [error, setError] = useState("");

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    const Detector = detectorClass()!;
    const detector = new Detector({ formats: ["qr_code"] });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stopped || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        while (!stopped) {
          const codes = await detector.detect(video.current).catch(() => []);
          for (const { rawValue } of codes) {
            const url = new URL(rawValue, location.origin);
            const match = url.pathname.match(/^\/join\/([a-z0-9]+)$/);
            if (match) {
              onDone();
              router.push(`/join/${match[1]}`);
              return;
            }
            setError("That QR code is not a GameNight invite.");
          }
          await new Promise((r) => setTimeout(r, 250));
        }
      } catch {
        setError("The camera could not be opened. Allow camera access, or open the invite link instead.");
      }
    })();
    return () => {
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onDone, router]);

  return (
    <div className="flex flex-col gap-3">
      <video ref={video} className="aspect-square w-full rounded-[20px] bg-black object-cover" muted playsInline />
      <p className="text-sm text-muted">Point the camera at the invite QR code.</p>
      {error && <ErrorNote message={error} />}
    </div>
  );
}
