"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { ScanQr } from "./scan-qr";
import { ErrorNote, Icon, Sheet } from "./ui";

// Side by side on a phone: less padding than a normal button, and never a label on two lines.
const HALF = "btn whitespace-nowrap px-2 text-sm";

/** Friends page: show your own QR code for a friend to scan, or scan theirs. */
export function FriendQr({ username }: { username: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap gap-2 *:flex-1">
      <button className={HALF} onClick={() => setOpen(true)}>
        <Icon name="qr" size={18} />
        My QR code
      </button>
      <ScanQr className={HALF} label="Scan a friend" hint="Point the camera at your friend's GameNight QR code." pasteLabel="Paste your friend's link" />
      <Sheet open={open} onClose={() => setOpen(false)} title="My QR code">
        {open && <MyCode username={username} />}
      </Sheet>
    </div>
  );
}

function MyCode({ username }: { username: string }) {
  const [link] = useState(() => `${location.origin}/friends?add=${username}`);
  const [qr, setQr] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    QRCode.toDataURL(link, { width: 640, margin: 2, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } }).then(setQr, () =>
      setError("The QR code could not be made. Share the link instead."),
    );
  }, [link]);

  const share = async () => {
    if (navigator.share) {
      await navigator.share({ title: "Add me on GameNight", text: `Add me as a friend on GameNight: @${username}`, url: link }).catch(() => {});
      return;
    }
    await navigator.clipboard.writeText(link).catch(() => {});
    setCopied(true);
  };

  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <div className="rounded-[20px] bg-[#fff] p-2 shadow-sm">
        {/* eslint-disable-next-line @next/next/no-img-element -- a data URL made in the browser */}
        {qr ? <img src={qr} alt={`QR code to add @${username}`} width={240} height={240} className="size-60" /> : <div className="size-60" />}
      </div>
      <p className="text-lg font-bold">@{username}</p>
      <p className="text-sm text-muted">Your friend scans this with their phone camera, or with Scan a friend on their Friends page, and sends you a request.</p>
      {error && <ErrorNote message={error} />}
      <button className="btn w-full" onClick={share}>
        <Icon name="share" size={18} />
        {copied ? "Link copied" : "Share my link"}
      </button>
    </div>
  );
}
