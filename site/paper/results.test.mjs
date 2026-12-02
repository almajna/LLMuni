import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { wilson, summarize } from "./metrics.mjs";
import { buildResults } from "./results.mjs";
import { renderResults } from "../src/result-views.mjs";
import { verdictInfo } from "../src/verdicts.mjs";

test("Wilson intervals for 26/27, the boundary cases, and an empty denominator", () => {
  const [lo, hi] = wilson(26, 27);
  assert.ok(Math.abs(lo - .8171653406642415) < 1e-10);
  assert.ok(Math.abs(hi - .9934318540192149) < 1e-10);
  assert.equal(wilson(0,27)[0], 0);
  assert.equal(wilson(27,27)[1], 1);
  assert.equal(wilson(0,0), null);
  assert.throws(() => wilson(3,2), RangeError);
});

test("cost per verified completion includes unsuccessful and impossible tasks", () => {
  const rows = [
    {task_feasible:true, status:"feasible", cost_usd:.02, optimality_gap:.15},
    {task_feasible:true, status:"invalid_json", cost_usd:.04},
    {task_feasible:false, status:"declined", cost_usd:.03, correct_infeasible_call:true},
  ];
  assert.ok(Math.abs(summarize(rows).costPerTask - .03) < 1e-12);
  assert.ok(Math.abs(summarize(rows).costPerVerified - .09) < 1e-12);
  assert.equal(summarize(rows.slice(1)).costPerVerified, null);
});

test("every results variant renders the exact counts, rates, intervals, ranks, costs, gaps and task outcomes", () => {
  const raw = readFileSync(new URL("../../results/grades.jsonl",import.meta.url),"utf8").trim().split(/\r?\n/).map(line => JSON.parse(line));
  const release = JSON.parse(readFileSync(new URL("../../results/results.json",import.meta.url),"utf8"));
  const { html, keyResults, variants } = buildResults();
  const money = n => n == null ? "—" : n === 0 ? "$0" : "$"+n.toFixed(3);
  const pct = n => (n*100).toFixed(1)+"%";
  const ratio = (k,n) => n ? k+"/"+n : "—";
  function rowsIn(section) {
    return [...section.matchAll(/<tbody[^>]*>([\s\S]*?)<\/tbody>/g)].flatMap(([,tbody]) =>
      [...tbody.matchAll(/<tr>(.*?)<\/tr>/gs)].map(([,tr]) =>
        [...tr.matchAll(/<t[dh](?: [^>]*)?>(.*?)<\/t[dh]>/gs)].map(([,v]) => v.replace(/<[^>]+>/g,""))));
  }
  const eligible = raw.filter(g => !g.baseline && g.task_feasible);
  for (const [name,mode] of [["open","open_book"],["closed","closed_book"]]) {
    const batch = eligible.filter(g => g.mode === mode);
    assert.equal(keyResults[name].total, batch.length);
    assert.equal(keyResults[name].passed, batch.filter(g => g.status==="feasible").length);
    assert.equal(keyResults[name].unverified, batch.filter(g => g.status==="unverifiable").length);
  }
  assert.ok(html.includes(renderResults(variants.all,"open_book","all")), "default results are static HTML");
  for (const id of ["fig-2", "closed-table-1", "closed-table-2", "closed-fig-3"]) {
    assert.equal(html.split('id="' + id + '"').length - 1, 1);
  }
  for (const [tier,v] of Object.entries(variants)) for (const mode of ["open_book","closed_book"]) {
    const rendered = renderResults(v,mode,tier);
    const t1 = rowsIn(rendered.split('id="table-1"')[1].split('id="table-2"')[0]);
    const taxonomy = rendered.split('id="table-2"')[1].split('id="fig-3"')[0];
    const t2 = rowsIn(taxonomy);
    const visible = [...taxonomy.matchAll(/<th scope="col">([^<]*)<\/th>/g)].slice(1).map(m=>m[1]);
    const stripData = rowsIn(rendered.split('id="fig-3"')[1]);
    const figs = rowsIn(rendered.split('id="table-1"')[0]);
    for (const r of v[mode]) {
      const g = raw.filter(g => g.model===r.id && g.mode===mode && (tier==="all" || g.tier===tier));
      const f = g.filter(g=>g.task_feasible), k = f.filter(g=>g.status==="feasible").length;
      const agg = r.baseline ? release.baselines[r.id] : release.per_model[r.id][mode];
      const facts = tier==="all" ? agg : agg.by_tier[tier];
      const spend = g.reduce((n,g)=>n+g.cost_usd,0);
      const gaps = f.filter(g=>g.status==="feasible" && g.optimality_gap!=null).map(g=>g.optimality_gap).sort((a,b)=>a-b);
      const median = gaps.length ? (gaps[Math.floor((gaps.length-1)/2)] + gaps[Math.floor(gaps.length/2)])/2 : null;
      assert.ok(median===null ? facts.median_gap===null : Math.abs(median-facts.median_gap)<=.0000500001);
      const rank = r.baseline ? "—" : String(1 + v[mode].filter(o=>!o.baseline && o.k*f.length>k*o.n).length);
      const values = t1.find(cells=>cells[0]===r.name)?.slice(1);
      assert.deepEqual(values, [rank, ratio(k,f.length)+" ("+pct(k/f.length)+")",wilson(k,f.length).map(pct).join("–"),
        median == null ? "— (n = 0)" : (median>=0?"+":"")+pct(median)+" (n = "+gaps.length+")",money(spend/g.length),money(k?spend/k:null)]);
      if (r.baseline) continue;
      const proposed = g.filter(g=>g.claimed_feasible===true);
      const impossible = g.filter(g=>!g.task_feasible);
      const expected = {
        "Impossible plan": ratio(f.filter(x=>["infeasible","hallucinated","wrong_address"].includes(x.status)).length,f.length),
        "Unverified": ratio(f.filter(x=>x.status==="unverifiable").length,f.length),
        "Store not found": ratio(proposed.filter(x=>x.hallucinated_store).length,proposed.length),
        "Wrong address": ratio(proposed.filter(x=>x.wrong_address).length,proposed.length),
        "Invalid response": ratio(g.filter(x=>["invalid_json","invalid_plan"].includes(x.status)).length,g.length),
        "Detects infeasible": ratio(impossible.filter(x=>x.correct_infeasible_call===true).length,impossible.length),
      };
      assert.deepEqual(t2.find(cells=>cells[0]===r.name).slice(1), visible.map(col=>expected[col]));
      for (const [col,value] of Object.entries(expected)) if (!visible.includes(col)) assert.ok(value==="—" || value.startsWith("0/"));
      const idx = mode==="open_book"?1:3, figRow=figs.find(cells=>cells[0]===r.name);
      assert.equal(figRow[idx], ratio(k,f.length));
      assert.equal(figRow[idx + 1], wilson(k,f.length).map(pct).join("–"));
      const modelIndex = t2.findIndex(cells=>cells[0]===r.name) + 1;
      for (const [i,day] of v.days.entries()) {
        const grade = f.find(g=>g.task_id===day.id);
        const kind = grade.status==="infeasible" ? grade.failure?.split(":")[0] || "infeasible" : grade.status;
        const verdict = verdictInfo(kind);
        assert.equal(r.marks[i],verdict.key);
        assert.equal(stripData[i][0],day.short);
        assert.equal(stripData[i][modelIndex],verdict.label);
      }
    }
  }
});

test("README ranks, counts, median gaps and displayed prices agree with Table 1", () => {
  const markdown = readFileSync(new URL("../../README.md", import.meta.url),"utf8");
  const section = markdown.split("<!-- leaderboard:start -->")[1].split("<!-- leaderboard:end -->")[0];
  const { variants } = buildResults();
  const [open,closed] = section.split("**Closed book");
  for (const [mode, text] of [["open_book",open],["closed_book",closed]]) {
    const lines = text.split("\n").filter(line=>/^\| (?:\d+|) \|/.test(line));
    const models = variants.all[mode];
    assert.equal(lines.length,models.length);
    for (const line of lines) {
      const [rank,name,score,gap,,,,,price] = line.slice(1,-1).split("|").map(cell=>cell.trim());
      const r = models.find(r=>r.name===name);
      assert.ok(r, name);
      const higher = models.filter(o=>!o.baseline && o.k*r.n>r.k*o.n).length;
      assert.equal(rank,r.baseline ? "" : String(higher+1));
      assert.equal(score,`${r.k}/${r.n}`);
      const median = r.medianGap==null ? "—" : (r.medianGap>=0?"+":"")+(r.medianGap*100).toFixed(1)+"%";
      assert.equal(gap,median+" ("+r.gapCount+")");
      assert.equal(price,r.cost===0?"$0":"$"+r.costPerTask.toFixed(3));
    }
  }
});
