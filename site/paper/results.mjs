import { readFileSync } from "node:fs";
import { modelName } from "../src/models.mjs";
import { verdictInfo } from "../src/verdicts.mjs";
import { renderResults, renderStaticClosedResults, TIER_NAMES } from "../src/result-views.mjs";
import { summarize } from "./metrics.mjs";

const resultsRoot = new URL("../../results/", import.meta.url);
const modes = ["open_book", "closed_book"];

function verifySummary(m, summary, label) {
  function check(key, value, tolerance = 0) {
    const actual = summary[key];
    if (actual === null && value === null) return;
    if (!Number.isFinite(actual) || !Number.isFinite(value) || Math.abs(actual - value) > tolerance + 1e-10) {
      throw new Error(`${label}: aggregate ${key}=${actual}, raw grades imply ${value}`);
    }
  }
  check("tasks", m.total);
  check("cost_usd", m.cost, .00005);
  check("median_gap", m.medianGap, .00005);
  for (const [key, k, n] of [
    ["feasible_pct", m.k, m.n], ["impossible_plan_pct", m.impossible, m.n],
    ["unverifiable_pct", m.unverified, m.n], ["hallucination_pct", m.absent, m.planned],
    ["wrong_address_pct", m.wrong, m.planned], ["invalid_json_pct", m.invalidJson, m.total],
    ["correct_infeasible_pct", m.detected, m.infeasible],
  ]) check(key, n ? 100 * k / n : null, .05);
}

export function buildResults() {
  const results = JSON.parse(readFileSync(new URL("results.json", resultsRoot), "utf8"));
  const grades = readFileSync(new URL("grades.jsonl", resultsRoot), "utf8").trim().split(/\r?\n/).map(line => JSON.parse(line));
  const version = results.benchmark_version;
  const days = new Map();
  const records = new Map();
  for (const g of grades) {
    if (!modes.includes(g.mode)) continue;
    const prev = days.get(g.task_id);
    if (prev && (prev.tier !== g.tier || prev.feasible !== g.task_feasible)) throw new Error("Inconsistent task " + g.task_id);
    days.set(g.task_id, { id: g.task_id, short: g.task_id.replace(version + "-", ""), tier: g.tier, feasible: g.task_feasible });
    const key = g.mode + "/" + g.model;
    if (!records.has(key)) records.set(key, new Map());
    const group = records.get(key);
    if (group.has(g.task_id)) throw new Error("Duplicate grade for " + key + "/" + g.task_id);
    group.set(g.task_id, g);
  }
  const allDays = [...days.values()].sort((a,b) => TIER_NAMES.indexOf(a.tier) - TIER_NAMES.indexOf(b.tier) || a.id.localeCompare(b.id));
  const variants = {};
  for (const tier of TIER_NAMES) {
    const selected = allDays.filter(d => tier === "all" || d.tier === tier);
    const view = { days: selected.filter(d => d.feasible), totalDays: selected.length };
    for (const mode of modes) {
      const rows = [];
      for (const [id, source] of [...Object.entries(results.per_model), ...Object.entries(results.baselines)]) {
        const baseline = Object.hasOwn(results.baselines, id);
        const summary = baseline ? (mode === "open_book" ? source : null) : source[mode];
        if (!summary) continue;
        const group = records.get(mode + "/" + id);
        const attempts = selected.map(day => {
          const g = group?.get(day.id);
          if (!g) throw new Error(`Missing paired grade: ${id} / ${mode} / ${day.id}`);
          return g;
        });
        const m = summarize(attempts);
        verifySummary(m, tier === "all" ? summary : summary.by_tier[tier], [id,mode,tier].join("/"));
        const marks = attempts.filter(g => g.task_feasible).map(g => {
          const kind = g.status === "infeasible" ? g.failure?.split(":")[0] || "infeasible" : g.status;
          const verdict = verdictInfo(kind);
          if (verdict.mark === "?") throw new Error("Unknown outcome " + kind);
          return verdict.key;
        });
        rows.push({ id, name: modelName(id), baseline, ...m, marks });
      }
      view[mode] = rows;
    }
    variants[tier] = view;
  }
  const all = variants.all;
  const models = all.open_book.filter(r => !r.baseline);
  const closed = all.closed_book.filter(r => !r.baseline);
  const greedy = all.open_book.find(r => r.id === "greedy");
  const best = Math.max(...models.map(r => r.k));
  const totals = rows => rows.reduce((sum, r) => ({
    passed: sum.passed + r.k, total: sum.total + r.n, unverified: sum.unverified + r.unverified,
  }), { passed: 0, total: 0, unverified: 0 });
  const keyResults = {
    open: totals(models), closed: totals(closed), feasibleDays: all.days.length, leaderCount: best,
    leaders: models.filter(r => r.k === best).map(r => r.name), greedyCount: greedy?.k ?? null,
    belowGreedy: greedy ? models.filter(r => r.k < greedy.k).map(r => r.name) : [],
  };
  const payload = JSON.stringify(variants).replaceAll("<", "\\u003c");
  const html = `<section id="results" class="paper-section paper-results" aria-labelledby="results-heading">
    <h2 id="results-heading"><span class="sec-num">4</span>Results</h2>
    <p>On the same ${keyResults.feasibleDays} feasible days, the grader verified ${keyResults.open.passed}/${keyResults.open.total} open-book answers and ${keyResults.closed.passed}/${keyResults.closed.total} closed-book answers. It could not resolve ${keyResults.closed.unverified}/${keyResults.closed.total} closed-book answers.</p>
    <div class="results-toolbar" hidden><label>Difficulty <select data-results-tier aria-label="Results difficulty"><option value="all">All tiers</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label></div>
    <span class="sr-only" role="status" data-result-status></span>
    <div data-result-panels>${renderResults(all, "open_book", "all")}</div>
    <details data-static-closed><summary>Closed book results for all tiers</summary>
      ${renderStaticClosedResults(all)}
    </details>
    <script id="paper-results-data" type="application/json">${payload}</script>
  </section>`;
  return { html, keyResults, variants };
}
