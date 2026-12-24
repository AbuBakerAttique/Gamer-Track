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
    background_color: "#0c0b16",
    theme_color: "#0c0b16",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
