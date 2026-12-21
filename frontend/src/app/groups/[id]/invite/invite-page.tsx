"use client";

import QRCode from "qrcode";
import { useEffect, useState, useSyncExternalStore } from "react";
import { SignedIn } from "@/components/signed-in";
import { Confirm, ErrorNote, Icon, Screen, TopBar } from "@/components/ui";
import { db } from "@/lib/supabase";
import { useGroupContext } from "../context";
import { GroupLoader } from "../group-screen";

export default function InviteScreen() {
  return (
    <SignedIn>
      {(userId) => (
        <GroupLoader userId={userId}>
          <Invite />
        </GroupLoader>
      )}
    </SignedIn>
  );
}

const noSubscribe = () => () => {};
const canShare = () => typeof navigator !== "undefined" && typeof navigator.share === "function";

function Invite() {
  const { view, data, admin, reload } = useGroupContext();
  const base = useSyncExternalStore(noSubscribe, () => location.origin, () => "");
  const share = useSyncExternalStore(noSubscribe, canShare, () => false);
  const link = view.inviteCode && base ? `${base}/join/${view.inviteCode}` : "";
  const [qr, setQr] = useState("");
  const [full, setFull] = useState(false);
  const [copied, setCopied] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState("");
  const [approval, setApproval] = useState(view.joinApproval);

  useEffect(() => {
    if (!link) return;
    QRCode.toDataURL(link, { width: 720, margin: 2, errorCorrectionLevel: "M", color: { dark: "#121212", light: "#ffffff" } }).then(setQr, () =>
      setError("The QR code could not be made. The link still works."),
    );
  }, [link]);

  const back = `/groups/${view.id}?tab=settings`;
  if (!admin) {
    return (
      <Screen>
        <TopBar back={`/groups/${view.id}`} title="Invite players" />
        <ErrorNote message="Only an admin can share the invite link." />
      </Screen>
    );
  }

  return (
    <Screen>
      <TopBar back={back} title="Invite players" />
      <section className="card flex flex-col items-center gap-4 p-5 text-center">
        <span className="label">QR code</span>
        <button className="rounded-[20px] bg-white p-2" onClick={() => setFull(true)} aria-label="Show the QR code full screen">
          {/* A data URL made in the browser: nothing for next/image to optimise. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {qr ? <img src={qr} alt={`QR code for ${link}`} width={220} height={220} /> : <span className="block size-[220px]" />}
        </button>
        <p className="text-sm text-muted">Friends point their phone camera at this to join.</p>
        <p className="w-full truncate rounded-full bg-raised px-4 py-2 font-mono text-sm">{link.replace(/^https?:\/\//, "")}</p>
      </section>

      <div className="grid grid-cols-2 gap-3">
        <button
          className="btn"
          onClick={async () => {
            await navigator.clipboard.writeText(link).catch(() => setError("Copy did not work. Press and hold the link to copy it."));
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
        >
          <Icon name={copied ? "check" : "copy"} size={18} />
          {copied ? "Copied" : "Copy link"}
        </button>
        {share ? (
          <button className="btn" onClick={() => navigator.share({ title: `Join ${view.name} on GameNight`, url: link }).catch(() => {})}>
            <Icon name="share" size={18} />
            Share
          </button>
        ) : (
          <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(`Join ${view.name} on GameNight: ${link}`)}`} target="_blank" rel="noreferrer">
            <Icon name="share" size={18} />
            WhatsApp
          </a>
        )}
        <button className="btn-primary col-span-2" onClick={() => setFull(true)}>
          <Icon name="qr" size={18} />
          Full-screen QR
        </button>
        {qr && (
          <a className="btn col-span-2" href={qr} download={`${view.name.replace(/[^\w-]+/g, "-")}-invite.png`}>
            <Icon name="download" size={18} />
            Save QR image
          </a>
        )}
      </div>

      <label className="card flex min-h-11 items-center gap-3">
        <span className="flex-1 font-semibold">Approve each join myself</span>
        <input
          type="checkbox"
          role="switch"
          className="size-5 accent-[#b6f23a]"
          checked={approval}
          onChange={async (e) => {
            const on = e.target.checked;
            setApproval(on);
            try {
              await db().updateGroup({ ...data.group, joinApproval: on });
              await reload();
            } catch (err) {
              setApproval(!on);
              setError((err as Error).message);
            }
          }}
        />
      </label>

      <button className="btn-danger" onClick={() => setResetting(true)}>
        Reset link
      </button>
      <p className="-mt-3 text-center text-xs text-muted">The old link and QR code stop working.</p>
      {error && <ErrorNote message={error} />}

      <a className="btn-quiet self-center" href={link} target="_blank" rel="noreferrer">
        See what a friend sees
      </a>

      <Confirm
        open={resetting}
        title="Reset the invite link?"
        body="Anyone with the old link or QR code will see that it no longer works. Share the new one instead."
        action="Reset link"
        onClose={() => setResetting(false)}
        onConfirm={async () => {
          await db().resetInvite(view.id);
          await reload();
        }}
      />

      {full && (
        <button
          className="animate-fade-in fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-white p-6 text-[#121212]"
          onClick={() => setFull(false)}
          aria-label="Close the full-screen QR code"
        >
          <span className="display text-4xl">{view.name}</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {qr && <img src={qr} alt={`QR code for ${link}`} className="aspect-square w-full max-w-[min(90vw,80vh)]" />}
          <span className="text-lg font-semibold">Scan to join · tap to close</span>
        </button>
      )}
    </Screen>
  );
}
