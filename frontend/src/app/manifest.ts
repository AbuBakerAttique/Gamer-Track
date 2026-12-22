import type { MetadataRoute } from "next";
import { APP_NAME } from "@/lib/brand";

/** Lets people add GameNight to their phone's home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: APP_NAME,
    description: "Run your game night from one phone: whose turn it is, the scores and the table.",
    start_url: "/",
    display: "standalone",
    background_color: "#0b0d1a",
    theme_color: "#0b0d1a",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
