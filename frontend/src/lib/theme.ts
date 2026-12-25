// Themes: how the app looks, picked by each person on the Account page and kept on this device.
// A theme is a set of CSS variables under html[data-theme="…"] in globals.css; the default theme has
// no attribute rules of its own. Nothing is stored in the database.

export const THEMES = [
  {
    id: "mono",
    name: "Black and white",
    hint: "Flat black, white buttons, one yellow for what matters now",
    /** The browser's toolbar colour on phones. */
    themeColor: "#000000",
    /** Little preview on the Account page: page, panel, accent, highlight. */
    swatch: ["#000000", "#121212", "#ffffff", "#ffd60a"],
  },
  {
    id: "galaxy",
    name: "Galaxy",
    hint: "Frosted glass in deep space, with stars and a cyan glow",
    themeColor: "#05060f",
    swatch: ["#05060f", "#1b1f3a", "#5ee7ff", "#a78bfa"],
  },
  {
    id: "sunset",
    name: "Warm Sunset",
    hint: "Light and warm: cream page, white cards, burnt orange",
    themeColor: "#fbf6ee",
    swatch: ["#fbf6ee", "#ffffff", "#c2410c", "#a16207"],
  },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export const DEFAULT_THEME: ThemeId = "mono";
export const THEME_KEY = "gamenight-theme";
/** Sent on window when the theme changes, so anything that reads it can update. */
export const THEME_CHANGED = "gamenight:theme";

const isTheme = (value: unknown): value is ThemeId => THEMES.some((t) => t.id === value);

export function currentTheme(): ThemeId {
  if (typeof document === "undefined") return DEFAULT_THEME;
  const set = document.documentElement.dataset.theme;
  return isTheme(set) ? set : DEFAULT_THEME;
}

/** Applies a theme now and remembers it on this device. */
export function setTheme(id: ThemeId) {
  const theme = THEMES.find((t) => t.id === id) ?? THEMES[0];
  document.documentElement.dataset.theme = theme.id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme.themeColor);
  try {
    localStorage.setItem(THEME_KEY, theme.id);
  } catch {
    // Private mode or storage full: the theme still applies until the page is closed.
  }
  window.dispatchEvent(new Event(THEME_CHANGED));
}

/**
 * Runs in <head> before the page paints, so a saved theme shows from the first frame (no flash of
 * the default). Kept tiny and self-contained: it cannot import anything.
 */
export const THEME_BOOT = `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_KEY)});var c=${JSON.stringify(
  Object.fromEntries(THEMES.map((t) => [t.id, t.themeColor])),
)};if(!c[t])t=${JSON.stringify(DEFAULT_THEME)};document.documentElement.dataset.theme=t;var f=function(){var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",c[t]);};f();document.addEventListener("DOMContentLoaded",f);}catch(e){}})();`;
