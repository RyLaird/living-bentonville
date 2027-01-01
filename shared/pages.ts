/**
 * A city's text pages (cities/<id>/pages.json): plain HTML that a search engine or a reader without WebGL can use, each with a
 * small trail map and table drawn from the baked trails. A city without the file has no pages, no sitemap and no robots.txt.
 * The server and the dev server both answer through `cityPages`.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { City } from './city.ts';

export interface PageTrail { n: string; also?: string[]; level?: 'easy' | 'intermediate' | 'difficult'; text?: string; /** a heading over this trail and those after it */ group?: string }
export interface Page {
  path: string; name: string; short: string; title: string; description: string; updated: string;
  /** a saved view in city.json `places`, where the map opens */
  view: string;
  lede: string; starts: { n: string; text: string; /** where it is, when the map has no trailhead of that name: metres east and north of the city's centre */ at?: [number, number] }[]; startsNote?: string; trails: PageTrail[];
  /** who gave the levels set here, when not the first of `sources` */ levelsFrom?: string;
  /** a line added under the table */ note?: string;
  sections: { h: string; p: string[] }[]; sources: [string, string][];
}
/** one trail of o/trails.json; a line is [x, north, x, north, ...] in metres from the city's centre */
export interface BakedTrail { n: string; km: number; layer: string; lines: number[][]; sys?: string; up?: number; down?: number; way?: number[][] }
export interface Baked { trails: BakedTrail[]; places: { n: string; layer: string; x: number; north: number }[]; colors: Record<string, string> }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** text with [words](address) links; only web addresses and paths on this site become links */
export const rich = (s: string) => esc(s).replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+|\/[^)\s]*)\)/g, '<a href="$2">$1</a>');
const LEVEL: Record<string, string> = { 'mtb-easiest': 'Easiest', 'mtb-easy': 'Easy', 'mtb-intermediate': 'Intermediate', 'mtb-difficult': 'Difficult', 'mtb-extreme': 'Extremely difficult', paved: 'Paved', 'mtb-unrated': 'Not rated', paths: 'Not rated' };

export interface Row { n: string; text?: string; layer: string; level: string; mi: number; up?: number; down?: number; downhill: boolean; group?: string }
/** The trails a page lists, each with its pieces added up. One the map no longer has is left out. */
export function rows(page: Page, trails: BakedTrail[]): Row[] {
  return page.trails.flatMap((t) => {
    const names = [t.n, ...(t.also ?? [])], ps = trails.filter((x) => names.includes(x.n) && x.sys === page.short); if (!ps.length) return [];
    const main = ps.reduce((a, b) => (b.km > a.km ? b : a)), sum = (k: 'up' | 'down') => (ps.every((p) => p[k] !== undefined) ? ps.reduce((a, p) => a + p[k]!, 0) * 3.28084 : undefined);
    const layer = t.level ? `mtb-${t.level}` : main.layer, up = sum('up'), down = sum('down');
    return [{ n: t.n, text: t.text, group: t.group, layer, level: LEVEL[layer] ?? 'Not rated', mi: ps.reduce((a, p) => a + p.km, 0) * 0.621371, up, down, downhill: ps.every((p) => p.way?.length) && (down ?? 0) > (up ?? 0) }];
  });
}

const W = 720;
function simplify(l: number[], tol: number): number[] {
  const n = l.length / 2, keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const st: [number, number][] = [[0, n - 1]];
  while (st.length) {
    const [a, b] = st.pop()!, x = l[a * 2], y = l[a * 2 + 1], dx = l[b * 2] - x, dy = l[b * 2 + 1] - y, len = Math.hypot(dx, dy); let best = tol, at = -1;
    for (let i = a + 1; i < b; i++) { const px = l[i * 2] - x, py = l[i * 2 + 1] - y, d = len ? Math.abs(dx * py - dy * px) / len : Math.hypot(px, py); if (d > best) { best = d; at = i; } }
    if (at > 0) { keep[at] = 1; st.push([a, at], [at, b]); }
  }
  return l.filter((_, i) => keep[i >> 1]);
}
/** The page's trails in the map's own colors, other trails around them faint, and the numbered trailheads. */
function map(page: Page, b: Baked, list: Row[], starts: { x: number; north: number }[]): string {
  const names = new Map(page.trails.flatMap((t) => [t.n, ...(t.also ?? [])].map((n) => [n, t.n] as const))), own = (t: BakedTrail) => (names.has(t.n) && t.sys === page.short ? list.find((r) => r.n === names.get(t.n)) : undefined);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; const grow = (x: number, y: number) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
  for (const t of b.trails) if (own(t)) for (const l of t.lines) for (let i = 0; i < l.length; i += 2) grow(l[i], l[i + 1]);
  for (const s of starts) grow(s.x, s.north);
  if (!(x1 > x0)) return '';
  // a tall system keeps to a readable height: widen the frame rather than the drawing
  const pad = Math.max(x1 - x0, y1 - y0) * 0.05, wide = Math.max(x1 - x0 + pad * 2, (y1 - y0 + pad * 2) / 1.15), cx = (x0 + x1) / 2, k = W / wide, H = Math.round((y1 - y0 + pad * 2) * k);
  const X = (x: number) => +((x - cx) * k + W / 2).toFixed(1), Y = (y: number) => +((y1 + pad - y) * k).toFixed(1);
  const path = (ls: number[][]) => ls.map((l) => { const s = simplify(l, 0.5 / k); let d = ''; for (let i = 0; i < s.length; i += 2) d += `${i ? 'L' : 'M'}${X(s[i])} ${Y(s[i + 1])}`; return d; }).join('');
  const near = (t: BakedTrail) => t.lines.some((l) => { for (let i = 0; i < l.length; i += 2) { const x = X(l[i]), y = Y(l[i + 1]); if (x > 0 && x < W && y > 0 && y < H) return true; } return false; });
  const faint = path(b.trails.filter((t) => t.layer !== 'paths' && !own(t) && near(t)).flatMap((t) => t.lines)), by = new Map<string, number[][]>();
  for (const t of b.trails) { const r = own(t); if (r) by.set(r.layer, [...(by.get(r.layer) ?? []), ...t.lines]); }
  const mile = 1609.34 * k, bar = mile > 260 ? 0.5 : 1;
  const pins = starts.map((s, i) => `<g transform="translate(${X(s.x)} ${Y(s.north)})"><circle r="12"/><text y="4.5">${i + 1}</text></g>`).join('');
  return `<svg class="map" viewBox="0 0 ${W} ${H}" role="img" aria-label="Map of the trails at ${esc(page.name)}, north up, with numbered trailheads"><path class="f" d="${faint}"/>${[...by].map(([, ls]) => `<path class="c" d="${path(ls)}"/>`).join('')}${[...by].map(([l, ls]) => `<path stroke="${esc(b.colors[l] ?? '#6b5235')}" d="${path(ls)}"/>`).join('')}<g class="pin">${pins}</g><g class="bar" transform="translate(20 ${H - 18})"><path d="M0-5V0H${(mile * bar).toFixed(1)}V-5"/><text y="-9">${bar === 1 ? '1 mile' : 'Half a mile'}</text></g></svg>`;
}

const CSS = `@font-face{font-family:Newsreader;font-weight:500;font-display:swap;src:url(/fonts/newsreader.woff2) format('woff2')}@font-face{font-family:'Instrument Sans';font-weight:400 700;font-display:swap;src:url(/fonts/instrument-sans.woff2) format('woff2')}
*{box-sizing:border-box}body{margin:0;background:#14181d;color:#f2eee5;font:17px/1.6 'Instrument Sans',system-ui,sans-serif;-webkit-text-size-adjust:100%}a{color:#e9c98c;text-underline-offset:3px}a:focus-visible{outline:2px solid #e9c98c;outline-offset:3px;border-radius:3px}
header,main,footer{max-width:760px;margin:0 auto;padding:0 20px}header{display:flex;justify-content:space-between;flex-wrap:wrap;gap:4px 20px;padding-top:20px;font-size:15px}header a{text-decoration:none}header .home{font:500 20px/1.3 Newsreader,Georgia,serif;color:#f2eee5}nav{display:flex;flex-wrap:wrap;gap:4px 18px}nav a,header .home{padding:6px 0}nav [aria-current]{color:#f2eee5}
h1{font:500 clamp(34px,7vw,50px)/1.08 Newsreader,Georgia,serif;letter-spacing:-.015em;margin:44px 0 16px;text-wrap:balance}h2{font:500 27px/1.2 Newsreader,Georgia,serif;margin:48px 0 12px;text-wrap:balance}p{margin:0 0 14px;max-width:66ch}.lede{font-size:19px;color:#f2eee5e0}
.go{display:inline-block;margin:10px 0 0;padding:11px 20px;border-radius:9px;background:#e9c98c;color:#1b1712;font-weight:600;text-decoration:none}.go:hover{background:#f3d9a6}
.map{display:block;width:100%;height:auto;margin-top:32px;border-radius:12px;background:#dcdcbf;fill:none;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}.map .f{stroke:#9a9678;stroke-width:1.1;opacity:.6}.map .c{stroke:#f4efe1;stroke-width:6.5}.pin circle{fill:#8f3f2a;stroke:#f4efe1;stroke-width:2}.pin text{fill:#fffdf6;font:600 13px 'Instrument Sans',system-ui,sans-serif;text-anchor:middle}.bar path{stroke:#3b2f2f;stroke-width:1.5}.bar text{fill:#3b2f2f;font:500 13px 'Instrument Sans',system-ui,sans-serif}
.key{display:flex;flex-wrap:wrap;gap:4px 18px;list-style:none;margin:12px 0 0;padding:0;font-size:14px;color:#f2eee5c0}i{display:inline-block;width:11px;height:11px;margin-right:8px;border-radius:50%;box-shadow:0 0 0 1.5px #f4efe1}
ol{padding:0;margin:0 0 16px;list-style:none;counter-reset:s}ol li{counter-increment:s;position:relative;padding:0 0 12px 38px}ol li:before{content:counter(s);position:absolute;left:0;top:2px;width:24px;height:24px;border-radius:50%;background:#8f3f2a;color:#fffdf6;font-size:13px;font-weight:600;line-height:24px;text-align:center}ol b{display:block}ol span,td small{color:#f2eee5b8}
table{width:100%;border-collapse:collapse;font-size:16px;font-variant-numeric:tabular-nums}th{font-weight:600;text-align:left}thead th{font-size:14px;color:#f2eee5b8;padding:8px 12px 8px 0}tbody th,td{padding:10px 12px 10px 0;border-top:1px solid #f2eee524;vertical-align:top}td small,th small{display:block;font-size:14px;font-weight:400;color:#f2eee5b8}td:nth-child(n+3),thead th:nth-child(n+3){text-align:right;white-space:nowrap}tr>:last-child{padding-right:0}
tbody .g th{padding-top:26px;border-top:0;font:500 20px/1.2 Newsreader,Georgia,serif;text-align:left}.g+tr>*{border-top-color:#f2eee566}.fine,footer{font-size:14px;color:#f2eee5b0}.fine{margin-top:14px}footer{margin-top:56px;padding-top:20px;padding-bottom:48px;border-top:1px solid #f2eee524}
@media(max-width:560px){.pin circle{r:19px;stroke-width:3}.pin text{font-size:22px;transform:translateY(3px)}.bar text{font-size:22px}body{font-size:16px}table{font-size:15px}tbody th,td,thead th{padding-right:8px}td i{display:none}}`;

export function renderPage(page: Page, all: Page[], city: City, b: Baked, base: string): string {
  const list = rows(page, b.trails), at = page.starts.map((s) => s.at ? { x: s.at[0], north: s.at[1] } : b.places.find((p) => p.n === s.n && p.layer === 'trailheads')), placed = at.every(Boolean), pose = city.places?.find((p) => p[0] === page.view)?.[1];
  const url = `${base}/${page.path}`, open = pose ? `/#${pose.x},${pose.z},${pose.dist},${pose.az},${pose.tilt}` : '/';
  const svg = list.length && placed ? map(page, b, list, at as { x: number; north: number }[]) : '';
  const lat = city.center.lat - (pose?.z ?? 0) / 110950, lon = city.center.lon + (pose?.x ?? 0) / (111320 * Math.cos((city.center.lat * Math.PI) / 180));
  const ld = JSON.stringify({ '@context': 'https://schema.org', '@graph': [
    { '@type': 'WebPage', '@id': url, url, name: page.title, description: page.description, dateModified: page.updated, isPartOf: { '@type': 'WebSite', name: city.title, url: `${base}/` }, about: { '@type': 'TouristAttraction', name: page.name, geo: { '@type': 'GeoCoordinates', latitude: +lat.toFixed(4), longitude: +lon.toFixed(4) } } },
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: city.title, item: `${base}/` }, { '@type': 'ListItem', position: 2, name: page.short, item: url }] },
  ] }).replace(/</g, '\\u003c');
  const ft = (v: number) => `${Math.round(v).toLocaleString('en-US')} ft`, dot = (l: string) => `<i style="background:${esc(b.colors[l] ?? '#6b5235')}"></i>`;
  const table = list.length ? `<h2>Trails at ${esc(page.name.replace(/^The /, 'the '))}</h2>
<table><thead><tr><th scope="col">Trail</th><th scope="col">Level</th><th scope="col">Length</th><th scope="col">Up / down</th></tr></thead><tbody>
${list.map((r) => `${r.group ? `<tr class="g"><th colspan="4" scope="colgroup">${esc(r.group)}</th></tr>` : ''}<tr><th scope="row">${esc(r.n)}${r.text || r.downhill ? `<small>${esc([r.text, r.downhill ? 'One way, downhill.' : ''].filter(Boolean).join(' '))}</small>` : ''}</th><td>${dot(r.layer)}${esc(r.level)}</td><td>${r.mi.toFixed(1)} mi</td><td>${r.up === undefined || r.down === undefined ? '' : `${ft(r.up)}<small>${ft(r.down)}</small>`}</td></tr>`).join('\n')}
</tbody></table>
<p class="fine">Trails, levels and lengths are from OpenStreetMap${page.trails.some((t) => t.level) ? `, with some levels from ${page.levelsFrom ? esc(page.levelsFrom) : `${/^City/.test(page.sources[0][0]) ? 'the ' : ''}${esc(page.sources[0][0])}`}` : ''}. Climbing is measured from the USGS LiDAR survey. Numbers can differ a little from trail signs, and trails change, so follow the signs when you ride.${page.note ? ` ${rich(page.note)}` : ''}</p>` : '';
  const order = ['mtb-easiest', 'mtb-easy', 'mtb-intermediate', 'mtb-difficult', 'mtb-extreme', 'mtb-unrated', 'paths', 'paved'], key = svg ? `<ul class="key">${order.filter((l) => list.some((r) => r.layer === l)).map((l) => `<li>${dot(l)}${LEVEL[l]}</li>`).join('')}</ul>` : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#14181d">
<title>${esc(page.title)} | ${esc(city.title)}</title><meta name="description" content="${esc(page.description)}"><link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="article"><meta property="og:site_name" content="${esc(city.title)}"><meta property="og:title" content="${esc(page.title)}"><meta property="og:description" content="${esc(page.description)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(base)}/media/social.jpg"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/icon.svg" type="image/svg+xml"><script type="application/ld+json">${ld}</script><style>${CSS}</style></head>
<body><header><a class="home" href="/">${esc(city.title)}</a><nav aria-label="Trail guides">${all.map((p) => `<a href="/${esc(p.path)}"${p === page ? ' aria-current="page"' : ''}>${esc(p.short)}</a>`).join('')}</nav></header>
<main><h1>${esc(page.name)}</h1><p class="lede">${rich(page.lede)}</p><a class="go" href="${esc(open)}">See ${esc(page.short === page.name ? page.short : page.name.startsWith('The ') ? `the ${page.short}` : page.short)} on the 3D map</a>
${svg}${key}
<h2>Where to start</h2><ol>${page.starts.map((s) => `<li><b>${esc(s.n)}</b><span>${rich(s.text)}</span></li>`).join('')}</ol>${page.startsNote ? `<p>${rich(page.startsNote)}</p>` : ''}
${table}
${page.sections.map((s) => `<h2>${esc(s.h)}</h2>${s.p.map((t) => `<p>${rich(t)}</p>`).join('')}`).join('\n')}
</main><footer><p>Trail map © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. Ground: USGS. Also: ${page.sources.map(([n, u]) => `<a href="${esc(u)}">${esc(n)}</a>`).join(', ')}. Words updated ${esc(new Date(`${page.updated}T12:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }))}.</p>${city.text?.standing ? `<p>${esc(city.text.standing)}</p>` : ''}</footer></body></html>`;
}

const json = (f: string) => JSON.parse((existsSync(f + '.gz') ? gunzipSync(readFileSync(f + '.gz')) : readFileSync(f)).toString('utf8'));
/** The baked trails, or nothing: a page without them still has its words. */
function baked(tiles: string): Baked {
  const get = <T>(f: string, pick: (j: any) => T, none: T) => { try { return pick(json(join(tiles, 'o', f))) ?? none; } catch { return none; } };
  return { trails: get('trails.json', (j) => j.trails, []), places: get('places.json', (j) => j.places, []), colors: get('meta.json', (j) => Object.fromEntries(j.overlays.map((o: { id: string; color: string }) => [o.id, o.color])), {}) };
}
export const readPages = (cityDir: string): Page[] => { const f = join(cityDir, 'pages.json'); return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')).pages : []; };

/** Answers a path (no leading slash) with a page, the sitemap or robots.txt; undefined when it is none of them. */
export function cityPages(city: City, cityDir: string, tiles: string, base: string): (rel: string) => { type: string; body: string } | undefined {
  const pages = readPages(cityDir), made = new Map<string, { type: string; body: string }>(); let b: Baked | undefined;
  return (rel) => {
    if (!pages.length) return undefined;
    const had = made.get(rel); if (had) return had;
    const page = pages.find((p) => p.path === rel);
    const out = page ? { type: 'text/html; charset=utf-8', body: renderPage(page, pages, city, (b ??= baked(tiles)), base) }
      : rel === 'sitemap.xml' && base ? { type: 'application/xml; charset=utf-8', body: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[['', ''], ...pages.map((p) => [p.path, p.updated])].map(([p, d]) => `<url><loc>${esc(`${base}/${p}`)}</loc>${d ? `<lastmod>${d}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n` }
      : rel === 'robots.txt' ? { type: 'text/plain; charset=utf-8', body: `User-agent: *\nAllow: /\n${base ? `\nSitemap: ${base}/sitemap.xml\n` : ''}` } : undefined;
    if (out) made.set(rel, out);
    return out;
  };
}
