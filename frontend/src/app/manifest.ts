import type { MetadataRoute } from "next";
import { APP_NAME } from "@/lib/brand";

/** Lets people add GameNight to their phone's home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: APP_NAME,
    description: "Run your game night from one phone: whose turn it is, the scores and the table.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#fbf6ee",
    theme_color: "#fbf6ee",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
    // Long-press the app icon (Android) for these.
    shortcuts: [
      { name: "Enter a result", short_name: "Enter result", url: "/?shortcut=result", icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }] },
      { name: "Scan a QR code", short_name: "Scan QR", url: "/?shortcut=scan", icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }] },
    ],
    // The richer install sheet on Android and desktop Chrome. Made from a demo group with made-up names.
    screenshots: [
      { src: "/screenshots/tonight-phone.png", sizes: "780x1688", type: "image/png", form_factor: "narrow", label: "Tonight: who plays next and why" },
      { src: "/screenshots/table-phone.png", sizes: "780x1688", type: "image/png", form_factor: "narrow", label: "The group table, with ratings and form" },
      { src: "/screenshots/table-wide.png", sizes: "1280x800", type: "image/png", form_factor: "wide", label: "Your group on a computer" },
    ],
  };
}
