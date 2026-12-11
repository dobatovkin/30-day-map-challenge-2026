# 30 Day Map Challenge 2026

Interactive maps for the [#30DayMapChallenge](https://30daymapchallenge.com), built with Mapbox GL JS.
It's a static site with no bundler, served from GitHub Pages at `https://dobatovkin.github.io/30-day-map-challenge-2026/`.

| Day | Prompt | Map |
|---|---|---|
| 20 | Hexagons | [What AI Drinks](day20-hexagons/): US AI campuses over river-basin water stress |

## Run locally

Node 18+ and no `npm install` needed: both scripts use only Node built-ins.

```sh
npm run build   # regenerate day20-hexagons/data/*.geojson from data/source/
npm run dev     # http://localhost:3333/30-day-map-challenge-2026/
```

## Publish

Push to GitHub, then go to **Settings → Pages → Build and deployment → Deploy from a branch** and pick `main` / `/ (root)`.
The generated GeoJSON is committed, so there is no build step on Pages.

## Day 20 · Hexagons — What AI Drinks

30 of the 77 big AI campuses in the US sit in river basins under high or extremely high baseline water stress,
meaning local users already withdraw 40%+ of the available water. At full build they draw 16.9 GW, 39% of
all AI power being built. Only 3 sit over groundwater falling fast (4–8 cm/yr).

**Method** (`scripts/build-day20.mjs`)
- An equal-area hexagon grid in USA Contiguous Albers (70 km across; 35 km when zoomed in past z5.6).
  The map renders in the same Albers projection, so the hexagons stay regular.
- Each hexagon takes the Aqueduct class of the basin covering most of it, estimated from about 70 sample points
  per hexagon. Groundwater table decline is handled the same way.
- Each campus keeps the class of its own full-detail basin, so the headline counts don't depend on the hexagons.

**Data**
- Baseline water stress and groundwater table decline: [WRI Aqueduct 4.0](https://www.wri.org/aqueduct), CC BY 4.0.
- AI campuses, status and power: [Epoch AI, Frontier Data Centers](https://epoch.ai/data/data-centers), CC BY 4.0.
- Other data centers: IM3 Data Center Atlas (PNNL).
- The idea and the processed inputs in `data/source/day20/` come from
  [gautamik01/30-day-map-challenge-2026](https://github.com/gautamik01/30-day-map-challenge-2026) (Day 20).
