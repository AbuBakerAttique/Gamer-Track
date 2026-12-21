"use client";

import { useRef, useState } from "react";
import { parseFullTime, type ScanResult } from "@/lib/game/scan";
import { ErrorNote, Icon } from "./ui";

/**
 * Photo entry (PLAN.md step 13): photograph the full-time screen and the score and clubs are
 * filled in. Text is read on the phone with Tesseract.js (the photo is not uploaded); its
 * engine and English data are downloaded on first use. The player checks before saving.
 */
export function ScanResultButton({ onResult }: { onResult: (r: ScanResult) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");

  async function read(file: File) {
    setError("");
    setProgress(0);
    try {
      const image = await prepare(file);
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("eng", 1, {
        logger: (m) => m.status === "recognizing text" && setProgress(m.progress),
      });
      try {
        const { data } = await worker.recognize(image);
        const result = parseFullTime(data.text);
        if (!result) throw new Error("No score found in the photo. Try again closer to the screen, or type it in.");
        onResult(result);
      } finally {
        await worker.terminate();
      }
    } catch (e) {
      setError(e instanceof Error && e.message.startsWith("No score") ? e.message : "The photo could not be read. Type the score in instead.");
    } finally {
      setProgress(null);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} />
      <button type="button" className="btn" disabled={progress !== null} onClick={() => input.current?.click()}>
        <Icon name="scan" size={18} />
        {progress === null ? "Scan result from a photo" : `Reading the photo… ${Math.round(progress * 100)}%`}
      </button>
      {error && <ErrorNote message={error} />}
    </div>
  );
}

/** Shrinks the photo and makes it grey, with light text on dark turned dark on light, which Tesseract reads best. */
async function prepare(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let sum = 0;
  for (let i = 0; i < img.data.length; i += 4) {
    const y = 0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2];
    img.data[i] = img.data[i + 1] = img.data[i + 2] = y;
    sum += y;
  }
  if (sum / (img.data.length / 4) < 110) {
    for (let i = 0; i < img.data.length; i += 4) img.data[i] = img.data[i + 1] = img.data[i + 2] = 255 - img.data[i];
  }
  ctx.putImageData(img, 0, 0);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("canvas"))), "image/png"));
}
