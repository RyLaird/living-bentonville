# Ride Bentonville

**A living 3D map of Bentonville, Arkansas, made for mountain bikers.** Every trail is on the map, on ground shaped from the USGS
LiDAR survey of Benton County, under the real sun and weather.

Coming to [RideBentonville.com](https://ridebentonville.com). By Ryan.

## What it does

- **Trails and trail systems.** Slaughter Pen, Coler, OZ Trails Bike Park, the Back 40, Bella Vista and the rest, drawn from
  OpenStreetMap. Hover or click a trail to see where it goes, its length and its difficulty.
- **Find a trail.** Filter by system, difficulty or length, and the matching trails light up on the map.
- **Elevation profile.** Each trail card shows the climb from low to high, with the steepest 100 m up and down. Hover the chart to see
  the spot on the map, and click to fly there. **Ride this trail** flies you along it.
- **Trail lens.** As you zoom in, the trees near the middle of the view fade away so the trails underneath stay clear.
- **Places.** Trailheads, bike shops, repair stands, water, coffee, food and drinks, with saved viewpoints of the best-known spots.
- **Real conditions.** The sun, the season and the weather follow the real ones, with a riding outlook.
- **Compass.** Shows which way you face; click it to turn north up.

## Run it

Needs Node 22.12 or newer (Node 20.19 and later 20 releases also work).

```sh
git clone https://github.com/RyLaird/living-bentonville && cd living-bentonville
npm install
echo "CITY=bentonville" > .env
npm run bake     # builds the map from open data; needs uv and a few GB of disk
npm run dev      # http://localhost:5173
```

`npm run bake` downloads OpenStreetMap, Overture Maps and the USGS 3DEP LiDAR for Benton County, then builds the ground, trails,
buildings and trees. How the trail data is gathered and checked is in [cities/bentonville/bake/README.md](cities/bentonville/bake/README.md).

## Data

| What | From | License |
|---|---|---|
| Trails, trail systems, trailheads, places, roads | [OpenStreetMap](https://www.openstreetmap.org/copyright), mapped by local riders and volunteers | ODbL, © OpenStreetMap contributors |
| Building shapes | [Overture Maps Foundation](https://overturemaps.org) | ODbL / CDLA |
| Ground and tree canopy | [USGS 3D Elevation Program](https://www.usgs.gov/3d-elevation-program) LiDAR, via Microsoft Planetary Computer | Public domain |
| Weather | [Open-Meteo](https://open-meteo.com) | CC BY 4.0 |

Only OpenStreetMap trail data goes into the map. If a trail is missing or wrong, the best fix is to correct it in OpenStreetMap,
which helps every map that uses it.

## Ride with care

Bentonville's trails are built and cared for by local volunteers and organizations. Ride open trails only, and stay off them when
they are wet. This map is an independent project, not affiliated with any trail organization or data provider, and it is not for
navigation or safety decisions.

## Found something wrong?

[Open an issue](https://github.com/RyLaird/living-bentonville/issues) with what you saw and where.

## Built on Living Boston

Ride Bentonville is a fork of [Living Boston](https://github.com/RealMithrandir/living-boston) by Philip Anderson, the engine
behind [Living World](https://world.pja.fyi). The engine's own docs ([ARCHITECTURE.md](ARCHITECTURE.md), [docs/](docs/)) still
describe Boston, and apply here too.

Code is [MIT](LICENSE). Data keeps its own licenses. The Ride Bentonville name, logo and ridebentonville.com are not covered by the code license: a fork is welcome, under its own name.
