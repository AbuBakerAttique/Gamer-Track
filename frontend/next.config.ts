import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Development only: lets a second "phone" use http://127.0.0.1:3000 next to localhost,
  // so two people can be signed in side by side when testing.
  allowedDevOrigins: ["127.0.0.1"],
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
