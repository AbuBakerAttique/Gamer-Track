// Photo entry (PLAN.md step 13), read on the phone with a local text-recognition package.
// This turns the recognised text of a full-time screen into a score and clubs to check.
// Nothing is saved without the player checking it.

export type ScanResult = { goalsA: number; goalsB: number; clubA: string; clubB: string };

const SCORE = /(\d{1,2})\s*[-–—:]\s*(\d{1,2})(?!\d)/g;

/** Words that are on the full-time screen but are not club names. */
const NOISE = /\b(FT|FULL[\s-]*TIME|HALF[\s-]*TIME|HT|AET|PENS?|PENALTIES|MATCH|FACTS|SUMMARY|\d+['’]?)\b/gi;

const clean = (s: string) =>
  s
    .replace(NOISE, " ")
    .replace(/[^\p{L}\p{N}.&' ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);

/**
 * Finds the first line with a plausible score ("ARSENAL 3 - 1 CHELSEA"). The clubs are the
 * words before and after it on that line, or on the lines just above and below.
 */
export function parseFullTime(text: string): ScanResult | null {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    for (const m of lines[i].matchAll(SCORE)) {
      const goalsA = Number(m[1]);
      const goalsB = Number(m[2]);
      // A clock like 90:00 or 45:12, or a large number, is not a score.
      const clock = m[0].includes(":") && m[2].length === 2;
      if (clock || goalsA > 20 || goalsB > 20) continue;
      const before = clean(lines[i].slice(0, m.index));
      const after = clean(lines[i].slice((m.index ?? 0) + m[0].length));
      return {
        goalsA,
        goalsB,
        clubA: before || (i > 0 ? clean(lines[i - 1]) : ""),
        clubB: after || (i + 1 < lines.length ? clean(lines[i + 1]) : ""),
      };
    }
  }
  return null;
}
