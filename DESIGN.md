# LLMuni paper

The title, byline and release identify the experiment. The abstract and two raw completion counts introduce Figure 1. The paper uses one global condition selector and a separate difficulty filter for the quantitative results.

| Role | Value |
| --- | --- |
| Background and surface | `#0a0a0a`, `#111111` |
| Rules | `#262626`, `#3a3a3a` |
| Text and secondary text | `#ededed`, `#a1a1a1` |
| Reference route and selection | `#ffd36c` |
| Keyboard focus | White outline |
| Text and data | Self-hosted Geist Sans and Geist Mono |

Use a 12-column article grid with a separate sticky contents column. Prose has a 70-character measure. The route caption, each chart and every table name the quantity, denominator and condition where applicable. Mobile tables freeze the model or task name.

## Replay

The first frame is the departure time in plan view. The static SVG and interactive overlay share the map projection. Model lines use distinct dash patterns, neutral strokes and direct labels. Timed markers and the itinerary list describe each outcome in text. The optional relief view loads Three.js and local terrain on demand. Route drawings connect recorded stops. The travel times come from the routing model.

`site/scripts/build-map.py` prepares the basemap from the video street plate, OpenFreeMap and terrain imagery. The benchmark build writes the static figures with `site/scripts/figure-one.ts`. The social card uses the release data and the Geist font outlines.

## Results

Tables use raw counts and computed Wilson intervals. The day strip and the evidence viewer share a verdict dictionary. Saved answer links resolve against the pinned benchmark commit. A reader can open a result in Figure 1 and copy a link to the selected task, condition, tier and model.

## Video

The existing video retains its original visual system in `video/src/lib/theme.ts`.
