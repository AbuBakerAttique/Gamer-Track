// The site's own address, for links on cards and in link previews.
// Set NEXT_PUBLIC_SITE_URL in production; on Vercel the production domain is used otherwise.
export function siteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) return configured.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "http://localhost:3000";
}

/** "gamenight.app/s/abc", for printing on a card. */
export const shortLink = (path: string) => `${new URL(siteUrl()).host}${path}`;
