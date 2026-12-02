import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { baseTransform, DEPTH, fitView, flatProject, renderLines, type MapFrame, type Place } from "../src/figure-map";
import { modelName, modelColor, modelDash, type Meta, type Bundle, type TaskInfo, type Plan } from "../src/data";

function outcomePlaces(plans: Plan[], task: TaskInfo): Place[] {
  const markers: Place[] = [];
  for (const p of plans) {
    const stop = p.stops.find(s => s.failed && s.at);
    if (stop?.at) {
      markers.push({ at: stop.at, type: "alert", label: modelName(p.model) + " · " + (stop.failed === "deadline" ? "missed deadline" : stop.failed === "closed" ? "store closed" : stop.failed) });
    }
  }
  const late = plans.filter(p => p.kind === "late" && p.end_arrive != null);
  if (task.end && late.length) markers.push({ at: task.end.at, type: "alert", label: late.length === 1
    ? modelName(late[0].model) + " · late" : late.length + " late arrivals" });
  return markers;
}

export function writeFigureOne(publicDir: string) {
  const json = (name: string) => JSON.parse(readFileSync(join(publicDir, "data", name + ".json"), "utf8"));
  const meta: Meta = json("meta");
  const tasks: TaskInfo[] = json("tasks");
  const task = tasks.find(t => t.id === meta.hero_task) ?? tasks[0];
  const entry: Bundle["plans"][string] = json("plans")[task.id];
  const models = entry.plans.filter(p => p.mode === "open_book" && !p.baseline);
  const routes = models.map(p => ({ id: p.model, name: modelName(p.model), optimal: false,
    color: modelColor(p.model, meta.models), dash: modelDash(p.model, meta.models), path: p.path ?? [],
    stops: p.stops.flatMap(s => s.at && s.arrive != null ? [s.at] : []) }));
  if (entry.optimal) routes.push({ id: "optimal", name: "Optimal route", optimal: true, color: "#ffd36c",
    dash: [], path: entry.optimal.path ?? [], stops: entry.optimal.stops.flatMap(s => s.at ? [s.at] : []) });
  const places: Place[] = [{ at: task.start.at, type: "origin", label: "Start · " + task.start.label }];
  if (task.end) places.push({ at: task.end.at, type: "destination", label: "Meet · " + task.end.label });
  places.push(...outcomePlaces(models, task));
  const frame: MapFrame = { routes, places, time: Infinity, focus: null };

  const mono = readFileSync(join(publicDir, "../node_modules/@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2")).toString("base64");
  for (const print of [false, true]) {
    const suffix = print ? "-print" : "";
    const bitmap = readFileSync(join(publicDir, "map-data", "surface" + suffix + ".webp")).toString("base64");
    // Each viewport gets a new label layout. The compact layout uses a real phone-sized
    // coordinate system so typography and stop markers survive in the no-script figure.
    const screens = [{ id: "compact", w: 304, h: 310 }, { id: "phone", w: 360, h: 320 }, { id: "medium", w: 480, h: 320 }, { id: "wide", w: 792, h: 336 }];
    const scenes = screens.map(({ id, w, h }) => {
      const view = fitView(frame, w, h);
      return `<svg class="${id}" width="100%" height="100%" viewBox="0 0 ${w} ${h}" overflow="visible">
        <use href="#streets" transform="${baseTransform(view)}"/>
        ${renderLines(frame, view, flatProject(view), [], print, 12)}</svg>`;
    });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" role="img" aria-labelledby="title desc">
      <title id="title">Route replay, ${task.id}</title><desc id="desc">The solid line shows the earliest feasible itinerary. Dashed lines trace model plans in visit order. Timed outcomes appear at their locations.</desc>
      <style>@font-face{font-family:"Geist Mono";src:url(data:font/woff2;base64,${mono}) format("woff2");font-weight:100 900}.phone,.medium,.wide{display:none}@media(min-width:360px){.compact{display:none}.phone{display:inline}}@media(min-width:480px){.phone{display:none}.medium{display:inline}}@media(min-width:792px){.medium{display:none}.wide{display:inline}}</style>
      <defs><image id="streets" width="1" height="${DEPTH}" preserveAspectRatio="none" href="data:image/webp;base64,${bitmap}"/></defs>
      <rect width="100%" height="100%" fill="${print ? "#fff" : "#0a0a0a"}"/>${scenes.join("")}</svg>`;
    const out = join(publicDir, "figure1" + suffix + ".svg");
    // Avoid spurious Vite reloads when its build hook runs against an unchanged run.
    let existing = "";
    try { existing = readFileSync(out, "utf8"); } catch { /* First build. */ }
    if (existing !== svg) writeFileSync(out, svg);
  }
}
