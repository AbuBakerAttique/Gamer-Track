/** Reading GameNight QR codes and invite links, shared by the camera scanner and "Paste invite link". */

/** Where a scanned or pasted GameNight link goes: a group invite, or a friend's "add me" code. */
export function scannedPath(raw: string, origin: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim(), origin);
  } catch {
    return null;
  }
  const join = url.pathname.match(/^\/join\/([a-z0-9]+)\/?$/);
  if (join) return `/join/${join[1]}`;
  const add = url.pathname === "/friends" ? url.searchParams.get("add") : null;
  if (add && /^[a-z0-9_]{3,20}$/.test(add)) return `/friends?add=${add}`;
  return null;
}

/**
 * The GameNight path in pasted text. Share sheets often paste a sentence with the link at the
 * end ("Join Hostel 4B on GameNight: https://…/join/abc"), so each word is tried in turn.
 */
export function pastedPath(text: string, origin: string): string | null {
  for (const word of text.split(/\s+/)) {
    const path = word && scannedPath(word.replace(/[.,;:!?)\]>'"]+$/, ""), origin);
    if (path) return path;
  }
  return null;
}

/** One camera frame as RGBA pixels, as a canvas's getImageData gives it. */
export type Frame = { data: Uint8ClampedArray; width: number; height: number };

/**
 * A QR reader in plain JavaScript, for browsers without BarcodeDetector (Safari on iPhone,
 * Firefox). It is loaded only when the scanner opens, so other pages don't download it.
 */
export async function loadJsQrReader(): Promise<(frame: Frame) => string | null> {
  const { default: jsQR } = await import("jsqr");
  // jsQR keeps the options of its last call as its defaults, so pass them every time.
  return ({ data, width, height }) => jsQR(data, width, height, { inversionAttempts: "attemptBoth" })?.data ?? null;
}
