import { modelName } from "../src/models.mjs";
import { lineSample, modelColor, modelDash, referenceColor } from "../src/route-lines.mjs";
import { verdictInfo } from "../src/verdicts.mjs";

const escape = (value) => String(value).replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[c]);

function time(minutes) {
  const h = Math.floor(minutes / 60);
  return `${h % 12 || 12}:${String(Math.round(minutes % 60)).padStart(2, "0")} ${h % 24 < 12 ? "AM" : "PM"}`;
}

export function routeCaption(task, mode, reference, routedHops) {
  const condition = mode === "closed_book" ? "Closed book" : "Open book";
  const set = mode === "closed_book" ? "eligible stores across San Francisco" : "the listed stores";
  const referenceText = reference
    ? `The earliest finish using ${set} is ${time(reference.finish)} (solid gold).`
    : "The search found no feasible reference plan.";
  const geometry = routedHops[0] === 0 ? "Lines connect stops in visit order. "
    : `Street or rail paths are available for ${routedHops[0]} of ${routedHops[1]} legs across the run. `;
  const day = task.id.replace(/^v[^-]+-/, "");
  return `${condition}, ${day}. ${referenceText} ${geometry}The clock includes walking, scheduled transit, waits and time at each store.`;
}

export function sequenceItems(task, plan) {
  if (!plan || !plan.stops.length) return "";
  const row = (name, label) => `<li><span>${escape(name)}</span><span class="stop-clock">${escape(label)}</span></li>`;
  const rows = [row(task.start.label, `Depart ${time(task.start.depart)}`)];
  for (const stop of plan.stops) {
    const timing = stop.arrive == null ? "No replay time"
      : stop.done == null ? `Arrive ${time(stop.arrive)}` : `${time(stop.arrive)} to ${time(stop.done)}`;
    const outcome = stop.failed ? ` · ${verdictInfo(stop.failed).label}` : "";
    rows.push(row(stop.name, timing + outcome));
  }
  if (task.end && plan.end_arrive != null) rows.push(row(task.end.label, `Arrive ${time(plan.end_arrive)}`));
  return rows.join("");
}

export function legendItem(sample, name, outcome) {
  return `<li>${sample}<span>${escape(name)}<small>${escape(outcome)}</small></span></li>`;
}

export function renderFigure1(template, bundle) {
  const { meta, tasks, plans } = bundle;
  const task = tasks.find((t) => t.id === meta.hero_task) ?? tasks[0];
  const entry = plans[task.id];
  const reference = entry.optimal;
  const modelPlans = entry.plans.filter((p) => p.mode === "open_book" && !p.baseline);
  const legends = reference ? [legendItem(lineSample(referenceColor, []), "Optimal plan", time(reference.finish))] : [];
  const details = (name, plan, outcome, open = false) => {
    const sequence = sequenceItems(task, plan);
    return `<details class="series-sequence"${open ? " open" : ""}><summary>${escape(name)} · ${escape(outcome)}</summary>${sequence
      ? `<ol class="stop-sequence">${sequence}</ol>` : "<p>No proposed stops in this record.</p>"}</details>`;
  };
  const sequences = reference ? [details("Optimal plan", reference, time(reference.finish), true)] : [];
  for (const p of modelPlans) {
    const name = modelName(p.model);
    const label = p.kind === "feasible" ? `Verified · ${time(p.finish)}` : verdictInfo(p.kind).label;
    const sample = p.path?.length > 1 ? lineSample(modelColor(p.model, meta.models), modelDash(p.model, meta.models))
      : '<span class="no-trace" aria-label="No mapped route">∅</span>';
    legends.push(legendItem(sample, name, label));
    sequences.push(details(name, p, label));
  }
  const options = ["easy", "medium", "hard"].map((tier) => {
    const days = tasks.filter((t) => t.tier === tier).sort((a, b) => a.id.localeCompare(b.id));
    const rows = days.map((t) => {
      const id = t.id.replace(meta.benchmark_version + "-", "");
      return `<option value="${escape(t.id)}"${t.id === task.id ? " selected" : ""}>${escape(id)} · ${escape(t.weekday.slice(0, 3))} · ${t.errands.length} errands${t.infeasible ? " · impossible" : ""}</option>`;
    });
    return `<optgroup label="${tier[0].toUpperCase() + tier.slice(1)}">${rows.join("")}</optgroup>`;
  });
  const values = {
    MAP_ALT: escape(`Map of ${task.id}, starting at ${task.start.label}${task.end ? ` with a meeting at ${task.end.label}` : ""}. Each line joins the stops of one itinerary. Stop sequences follow the caption.`),
    TASK_OPTIONS: options.join(""),
    STATIC_LEGEND: legends.join(""),
    DEFAULT_CAPTION: escape(routeCaption(task, "open_book", reference, meta.routed_hops)),
    DEFAULT_FINDING: task.infeasible
      ? `${modelPlans.filter(p => p.kind === "declined").length} of ${modelPlans.length} models identified this day as impossible.`
      : `${modelPlans.filter(p => p.kind === "feasible").length} of ${modelPlans.length} model answers completed this day within all constraints.`,
    DEFAULT_SEQUENCE: sequences.join("") || "<p>No timed stops for this task.</p>",
  };
  return template.replace(/@@([A-Z_]+)@@/g, (token, key) => values[key] ?? token);
}
