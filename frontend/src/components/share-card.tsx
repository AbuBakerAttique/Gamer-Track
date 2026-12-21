"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { ShareInput } from "@/lib/game/cards";
import { db } from "@/lib/supabase";
import { ErrorNote, Icon, Sheet, useAction } from "./ui";

const noSubscribe = () => () => {};
const canShare = () => typeof navigator !== "undefined" && typeof navigator.share === "function";

/**
 * Saves a card (result, recap or season) and shows it, ready to paste into the group chat.
 * Phones that can share files get the picture itself; others get the link, whose preview
 * in WhatsApp is the same picture.
 */
export function ShareCardButton({
  groupId,
  make,
  create,
  portrait = false,
  label = "Share",
  title,
  className = "btn",
  iconSize = 18,
}: {
  groupId?: string;
  /** Works out a group card when tapped, so it reflects the latest results. */
  make?: () => ShareInput | null;
  /** Saves any other card (the global player and rank cards) and returns its code. */
  create?: () => Promise<string>;
  /** Story-sized (1080x1920) instead of a 1200x630 link card. */
  portrait?: boolean;
  label?: React.ReactNode;
  /** Sheet title and the text sent with the share. */
  title: string;
  className?: string;
  iconSize?: number;
}) {
  const [shared, setShared] = useState<{ code: string; version: number } | null>(null);
  const [open, setOpen] = useState(false);
  const { busy, error, run } = useAction();

  return (
    <>
      <button
        type="button"
        className={className}
        disabled={busy}
        onClick={() =>
          run(async () => {
            let code: string;
            if (create) code = await create();
            else {
              const input = make?.();
              if (!input || !groupId) throw new Error("There is nothing to share yet");
              code = await db().share(groupId, input);
            }
            setShared({ code, version: Date.now() });
            setOpen(true);
          })
        }
      >
        <Icon name="share" size={iconSize} />
        {busy ? "Making card…" : label}
      </button>
      {error && <ErrorNote message={error} />}
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        {shared && <ShareActions code={shared.code} version={shared.version} title={title} portrait={portrait} />}
      </Sheet>
    </>
  );
}

function ShareActions({ code, version, title, portrait }: { code: string; version: number; title: string; portrait: boolean }) {
  const share = useSyncExternalStore(noSubscribe, canShare, () => false);
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [loaded, setLoaded] = useState(false);
  const image = `/s/${code}/image?v=${version}`;
  const link = `${location.origin}/s/${code}`;

  // Fetch the picture before the tap, so sharing it keeps the tap's permission on iPhones.
  useEffect(() => {
    let live = true;
    fetch(image)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((blob) => live && setFile(new File([blob], `gamenight-${code}.png`, { type: "image/png" })))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [image, code]);

  const withFile = !!file && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });

  return (
    <div className="flex flex-col gap-3">
      <div className={`relative w-full overflow-hidden rounded-[20px] bg-raised ${portrait ? "mx-auto aspect-[1080/1920] max-w-[60%]" : "aspect-[1200/630]"}`}>
        {/* A generated PNG from our own route; next/image would only re-encode it. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={image} alt={title} width={portrait ? 1080 : 1200} height={portrait ? 1920 : 630} className="h-auto w-full" onLoad={() => setLoaded(true)} />
        {!loaded && <span className="absolute inset-0 grid place-items-center text-sm text-muted">Drawing the card…</span>}
      </div>
      {share && (
        <button
          className="btn-primary"
          onClick={() =>
            navigator
              .share(withFile ? { files: [file!], title, text: link } : { title, url: link })
              .catch((e: Error) => e.name !== "AbortError" && setNote("Sharing did not work. Copy the link instead."))
          }
        >
          <Icon name="share" size={18} />
          {withFile ? "Share picture" : "Share link"}
        </button>
      )}
      <div className="grid grid-cols-2 gap-3">
        <button
          className={share ? "btn" : "btn-primary"}
          onClick={() =>
            navigator.clipboard
              .writeText(link)
              .then(() => setNote("Link copied. Paste it in the group chat."))
              .catch(() => setNote("Copy did not work. Press and hold the link to copy it."))
          }
        >
          <Icon name="copy" size={18} />
          Copy link
        </button>
        <a className="btn" href={image} download={`gamenight-${code}.png`}>
          <Icon name="download" size={18} />
          Save image
        </a>
      </div>
      <p className="break-all text-center text-xs text-muted">{link}</p>
      {note && (
        <p role="status" className="text-center text-sm">
          {note}
        </p>
      )}
      <p className="text-xs text-muted">Anyone with the link sees this card only. Opening the group still needs an account in it.</p>
    </div>
  );
}
