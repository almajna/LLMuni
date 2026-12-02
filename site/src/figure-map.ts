import { escapeHtml, type TimedPoint, type XY } from "./data";
import extent from "./map-extent.json";

export interface FigureRoute {
  id: string;
  name: string;
  color: string;
  dash: number[];
  optimal: boolean;
  path: TimedPoint[];
  stops: XY[];
}
export interface Place {
  at: XY;
  label: string;
  type: "origin" | "destination" | "alert";
  stack?: number;
}
export interface MapFrame { routes: FigureRoute[]; places: Place[]; time: number; focus: string | null }
export interface View { width: number; height: number; center: XY; scale: number; angle: number }
export type Project = (world: XY) => XY;
export type Box = [number, number, number, number];

export const DEPTH = extent.ratio;
const [west, south, east, north] = extent.bounds;
const merc = (lat: number) => Math.asinh(Math.tan(lat * Math.PI / 180));
const northY = merc(north);
const latitudeSpan = northY - merc(south);

export function world([lon, lat]: XY): XY {
  return [(lon - west) / (east - west), (northY - merc(lat)) / latitudeSpan * DEPTH];
}

export function fitView(frame: MapFrame, width: number, height: number): View {
  // Keep enough of the coast and street network in view to locate shorter itineraries.
  const [left, top] = world([-122.500, 37.797]);
  const [right, bottom] = world([-122.391, 37.734]);
  let xmin = left, xmax = right, ymin = top, ymax = bottom;
  function include(at: XY) {
    const [x, y] = world(at);
    xmin = Math.min(x, xmin); xmax = Math.max(x, xmax);
    ymin = Math.min(y, ymin); ymax = Math.max(y, ymax);
  }
  for (const route of frame.routes) for (const [lon, lat] of route.path) include([lon, lat]);
  for (const place of frame.places) include(place.at);
  return { width, height, center: [(xmin + xmax) / 2, (ymin + ymax) / 2],
    scale: Math.min(width * 0.79 / (xmax - xmin), height * 0.77 / (ymax - ymin)), angle: 0 };
}

export function flatProject(view: View): Project {
  const c = Math.cos(view.angle), s = Math.sin(view.angle);
  const { center, width, height, scale } = view;
  return ([x, y]) => [
    width / 2 + ((x - center[0]) * c - (y - center[1]) * s) * scale,
    height / 2 + ((x - center[0]) * s + (y - center[1]) * c) * scale,
  ];
}

const n = (value: number) => Number(value.toFixed(1));
export function baseTransform(view: View) {
  const c = Math.cos(view.angle) * view.scale, s = Math.sin(view.angle) * view.scale;
  const [x, y] = flatProject(view)([0, 0]);
  return `matrix(${n(c)} ${n(s)} ${n(-s)} ${n(c)} ${n(x)} ${n(y)})`;
}

function intersects(a: Box, b: Box) {
  return a[0] < b[2] + 4 && a[2] > b[0] - 4 && a[1] < b[3] + 4 && a[3] > b[1] - 4;
}
interface Annotation { text: string; point: XY; color: string; kind: "place" | "line" | "area" }

const areas: [string, XY][] = [
  ["San Francisco Bay", [-122.363, 37.773]], ["Pacific Ocean", [-122.525, 37.763]],
  ["Golden Gate Park", [-122.484, 37.768]], ["Downtown", [-122.402, 37.788]],
  ["Sunset", [-122.488, 37.750]], ["Mission", [-122.414, 37.753]],
];

function annotation(item: Annotation, view: View, occupied: Box[], ground: string, fontSize: number) {
  const [x, y] = item.point;
  const w = item.text.length * fontSize * 0.61;
  const h = fontSize + 4;
  if (x < 0 || x > view.width || y < 0 || y > view.height || w + 12 > view.width) return "";
  const near = [[8, -12], [8, 19], [-w - 8, -12], [-w - 8, 19], [-w / 2, -20], [-w / 2, 30]];
  const candidates = item.kind === "area" ? [[-w / 2, 0]]
    : [...near, [-w / 2, -40], [-w / 2, 50], [-w / 2, -60], [-w / 2, 70]];
  for (const [dx, dy] of candidates) {
    const left = item.kind === "area" ? x + dx : Math.max(6, Math.min(view.width - w - 6, x + dx));
    const baseline = y + dy;
    const box: Box = [left - 2, baseline - h + 2, left + w + 2, baseline + 3];
    if (box[0] < 2 || box[2] > view.width - 2 || box[1] < 4 || box[3] > view.height - 4 ||
        occupied.some((other) => intersects(box, other))) continue;
    occupied.push(box);
    const endX = Math.max(left, Math.min(left + w, x));
    const endY = Math.max(box[1], Math.min(box[3], y));
    const leader = item.kind === "area" ? "" :
      `<path d="M${n(x)} ${n(y)} L${n(endX)} ${n(endY)}" stroke="${item.color}" stroke-width=".8"/>`;
    return leader + `<text x="${n(left)}" y="${n(baseline)}" fill="${item.color}" stroke="${ground}" stroke-width="3" stroke-linejoin="round" paint-order="stroke">${escapeHtml(item.text)}</text>`;
  }
  return "";
}

export function renderLines(frame: MapFrame, view: View, project: Project, reserved: Box[] = [], print = false, fontSize = 12) {
  const ground = print ? "#fff" : "#0a0a0a", fg = print ? "#222" : "#ededed";
  const muted = print ? "#555" : "#a1a1a1", gold = print ? "#805700" : "#ffd36c";
  const marks: string[] = [], direct: Annotation[] = [], places: Annotation[] = [];
  const order = [...frame.routes].sort((a, b) => Number(a.optimal) - Number(b.optimal));
  const occupied: Box[] = [...reserved];
  const projectAt = (at: XY) => project(world(at));
  let firstModelLabel = false;

  for (const route of order) {
    if (route.path.length < 2) continue;
    const quiet = frame.focus && !route.optimal && frame.focus !== route.id;
    const ink = route.optimal ? gold : print ? (quiet ? "#777" : "#454545") : quiet ? "#888" : route.color;
    const focused = route.id === frame.focus;
    const width = route.optimal ? 2.8 : focused ? 2.2 : 1.5;
    const dash = route.optimal ? "" : `stroke-dasharray="${route.dash.join(" ")}"`;
    const complete = route.path.map(([lon, lat]) => projectAt([lon, lat]));
    const pointsToPath = (points: XY[]) => points.map(([x, y], i) => `${i ? "L" : "M"}${n(x)},${n(y)}`).join("");
    const moving = frame.time < route.path[route.path.length - 1][2];
    if (moving) {
      marks.push(`<path d="${pointsToPath(complete)}" fill="none" stroke="${ink}" opacity="${route.optimal || focused ? 0.85 : 0.68}" stroke-width="${width}" ${dash}/>`);
    }
    const visible: XY[] = [];
    for (let i = 0; i < route.path.length; i++) {
      const [lon, lat, time] = route.path[i];
      if (i && time > frame.time) {
        const [px, py, pt] = route.path[i - 1];
        const f = Math.max(0, Math.min(1, (frame.time - pt) / (time - pt)));
        visible.push(projectAt([px + (lon - px) * f, py + (lat - py) * f]));
        break;
      }
      visible.push(complete[i]);
    }
    const d = pointsToPath(visible);
    const [hx, hy] = visible[visible.length - 1];
    marks.push(`<path d="${d}" fill="none" stroke="${ink}" stroke-width="${width}" ${dash}/>`);
    if (route.optimal || focused) {
      for (const stop of route.stops) {
        const [x, y] = projectAt(stop);
        marks.push(`<circle cx="${n(x)}" cy="${n(y)}" r="2.6" fill="${ground}" stroke="${ink}" stroke-width="1.2"/>`);
      }
    }
    marks.push(`<circle cx="${n(hx)}" cy="${n(hy)}" r="${route.optimal || focused ? 4.5 : 2.7}" fill="${ink}" stroke="${ground}" stroke-width="1.3"/>`);
    // Place a label on the route, independent of where several itineraries end together.
    if (route.optimal || focused || (!frame.focus && !firstModelLabel)) {
      const index = Math.floor((complete.length - 1) * (route.optimal ? 0.12 : 0.20));
      direct.push({ text: route.optimal ? "Optimal route" : route.name, point: complete[index], kind: "line", color: ink });
      if (!route.optimal) firstModelLabel = true;
    }
  }
  for (const place of frame.places) {
    const [x, y] = projectAt(place.at);
    const label = place.label.replace(/MISSED DEADLINE|STORE HOURS|CLOSED|LATE|MIN/g, (word) => word.toLowerCase());
    const icon = place.type === "destination"
      ? `<rect x="${n(x - 3.5)}" y="${n(y - 3.5)}" width="7" height="7"/>`
      : place.type === "alert" ? `<path d="M${n(x - 3)} ${n(y - 3)}l6 6m0 -6l-6 6"/>`
      : `<circle cx="${n(x)}" cy="${n(y)}" r="3.6"/>`;
    marks.push(`<g fill="${ground}" stroke="${fg}" stroke-width="1.5">${icon}</g>`);
    occupied.push([x-4, y-4, x+4, y+4]);
    places.push({ text: label, point: [x, y], color: fg, kind: "place" });
  }
  // Direction and distance are computed in the map plane; the camera has no roll.
  const metersPerUnit = (east - west) * 111320 * Math.cos((south + north) * Math.PI / 360);
  const distance = [2000, 1000, 500, 250, 100].find(m => m * view.scale / metersPerUnit <= 64) ?? 100;
  const length = n(distance * view.scale / metersPerUnit);
  const bottom = view.height - 13;
  marks.push(`<g fill="${fg}" stroke="${ground}" stroke-width="2" paint-order="stroke"><text x="14" y="${bottom - 17}">N</text>
    <path transform="translate(18 ${bottom - 5}) rotate(${n(view.angle * 180 / Math.PI)})" d="M0 -6l3.5 9L0 1.5l-3.5 1.5Z"/>
    <path d="M34 ${bottom-4}v4h${length}v-4" fill="none" stroke="${fg}" stroke-width="1"/>
    <text x="34" y="${bottom-7}">${distance >= 1000 ? distance / 1000 + " km" : distance + " m"}</text></g>`);
  occupied.push([3, bottom - 36, 40 + length, view.height]);
  const labels = [...places, ...direct.reverse(), ...areas.map(([text, at]): Annotation => ({
    text, point: projectAt(at), color: muted, kind: "area",
  }))];
  for (const item of labels) marks.push(annotation(item, view, occupied, ground, fontSize));
  return `<g font-family="Geist Mono, ui-monospace, SFMono-Regular, Consolas, monospace" font-size="${fontSize}" stroke-linecap="round" stroke-linejoin="round">${marks.join("")}</g>`;
}
