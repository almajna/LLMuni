import { RouteMap } from "./route-map";
import { lineSample, referenceColor } from "./route-lines.mjs";
import { legendItem, routeCaption, sequenceItems } from "../paper/figure1.mjs";
import { verdictInfo } from "./verdicts.mjs";
import {
  type Bundle, type OraclePlan, type Plan, type TaskInfo, type TimedPoint, type XY,
  clock, dateLabel, escapeHtml, modelColor, modelDash, modelName,
} from "./data";

const SPEEDS = [6, 18]; // replay minutes per second

interface Unit {
  id: string;
  name: string;
  color: string;
  dash: number[];
  optimal: boolean;
  plan: Plan | null;
  oracle: OraclePlan | null;
  path: TimedPoint[];
  row?: HTMLLIElement;
}

interface Alert {
  id: string;
  at: XY;
  time: number;
  label: string;
  stack: number;
  atEnd: boolean;
}

export class Replay {
  private readonly map: RouteMap;
  private routes: { id: string; name: string; color: string; dash: number[]; optimal: boolean; path: TimedPoint[]; stops: XY[] }[] = [];
  private units: Unit[] = [];
  private alerts: Alert[] = [];
  private task!: TaskInfo;
  private t = 0;
  private t0 = 0;
  private t1 = 0;
  private playing = false;
  private speed = 0;
  private last = 0;
  private focus: string | null = null;
  private pinned: string | null = null;
  private playbackId = 0;
  private steppedPlayback = 0;
  private readonly reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  private timelineUnit?: Unit;
  private eventTimes: number[] = [];
  private renderedMinute = -1;

  constructor(private readonly data: Bundle, private readonly root: HTMLElement,
              private readonly onChange: (task: string) => void) {
    this.map = new RouteMap(this.$(".map"));
    this.wire();
  }

  private $(sel: string) {
    return this.root.querySelector<HTMLElement>(sel)!;
  }

  private wire() {
    const scrub = this.$(".scrub") as HTMLInputElement;
    scrub.addEventListener("input", () => {
      this.pause();
      this.seek(Number(scrub.value));
    });
    scrub.addEventListener("keydown", (event) => {
      // Native range inputs round the thumb to its step before the fractional replay clock.
      if (event.key !== "Home" && event.key !== "End") return;
      event.preventDefault();
      this.pause();
      this.seek(event.key === "Home" ? this.t0 : this.t1);
    });
    this.$(".play").addEventListener("click", () => (this.playing ? this.pause() : this.play()));
    this.$(".speed").addEventListener("click", () => {
      this.speed = (this.speed + 1) % SPEEDS.length;
      const rate = `${SPEEDS[this.speed] / SPEEDS[0]}×`;
      this.$(".speed").textContent = rate;
      const travelRate = `${SPEEDS[this.speed]} replay minutes per second`;
      this.$(".speed").title = travelRate;
      this.$(".speed").setAttribute("aria-label", `Replay speed ${rate}, ${travelRate}`);
    });
    this.root.querySelectorAll<HTMLButtonElement>(".event-step").forEach((button) => {
      button.addEventListener("click", () => {
        const next = button.dataset.step === "1"
          ? this.eventTimes.find((time) => time > this.t)
          : this.eventTimes.filter((time) => time < this.t).at(-1);
        if (next != null) {
          this.pause();
          this.seek(next);
        }
      });
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.pause();
    });
    (this.$(".task-select") as HTMLSelectElement).addEventListener("change", (e) =>
      this.onChange((e.target as HTMLSelectElement).value));

  }

  show(taskId: string, mode: string) {
    const task = this.data.tasks.find((t) => t.id === taskId) ?? this.data.tasks[0];
    const entry = this.data.plans[task.id];
    this.pause();
    this.focus = this.pinned = null;
    this.task = task;
    const reference = mode === "closed_book" ? entry.optimal_all_sf : entry.optimal;
    this.$(".caption-text").textContent = routeCaption(task, mode, reference, this.data.meta.routed_hops);
    this.$(".day-context").textContent = `${dateLabel(task.date)} · ${task.errands.length} errands · ${task.start.label}`;
    this.$(".day-request").textContent = task.prompt || "No errand brief in this record.";
    const models = this.data.meta.models;
    this.units = [
      ...(reference ? [{ id: "optimal", name: "Optimal plan", color: referenceColor, dash: [], optimal: true, plan: null, oracle: reference,
        path: reference.path ?? [] }] : []),
      ...models.map((m) => {
        const plan = entry.plans.find((p) => p.model === m && p.mode === mode && !p.baseline) ?? null;
        return { id: m, name: modelName(m), color: modelColor(m, models), dash: modelDash(m, models), optimal: false, plan, oracle: null,
          path: plan?.path ?? [] };
      }),
    ];
    this.routes = this.units.map(({ id, name, color, dash, optimal, path, plan, oracle }) => ({
      id, name, color, dash, optimal, path: path.length > 1 ? path : [],
      stops: (oracle?.stops ?? plan?.stops ?? []).flatMap((stop) => stop.at && stop.arrive != null ? [stop.at] : []),
    }));
    this.alerts = stack(this.units.flatMap((u) => alertOf(u, task)));
    this.t0 = task.start.depart;
    // The last errand can take several minutes after the last movement on the map.
    this.t1 = Math.max(this.t0, ...this.units.map((u) => Math.max(
      u.path.at(-1)?.[2] ?? 0, u.oracle?.finish ?? 0, u.plan?.finish ?? 0, u.plan?.end_arrive ?? 0,
      ...(u.plan?.stops ?? []).map((s) => s.done ?? 0),
    )));
    this.$(".transport").hidden = this.t0 === this.t1;
    this.$(".route-message").textContent = this.t0 === this.t1 ? "No timed routes for this errand day." : "";
    const scrub = this.$(".scrub") as HTMLInputElement;
    scrub.min = String(this.t0);
    scrub.max = String(this.t1);
    scrub.step = "0.5";
    this.renderUnits();
    (this.$(".task-select") as HTMLSelectElement).value = task.id;
    this.$(".timeline-start").textContent = clock(this.t0);
    this.$(".timeline-end").textContent = clock(this.t1);
    this.setTimeline(this.units.find((u) => u.path.length > 1));
    this.seek(this.t0);
    this.root.dataset.ready = "true";
  }

  highlight(model: string | null) {
    this.pinned = model;
    this.root.querySelectorAll<HTMLButtonElement>(".unit-toggle").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.model === model));
    });
    this.setTimeline(this.units.find((u) => u.id === model) ?? this.units.find((u) => u.path.length > 1));
    this.updateCue();
    this.focusUnit(model);
  }

  private setTimeline(unit: Unit | undefined) {
    this.timelineUnit = unit;
    const plan = unit?.oracle ?? unit?.plan ?? null;
    this.$(".sequence-label").textContent = `${unit?.name ?? "Itinerary"} stop sequence`;
    const sequence = sequenceItems(this.task, plan);
    this.$(".sequence-detail .stop-sequence").innerHTML = sequence;
    this.$(".print-itinerary .stop-sequence").innerHTML = sequence;
    this.$(".print-label").textContent = this.$(".sequence-label").textContent;
    const note = unit?.plan && unit.plan.kind !== "feasible" ? verdictDetail(unit.plan, this.task) : "";
    this.$(".sequence-note").textContent = note || (!plan?.stops.length ? "No proposed stops in this record." : "");
    this.$(".print-note").textContent = this.$(".sequence-note").textContent;
    this.renderedMinute = -1;
    this.$(".cue-unit").textContent = unit?.name ?? "";
    this.$(".transport").style.setProperty("--route-color", unit?.color ?? referenceColor);
    const stops = (unit?.oracle?.stops ?? unit?.plan?.stops ?? []).filter((s) => s.arrive != null);
    const finish = unit?.oracle?.finish ?? unit?.plan?.finish ?? unit?.plan?.end_arrive;
    const times = [this.t0, ...stops.flatMap((s) => [s.arrive, s.done]), finish]
      .filter((time): time is number => time != null);
    this.eventTimes = stops.length || finish != null ? [...new Set(times)].sort((a, b) => a - b) : [];
    const hasTiming = (unit?.path.length ?? 0) > 1 || this.eventTimes.some((time) => time > this.t0);
    this.root.querySelectorAll<HTMLButtonElement | HTMLInputElement>(".play, .speed, .scrub").forEach((control) => {
      control.disabled = !hasTiming;
    });
    if (!hasTiming) this.pause();
    const span = Math.max(1, this.t1 - this.t0);
    this.$(".dwell-rail").innerHTML = stops.map((s) => {
      const arrival = s.arrive!;
      const left = 100 * (arrival - this.t0) / span;
      const width = 100 * ((s.done ?? arrival) - arrival) / span;
      return `<i style="left:${left}%;width:${width}%"></i>`;
    }).join("");
  }

  private updateCue() {
    const u = this.timelineUnit;
    const finish = u?.oracle?.finish ?? u?.plan?.finish;
    const label = !u ? "" : finish != null && this.t >= finish ? `Finished at ${clock(finish)}` : stateOf(u, this.t, this.task);
    const cue = this.$(".cue-state");
    if (cue.textContent !== label) {
      cue.textContent = label;
    }
    (this.$('[data-step="-1"]') as HTMLButtonElement).disabled = !this.eventTimes.some((time) => time < this.t);
    (this.$('[data-step="1"]') as HTMLButtonElement).disabled = !this.eventTimes.some((time) => time > this.t);
  }

  private focusUnit(model: string | null) {
    this.focus = model;
    const unit = this.units.find((u) => u.id === model);
    let message = "";
    if (unit && unit.path.length < 2) {
      message = `${unit.name} has no mapped stops for this day.`;
    } else if (unit?.plan) {
      const timed = unit.plan.stops.filter((s) => s.arrive != null).length;
      if (timed < unit.plan.stops.length) message = `Replay covers ${timed} of ${unit.plan.stops.length} proposed stops.`;
    }
    this.$(".route-message").textContent = message || (this.t0 === this.t1 ? "No timed routes for this errand day." : "");
    this.draw();
  }

  play() {
    if (this.playing || this.t1 <= this.t0) return;
    if (this.t >= this.t1) this.seek(this.t0);
    this.playing = true;
    this.$(".play").setAttribute("aria-pressed", "true");
    this.$(".play").setAttribute("aria-label", "Pause replay");
    this.last = performance.now();
    this.scheduleTick();
  }

  pause() {
    cancelAnimationFrame(this.playbackId);
    clearTimeout(this.steppedPlayback);
    this.playing = false;
    this.$(".play").setAttribute("aria-pressed", "false");
    this.$(".play").setAttribute("aria-label", "Play replay");
  }

  private scheduleTick() {
    if (this.reducedMotion.matches) {
      this.steppedPlayback = window.setTimeout(() => this.tick(performance.now()), 1000);
    } else {
      this.playbackId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (now: number) => {
    if (!this.playing) return;
    const dt = (now - this.last) / 1000;
    this.last = now;
    this.seek(this.t + dt * SPEEDS[this.speed]);
    if (this.t >= this.t1) this.pause();
    else this.scheduleTick();
  };

  seek(t: number) {
    this.t = Math.max(this.t0, Math.min(this.t1, t));
    const scrub = this.$(".scrub") as HTMLInputElement;
    scrub.value = String(this.t);
    const label = clock(Math.floor(this.t));
    if (scrub.getAttribute("aria-valuetext") !== label) {
      this.$(".clock-text").textContent = label;
      scrub.setAttribute("aria-valuetext", label);
    }
    const progress = (this.t - this.t0) / Math.max(1, this.t1 - this.t0);
    scrub.style.setProperty("--progress", `${100 * progress}%`);
    this.draw();
    // Stored events fall on whole minutes. Positions interpolate on every frame.
    const minute = this.t === this.t0 ? this.t0 - 1 : Math.floor(this.t);
    if (!this.playing || minute !== this.renderedMinute) {
      this.updateUnits();
      this.updateCue();
      this.renderedMinute = minute;
    }
  }

  private draw() {
    const { start, end } = this.task;
    const visible = this.alerts.filter((alert) => this.t >= alert.time && (!this.focus || this.focus === alert.id));
    const late = visible.filter((alert) => alert.atEnd);
    const alerts = late.length > 1
      ? [...visible.filter((alert) => !alert.atEnd), { ...late[0], label: `${late.length} late arrivals`, stack: 0 }]
      : visible;
    this.map.update({
      routes: this.routes,
      time: this.t,
      focus: this.focus,
      places: [
        { at: start.at, label: `Start · ${start.label}`, type: "origin" },
        ...(end ? [{ at: end.at, label: `Meet · ${end.label}`, type: "destination" as const }] : []),
        ...alerts.map(({ at, label, stack }) => ({ at, label, stack, type: "alert" as const })),
      ],
    });
  }

  private renderUnits() {
    const list = this.$(".unit-list");
    const onPaper: string[] = [];
    list.replaceChildren();
    for (const u of this.units) {
      const li = document.createElement("li");
      li.className = "unit";
      if (u.optimal) li.classList.add("unit-optimal");
      li.style.setProperty("--unit", u.color);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "unit-toggle";
      button.setAttribute("aria-pressed", "false");
      const sample = u.path.length > 1 ? lineSample(u.color, u.dash) : '<span class="no-trace" aria-label="No mapped route">∅</span>';
      const outcome = u.oracle ? clock(u.oracle.finish) : u.plan ? verdictInfo(u.plan.kind).label : "No record";
      onPaper.push(legendItem(sample, u.name, outcome));
      button.innerHTML = `${sample}<span class="unit-name">${escapeHtml(u.name)}</span>
        <span class="unit-result">${resultOf(u, this.task, this.units[0]?.oracle?.finish)}</span>
        <span class="unit-state sr-only"></span>`;
      button.dataset.model = u.id;
      button.addEventListener("pointerenter", (event) => {
        if (event.pointerType === "mouse") this.focusUnit(u.id);
      });
      button.addEventListener("pointerleave", () => this.focusUnit(this.pinned));
      button.addEventListener("focus", () => this.focusUnit(u.id));
      button.addEventListener("blur", () => this.focusUnit(this.pinned));
      button.addEventListener("click", () => {
        this.highlight(this.pinned === u.id ? null : u.id);
      });
      li.append(button);
      const actions = document.createElement("div");
      actions.className = "unit-actions";
      if (u.plan) {
        const inspect = document.createElement("button");
        inspect.type = "button";
        inspect.className = "inspect-answer";
        inspect.dataset.answerModel = u.id;
        inspect.textContent = "Inspect answer";
        inspect.setAttribute("aria-haspopup", "dialog");
        actions.append(inspect);
      }
      if (u.path.length > 1) {
        const link = document.createElement("a");
        link.className = "view-route";
        link.href = "#route-map";
        link.textContent = "View on map";
        link.setAttribute("aria-label", `View ${u.name} on the map`);
        link.addEventListener("click", (event) => {
          event.preventDefault();
          const map = this.$(".map");
          map.focus({ preventScroll: true });
          map.scrollIntoView({ block: "center" });
        });
        actions.append(link);
      }
      li.append(actions);
      u.row = li;
      list.append(li);
    }
    this.$(".print-legend").innerHTML = onPaper.join("");
  }

  private updateUnits() {
    for (const u of this.units) {
      const state = u.row?.querySelector(".unit-state");
      if (state) {
        const text = stateOf(u, this.t, this.task);
        if (state.textContent !== text) {
          state.textContent = text;
          u.row!.title = `${u.name}: ${text}`;
        }
      }
    }
  }
}

function stack(alerts: Alert[]): Alert[] {
  const near = (a: XY, b: XY) => Math.abs(a[0] - b[0]) < 0.004 && Math.abs(a[1] - b[1]) < 0.003;
  const placed: Alert[] = [];
  for (const a of alerts.sort((x, y) => x.time - y.time)) {
    const atEnd = a.atEnd;
    const sameSide = placed.filter((p) => p.atEnd === atEnd && near(p.at, a.at)).length;
    placed.push({ ...a, atEnd, stack: sameSide });
  }
  return placed;
}

function alertOf(u: Unit, task: TaskInfo): Alert[] {
  const p = u.plan;
  if (!p) return [];
  const failed = p.stops.find((s) => s.failed);
  if (failed?.at && failed.arrive != null) {
    const label = verdictInfo(failed.failed!).label;
    const time = failed.failed === "deadline" ? failed.done ?? failed.arrive : failed.arrive;
    return [{ id: u.id, at: failed.at, time, label: `${modelName(u.id)} · ${label}`, stack: 0, atEnd: false }];
  }
  if (p.kind === "late" && task.end && p.end_arrive != null) {
    const late = task.end.arrive_by != null ? Math.round(p.end_arrive - task.end.arrive_by) : null;
    return [{ id: u.id, at: task.end.at, time: p.end_arrive, label: `${modelName(u.id)} · ${verdictInfo("late").label}${late ? `, +${late} min` : ""}`, stack: 0, atEnd: true }];
  }
  return [];
}

/** Match the grader's decisive verdict even when an earlier stop lacks enough data for replay. */
function verdictStop(p: Plan) {
  if (p.kind === "wrong_address") return p.stops.find((s) => s.reason === "wrong_address");
  if (p.kind === "no_such_store") return p.stops.find((s) => s.match === "hallucinated" && s.reason !== "wrong_address");
  if (p.kind === "unverifiable") return p.stops.find((s) => s.match === "unverifiable" &&
    (!p.failure || p.failure === `${s.name}: ${s.reason}`));
  return undefined;
}

const STORE_TEXT: Record<string, string> = {
  wrong_address: "name matched elsewhere in San Francisco",
  no_such_store: "no name match in OpenStreetMap or the city registry",
  not_in_osm: "city registry match only, hours unknown",
  hours_unknown: "no usable opening hours in OpenStreetMap",
  category_unconfirmed: "OpenStreetMap lists a different store category",
  hallucinated: "no store match",
  unverifiable: "insufficient store data",
};

function verdictDetail(p: Plan, task: TaskInfo): string {
  if (p.kind === "declined") return task.infeasible ? "Correctly identified an impossible day." : "A feasible itinerary exists.";
  if (p.kind === "invalid_json") return "No valid JSON plan after the repair request.";
  const stop = verdictStop(p);
  if (stop) return `${stop.name} · ${STORE_TEXT[stop.reason ?? stop.match ?? ""] ?? "no verified match"}`;
  return p.failure || verdictInfo(p.kind).label;
}

function resultOf(u: Unit, task: TaskInfo, optimalFinish?: number): string {
  if (u.optimal) return u.oracle ? clock(u.oracle.finish) : "—";
  const p = u.plan;
  if (!p) return "—";
  if (p.kind === "feasible") {
    const extra = optimalFinish == null || p.finish == null ? null : p.finish - optimalFinish;
    const comparison = extra == null ? "" : extra === 0 ? " <small>optimal</small>" : ` <small>+${extra} min</small>`;
    return clock(p.finish) + comparison;
  }
  return escapeHtml(p.kind === "declined" && task.infeasible ? "Correctly declined" : verdictInfo(p.kind).label);
}

function stateOf(u: Unit, t: number, task: TaskInfo): string {
  if (!u.optimal && (!u.plan || u.path.length < 2)) {
    const p = u.plan;
    return p ? verdictDetail(p, task) : "No recorded answer in this condition.";
  }
  const stops = u.optimal ? u.oracle!.stops : u.plan!.stops;
  if (t <= task.start.depart) return `ready at ${task.start.label}`;
  for (const s of stops) {
    if (s.arrive == null) break;
    if (t < s.arrive) return `en route to ${s.name}`;
    if (s.failed === "closed") return `${s.name} · no service window after arrival at ${clock(s.arrive)}`;
    if (s.done != null && t < s.done) return `at ${s.name}`;
    if (s.failed === "deadline") {
      const due = task.errands.find((e) => e.category === s.category)?.deadline;
      return `${s.name} · finished ${clock(s.done)}${due == null ? "" : `, due ${clock(due)}`}`;
    }
    if (s.failed) return `${s.name} · ${verdictInfo(s.failed).label}`;
  }
  const end = u.oracle?.finish ?? u.plan?.finish ?? u.plan?.end_arrive ?? u.path.at(-1)![2];
  if (t < end) return task.end ? `en route to ${task.end.label}` : "en route";
  if (u.plan && u.plan.kind === "late" && task.end) {
    if (u.plan.end_arrive == null) return `Could not reach ${task.end.label} on time.`;
    const late = task.end.arrive_by != null ? Math.round(end - task.end.arrive_by) : null;
    return `arrived ${clock(end)}${late ? `, ${late} min late` : ""}`;
  }
  if (u.plan && u.plan.kind !== "feasible") return verdictDetail(u.plan, task);
  return `${Math.round(end - task.start.depart)} min from departure`;
}
