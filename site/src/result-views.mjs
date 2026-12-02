import { VERDICTS, verdictInfo } from "./verdicts.mjs";

export const TIER_NAMES = ["all", "easy", "medium", "hard"];
const modeNames = { open_book: "Open book", closed_book: "Closed book" };
const escape = text => String(text).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const percent = v => (v * 100).toFixed(1) + "%";
const interval = ci => ci ? `${percent(ci[0])}–${percent(ci[1])}` : "—";
const money = v => v == null ? "—" : v === 0 ? "$0" : "$" + v.toFixed(3);
const count = (k,n) => n ? `${k}/${n}` : "—";
const list = values => new Intl.ListFormat("en", { style: "long", type: "conjunction" }).format(values);
const scope = (mode,tier) => modeNames[mode] + " · " + (tier === "all" ? "all tiers" : tier + " tier");
const rateOrder = (a,b) => b.k * a.n - a.k * b.n
  || (a.medianGap ?? Infinity) - (b.medianGap ?? Infinity)
  || a.impossible * b.n - b.impossible * a.n
  || (a.planned ? a.absent/a.planned : Infinity) - (b.planned ? b.absent/b.planned : Infinity)
  || a.name.localeCompare(b.name);

function table(label, headers, rows, caption = "") {
  return `<div class="paper-table-scroll" role="region" tabindex="0" aria-label="${escape(label)}">
    <table class="paper-table"><caption>${caption || escape(label)}</caption><thead><tr>${headers.map(h => `<th scope="col">${escape(h)}</th>`).join("")}</tr></thead>
    ${rows}</table></div>`;
}
function row(name, values) {
  return `<tr><th scope="row">${name}</th>${values.map(v => `<td>${v}</td>`).join("")}</tr>`;
}
function numberTitle(id, label, text) {
  return `<a class="result-anchor" href="#${id}">${label}.</a> ${text}`;
}

function plotMark(r, y, closed) {
  if (!r?.ci || !r.n) return "";
  const x = percent(r.k / r.n), lo = percent(r.ci[0]), hi = percent(r.ci[1]);
  return `<g class="${closed ? "closed-mark" : "open-mark"}">
    <line x1="${lo}" x2="${hi}" y1="${y}" y2="${y}"/><line x1="${lo}" x2="${lo}" y1="${y-3}" y2="${y+3}"/>
    <line x1="${hi}" x2="${hi}" y1="${y-3}" y2="${y+3}"/>
    ${closed ? `<rect x="${x}" y="${y-3}" width="6" height="6" transform="translate(-3 0)"/>` : `<circle cx="${x}" cy="${y}" r="3.5"/>`}
    </g>`;
}

function figureTwo(view) {
  const models = view.open_book.filter(r => !r.baseline).sort(rateOrder);
  const closed = new Map(view.closed_book.filter(r => !r.baseline).map(r => [r.id,r]));
  const n = view.days.length;
  const title = numberTitle("fig-2","Figure 2","Verified completions with and without a store list.");
  const svgRows = models.map(r => {
    const c = closed.get(r.id);
    return `<div class="completion-row"><span class="completion-model">${escape(r.name)}</span>
      <svg class="completion-plot" width="100%" height="32" aria-hidden="true">
        <line class="axis-line" x1="0%" x2="100%" y1="16" y2="16"/>
        ${plotMark(r,11,false)}${plotMark(c,22,true)}</svg>
      <span class="completion-value">${count(r.k,r.n)}</span><span class="completion-value">${c ? count(c.k,c.n) : "—"}</span></div>`;
  }).join("");
  const dataRows = models.map(r => {
    const c = closed.get(r.id);
    return row(escape(r.name), [count(r.k,r.n), interval(r.ci), c ? count(c.k,c.n) : "—", interval(c?.ci)]);
  }).join("");
  return `<figure id="fig-2" class="result-figure">
    <div class="completion-chart" aria-hidden="true"><div class="completion-row completion-head">
      <span>Model</span><span class="axis-labels"><span>0</span><span>${n} days</span></span>
      <span><i class="key-open"></i>Open</span><span><i class="key-closed"></i>Closed</span></div>${svgRows}</div>
    <figcaption>${title} Points give the number of verified days. Whiskers show 95% Wilson score intervals computed from each count, on the same scale. The intervals treat feasible days as binomial trials. Each model saw the same days in both conditions.</figcaption>
    <details data-disclosure="completion-data"><summary>Figure 2 data table</summary>
      ${table("Verified days and 95% Wilson intervals",["Model","Open k/n","Open 95% interval","Closed k/n","Closed 95% interval"],"<tbody>"+dataRows+"</tbody>")}
    </details></figure>`;
}

function primaryTable(view, mode, tier, id = "table-1") {
  const models = view[mode].filter(r => !r.baseline).sort(rateOrder);
  const baselines = view[mode].filter(r => r.baseline);
  const greedy = baselines.find(r => r.id === "greedy");
  const below = greedy ? models.filter(r => r.k * greedy.n < greedy.k * r.n) : [];
  function scoreRow(r, rank) {
    const gap = r.medianGap == null ? "— (n = 0)" : `${r.medianGap >= 0 ? "+" : ""}${percent(r.medianGap)} (n = ${r.gapCount})`;
    return row(escape(r.name), [rank || "—", `${count(r.k,r.n)}${r.n ? ` (${percent(r.k/r.n)})` : ""}`, interval(r.ci),
      gap, money(r.costPerTask), money(r.costPerVerified)]);
  }
  const body = models.map(r => {
    const rank = 1 + models.filter(other => other.k * r.n > r.k * other.n).length;
    return scoreRow(r,rank);
  }).join("");
  const greedyNote = greedy ? (below.length
    ? `${list(below.map(r => escape(r.name)))} verified fewer days than greedy (${count(greedy.k,greedy.n)}).`
    : `No model scored below greedy (${count(greedy.k,greedy.n)}).`)
    : "Greedy and random ran only with listed stores.";
  return `<section id="${id}" class="result-table-block">
    ${table("Primary results", ["Model","Rank","Verified k/n","95% Wilson CI","Median gap to optimal","USD/task","USD/verified"],
      "<tbody>"+body+"</tbody>"+(baselines.length ? '<tbody class="reference-rows">'+baselines.map(r => scoreRow(r,0)).join("")+"</tbody>" : ""),
      numberTitle(id,"Table 1","Primary results.")+` <span class="result-scope">${scope(mode,tier)}</span>`)}
    <p class="result-note">${greedyNote} ${greedy ? "Greedy uses router travel times to choose its next stop. " : ""}Equal verification rates share a rank. The gap is extra duration relative to the fastest eligible itinerary, among verified completions. We computed both cost columns from unrounded charges across all attempts in this selection, including impossible days and repair calls. A dash indicates an undefined value.</p>
  </section>`;
}

const errorColumns = [
  ["impossible","n","Impossible plan"], ["unverified","n","Unverified"],
  ["absent","planned","Store not found"], ["wrong","planned","Wrong address"],
  ["invalid","total","Invalid response"], ["detected","infeasible","Detects infeasible"],
];
function errorTable(view, mode, tier, id = "table-2") {
  const models = view[mode].filter(r => !r.baseline).sort(rateOrder);
  const visible = errorColumns.filter(([key]) => models.some(r => r[key] > 0));
  const omitted = errorColumns.filter(col => !visible.includes(col)).map(col => col[2].toLowerCase());
  const body = models.map(r => row(escape(r.name), visible.map(([key, denominator]) => count(r[key],r[denominator])))).join("");
  return `<section id="${id}" class="result-table-block">
    ${table("Error taxonomy", ["Model",...visible.map(c => c[2])], "<tbody>"+body+"</tbody>",
      numberTitle(id,"Table 2","Error taxonomy.")+` <span class="result-scope">${scope(mode,tier)}</span>`)}
    <p class="result-note">Impossible and unverified use feasible days. Store flags use proposed itineraries and can overlap. Invalid responses use all attempts. Detection counts correct impossible calls out of impossible days. ${omitted.length ? `All selected models recorded zero for ${list(omitted)}.` : ""}</p>
  </section>`;
}

function figureThree(view, mode, tier, id = "fig-3") {
  const rows = view[mode].filter(r => !r.baseline).sort(rateOrder);
  const days = view.days;
  const seen = VERDICTS.filter(v => rows.some(r => r.marks.includes(v.key)));
  const cases = rows.map(r => {
    const cells = r.marks.map((key,i) => {
      const v = verdictInfo(key);
      return `<svg class="outcome-${escape(key)}" x="${100*i/days.length}%" width="${100/days.length}%" height="22"><rect width="90%" height="20" y="1"/><text x="45%" y="15" text-anchor="middle">${v.mark}</text></svg>`;
    }).join("");
    const counts = seen.map(v => [v.label,r.marks.filter(key => key === v.key).length]).filter(([,k]) => k);
    const breakdown = counts.map(([label,k]) => `<div><dt>${label}</dt><dd>${count(k,r.n)}</dd></div>`).join("");
    return `<details class="outcome-model" data-disclosure="model-${escape(r.id)}"><summary>
      <span>${escape(r.name)}</span>
      <svg role="img" aria-label="Outcome strip, ${r.k} of ${r.n} verified" class="day-marks" width="100%" height="22" style="max-width:${days.length*21}px">${cells}</svg>
      <span class="strip-score">${count(r.k,r.n)}</span></summary><dl class="outcome-counts">${breakdown}</dl></details>`;
  }).join("");
  const legend = seen.map(v => `<li><b aria-hidden="true">${v.mark}</b>${v.label}</li>`).join("");
  const dataBody = days.map((d,i) => row(escape(d.short), rows.map(r => {
    const hash = new URLSearchParams({task:d.short,mode,model:r.id,tier});
    return `<a href="#${escape(hash.toString())}">${escape(verdictInfo(r.marks[i]).label)}</a>`;
  }))).join("");
  return `<figure id="${id}" class="result-figure">
    <div class="outcome-strip">${cases}</div><ul class="outcome-legend">${legend}</ul>
    <figcaption>${numberTitle(id,"Figure 3","One verdict per feasible day.")} <span class="result-scope">${scope(mode,tier)}</span> All rows follow task ID order within each tier, from easy to hard. Select a model for its counts.</figcaption>
    <details data-disclosure="day-data"><summary>Figure 3 data table and replay links</summary>
    ${table("Per-day verdicts", ["Errand day",...rows.map(r => r.name)], "<tbody>"+dataBody+"</tbody>")}
    </details></figure>`;
}

export function renderResults(view, mode, tier) {
  return figureTwo(view) + primaryTable(view,mode,tier) + errorTable(view,mode,tier) + figureThree(view,mode,tier);
}

export function renderStaticClosedResults(view) {
  return primaryTable(view, "closed_book", "all", "closed-table-1")
    + errorTable(view, "closed_book", "all", "closed-table-2")
    + figureThree(view, "closed_book", "all", "closed-fig-3");
}
