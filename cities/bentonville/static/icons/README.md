# Place icons

One pictogram per file, drawn by the engine inside the place pins (or the trailhead sign). Replace any of these with your
own and reload the page: no code or bake needed.

- **Canvas:** 24 × 24 (viewBox `0 0 24 24`), pictogram centred, about 2 px clear on every side.
- **One colour:** draw in any single colour; the engine recolours it (cream by default, see `trail_style.json` → `places`).
  Fills and strokes both work; transparency is kept.
- **Readable small:** it shows at about 12 px inside a pin, so keep strokes about 2 px and shapes simple.
- **Names:** `trailhead.svg` (inside the trailhead sign), `bike.svg`, `repair.svg`, `water.svg`, `restroom.svg`, `coffee.svg`,
  `drinks.svg`, `food.svg`, `stay.svg`. Which place kind uses which file is in `trail_style.json` → `places.kinds`.
- From Canva: export as SVG, square, transparent background.

The pins themselves (shape, group colours, edge, night dimming) are drawn by the engine from `trail_style.json`.
