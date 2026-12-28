/**
 * Opening hours as OpenStreetMap writes them ("Mo-Fr 07:00-17:00; Sa,Su 08:00-15:00", "24/7", "Mo off"), read for one
 * moment. Only the common forms are read; anything else (seasons, weeks, "sunrise") is unknown rather than guessed.
 */
export interface Open { state: 'open' | 'closed' | 'unknown'; /** the spell it is open for then, in minutes after that day's midnight (past 1440 runs into the next day) */ from?: number; to?: number }
const DAYS = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'];

/** Spells open on each weekday (0 Monday), or null when the text is not understood. A later rule replaces an earlier one for its days. */
export function parseHours(text: string): [number, number][][] | null {
  const week: [number, number][][] = DAYS.map(() => []); let any = false;
  for (const rule of text.toLowerCase().split(';').map((r) => r.trim()).filter(Boolean)) {
    if (/^(ph|sh)\b/.test(rule) && !/\d.*\b(mo|tu|we|th|fr|sa|su)\b/.test(rule)) continue; // holidays: not known here
    if (rule === '24/7') { for (const d of week) d.splice(0, d.length, [0, 1440]); any = true; continue; }
    const m = /^((?:(?:mo|tu|we|th|fr|sa|su|ph|sh)(?:\s*-\s*(?:mo|tu|we|th|fr|sa|su))?\s*,?\s*)*)(.*)$/.exec(rule)!, days = new Set<number>(), rest = m[2].trim();
    for (const part of m[1].split(',').map((p) => p.trim()).filter(Boolean)) { const [a, b] = part.split('-').map((p) => DAYS.indexOf(p.trim())); if (a < 0) continue; if (b === undefined) days.add(a); else for (let d = a; ; d = (d + 1) % 7) { days.add(d); if (d === b) break; } }
    if (!m[1].trim()) DAYS.forEach((_, i) => days.add(i));
    const spells: [number, number][] = [];
    if (rest !== 'off' && rest !== 'closed') for (const s of rest.split(',').map((p) => p.trim())) {
      const t = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/.exec(s); if (!t) return null; const from = +t[1] * 60 + +t[2]; let to = +t[3] * 60 + +t[4]; if (to <= from) to += 1440; spells.push([from, to]);
    }
    for (const d of days) week[d] = spells; any = true;
  }
  return any ? week : null;
}

/** Is it open `minute` minutes after midnight on a weekday (0 Monday)? */
export function openAt(text: string | undefined, day: number, minute: number): Open {
  const week = text ? parseHours(text) : null; if (!week) return { state: 'unknown' }; const d = (day + Math.floor(minute / 1440)) % 7, m = minute % 1440;
  for (const [from, to] of week[d]) if (m >= from && m < to) return { state: 'open', from, to };
  for (const [from, to] of week[(d + 6) % 7]) if (m + 1440 < to) return { state: 'open', from, to };
  return { state: 'closed' };
}
