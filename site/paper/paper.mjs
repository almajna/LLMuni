import { readFileSync } from "node:fs";
import { buildResults } from "./results.mjs";
import { renderFigure1 } from "./figure1.mjs";
import { modelName } from "../src/models.mjs";
import { verdictInfo } from "../src/verdicts.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const json = (path) => JSON.parse(read(path));
const data = (name) => json("../public/data/" + name + ".json");
const esc = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const commit = "320b149c9a7aaee5d6a8cacee3b06656b6d031f3";
const repo = "https://github.com/almajna/LLMuni";
const blob = repo + "/blob/" + commit;
const tree = repo + "/tree/" + commit;
const home = "https://llmuni.vercel.app/";
const author = "Amr Almajnouni";
const date = "2026-09-26";
const title = "Can LLMs ride Muni?";
const description =
  "A timetable-grounded benchmark of LLM itinerary planning in San Francisco. Inspect the plans, store matches and grades for seven models on 30 errand days.";
const names = new Intl.ListFormat("en");

function metadata(version) {
  const article = {
    "@type": "ScholarlyArticle",
    "@id": home + "#paper",
    headline: title,
    description,
    url: home,
    datePublished: date,
    version,
    author: { "@type": "Person", name: author },
    isBasedOn: { "@id": home + "#dataset" },
    image: home + "og.png",
    inLanguage: "en",
  };
  const dataset = {
    "@type": "Dataset",
    "@id": home + "#dataset",
    name: "LLMuni " + version + " benchmark results",
    description,
    version,
    url: tree + "/results",
    creator: article.author,
    temporalCoverage: "2026-10-05/2026-10-11",
    spatialCoverage: "San Francisco, California",
    distribution: {
      "@type": "DataDownload",
      contentUrl: home + "data/results.json",
      encodingFormat: "application/json",
    },
  };
  const meta = (attr, records) =>
    Object.entries(records)
      .map(
        ([k, v]) => "<meta " + attr + '="' + k + '" content="' + esc(v) + '">',
      )
      .join("\n");
  return (
    '<link rel="canonical" href="' +
    home +
    '">\n' +
    meta("name", {
      description,
      author,
      "theme-color": "#0a0a0a",
      citation_title: title,
      citation_author: author,
      citation_publication_date: date.replaceAll("-", "/"),
      citation_public_url: home,
      "twitter:card": "summary_large_image",
      "twitter:title": title,
      "twitter:description": description,
      "twitter:image": home + "og.png",
      "twitter:image:alt":
        "LLMuni paper title, verified completion counts and San Francisco itinerary map.",
    }) +
    "\n" +
    meta("property", {
      "og:type": "article",
      "og:locale": "en_US",
      "og:site_name": "LLMuni",
      "og:url": home,
      "og:title": title,
      "og:description": description,
      "og:image": home + "og.png",
      "og:image:type": "image/png",
      "og:image:width": 1200,
      "og:image:height": 630,
      "og:image:alt":
        "LLMuni paper title, verified completion counts and San Francisco itinerary map.",
    }) +
    '\n<script type="application/ld+json">' +
    JSON.stringify({
      "@context": "https://schema.org",
      "@graph": [article, dataset],
    }) +
    "</script>"
  );
}

function table(label, headings, rows, numeric = []) {
  return (
    '<div class="data-region" role="region" tabindex="0" aria-label="' +
    esc(label) +
    '"><table><caption>' +
    label +
    "</caption><thead><tr>" +
    headings
      .map(
        (h, i) =>
          '<th scope="col"' +
          (numeric.includes(i) ? ' class="number"' : "") +
          ">" +
          h +
          "</th>",
      )
      .join("") +
    "</tr></thead><tbody>" +
    rows
      .map(
        (row) =>
          '<tr><th scope="row">' +
          row[0] +
          "</th>" +
          row
            .slice(1)
            .map(
              (v, i) =>
                "<td" +
                (numeric.includes(i + 1) ? ' class="number"' : "") +
                ">" +
                v +
                "</td>",
            )
            .join("") +
          "</tr>",
      )
      .join("") +
    "</tbody></table></div>"
  );
}

function cases(version) {
  const selections = [
    ["easy-005", "anthropic/claude-fable-5.1"],
    ["medium-005", "openai/gpt-6-astra"],
    ["hard-048", "x-ai/grok-4.7"],
  ];
  return selections
    .map(([id, model]) => {
      const record = data("evidence/" + version + "-" + id).find(
        (r) => r.model === model && r.mode === "closed_book",
      );
      const answer = JSON.parse(
        record.answer.replace(/^```(?:json)?\s*|\s*```$/g, ""),
      );
      const stop = answer.stops.find((s) =>
        record.detail.includes(s.store_name),
      );
      if (!stop)
        throw new Error(
          "No matching excerpt in " + record.source + " " + record.detail,
        );
      const prompt =
        record.prompt.match(
          /(?:Today I need to|I need to|I have to)[^.?!]+[.?!]/,
        )?.[0] ?? record.prompt.split(". ")[0] + ".";
      const link =
        "#task=" +
        id +
        "&amp;mode=closed_book&amp;model=" +
        encodeURIComponent(model);
      return (
        '<article class="case-study"><h4>' +
        esc(modelName(model)) +
        " · " +
        id +
        "</h4><dl><dt>Prompt</dt><dd>“" +
        esc(prompt) +
        "”</dd><dt>Answer</dt><dd><code>" +
        esc(stop.store_name) +
        "</code> · <code>" +
        esc(stop.address) +
        "</code></dd><dt>Grader</dt><dd>" +
        esc(verdictInfo(record.verdict).label) +
        " · " +
        esc(record.detail) +
        '</dd></dl><p><a href="' +
        blob +
        "/" +
        record.source +
        '">Saved run</a> · <a href="' +
        link +
        '">Inspect replay</a></p></article>'
      );
    })
    .join("");
}

function reproducibility(meta, manifest, todo) {
  const sources = manifest.sources;
  const snapshots = [sources.gtfs_muni, sources.gtfs_bart].map((s) => [
    s.label + " GTFS",
    s.downloaded_at.slice(0, 10),
    s.service_date_range.join(" to "),
  ]);
  snapshots.push(
    [
      "OpenStreetMap",
      sources.osm.snapshot_timestamp.slice(0, 10),
      "San Francisco extract",
    ],
    [
      "SF business registry",
      meta.registry_date,
      "Active registered business locations",
    ],
  );
  return (
    "<p>The benchmark report and cached final answers were committed on <time>" +
    date +
    "</time>. The reference week ran from " +
    manifest.reference_week.start +
    " to " +
    manifest.reference_week.end +
    '. <a href="' +
    blob +
    '/reports/MORNING.md">Run report</a>.</p><h3>Models and sampling</h3>' +
    table(
      "Requested OpenRouter endpoints",
      ["Model", "Exact model slug"],
      meta.models.map((id) => [
        esc(modelName(id)),
        "<code>" + esc(id) + "</code>",
      ]),
    ) +
    '<p>One answer per task and condition. Temperature was left at the provider default. The output limit was 8,000 tokens per call including reasoning, with medium reasoning effort where supported. The task-generation seed was 20261005. The evaluator allowed one format repair. The saved records contain the exact messages. <a href="' +
    blob +
    '/config.yaml">Configuration</a> · <a href="' +
    tree +
    '/src/llmuni/eval">Evaluator source</a>.</p>' +
    todo("Confirm a standalone prompt-template version, if one was assigned.") +
    '<h3 id="snapshots">Data snapshots</h3>' +
    table(
      "Source snapshots and service windows",
      ["Source", "Snapshot / retrieval", "Coverage"],
      snapshots,
    ) +
    '<p>The data manifest lists original source URLs and SHA-256 checksums. The repository code is distributed under the MIT licence. <a href="' +
    blob +
    '/data/MANIFEST.json">Data manifest</a> · <a href="' +
    blob +
    '/LICENSE">Code licence</a>.</p>' +
    todo("Document the redistribution terms for each bundled source dataset.") +
    '<h3>Dataset schema</h3><p><code>results.json</code> contains the benchmark metadata, per-model summaries keyed by condition, per-tier summaries and baselines. Each line in <code>grades.jsonl</code> records a task, model, condition, feasibility target, verdict, store flags, finish-time gap and spend. Raw answer records preserve the prompts, model response and usage. <a href="' +
    blob +
    '/results/results.json">Summary</a> · <a href="' +
    blob +
    '/results/grades.jsonl">Grades</a> · <a href="' +
    tree +
    '/results/answers">Answer records</a>.</p>' +
    "<h3>Rebuild from the saved answers</h3><pre><code>git clone " +
    repo +
    ".git\ncd LLMuni\ngit checkout " +
    commit +
    '\nmake setup\nmake data tasks oracle\nmake results site-data</code></pre><p>The build uses uv and Java 21 for R5. Check downloaded files against the manifest before rebuilding the matrices. Feed publishers replace files at their original URLs. The grading step reuses the saved model answers. <a href="' +
    blob +
    '/Makefile">Makefile</a> · <a href="' +
    blob +
    '/docs/methods.md">Method and assumptions</a>.</p>'
  );
}

export function renderPaper(template, dev = false) {
  const meta = data("meta"),
    tasks = data("tasks");
  const bundle = { meta, tasks, plans: data("plans") };
  const { html, keyResults: k, variants } = buildResults();
  const todo = (s) =>
    dev ? '<span class="dev-todo">TODO(author): ' + esc(s) + "</span>" : "";
  const m = k.open,
    c = k.closed,
    l = k.leaderCount,
    n = k.feasibleDays,
    leaders = names.format(k.leaders);
  const astra = variants.all.open_book.find(
    (r) => r.id === "openai/gpt-6-astra",
  );
  const grok = variants.all.open_book.find((r) => r.id === "x-ai/grok-4.7");
  const toc = [
    ["abstract", "Abstract"],
    ["key-results", "Key results"],
    ["fig-1", "Figure 1 · Route replay"],
    ["introduction", "1 Introduction"],
    ["benchmark", "2 Benchmark"],
    ["method", "3 Method"],
    ["results", "4 Results"],
    ["analysis", "5 Analysis"],
    ["limitations", "6 Limitations"],
    ["reproducibility", "7 Reproducibility"],
    ["citation", "8 Citation"],
    ["appendix", "A Task index"],
  ];
  const abstract =
    "We evaluated how well language models can plan a day of errands in San Francisco using Muni, BART and walking. Seven models each answered the same 30 tasks under two conditions, producing " +
    meta.models.length * tasks.length * 2 +
    " answers. In open book, candidates and their opening hours were supplied. In closed book, each model supplied store names and addresses. We replayed visits against scheduled travel times, service durations, store hours and deadlines, and compared successful plans with an exact optimum under the same travel model. The solver found " +
    n +
    " feasible days. In open book, " +
    leaders +
    " tied at " +
    l +
    "/" +
    n +
    " verified completions. Across all models the grader verified " +
    m.passed +
    "/" +
    m.total +
    " open-book answers and " +
    c.passed +
    "/" +
    c.total +
    " closed-book answers on feasible days. For " +
    c.unverified +
    "/" +
    c.total +
    " closed-book answers, store or hours records were insufficient to establish a verdict. These counts reflect both itinerary quality and the grader’s coverage of named stores. Only one answer was sampled for each model, task and condition, and all days came from a single service week.";
  const values = {
    AUTHOR: author,
    DATE: date,
    VERSION: meta.benchmark_version,
    AFFILIATION: todo("Add an affiliation if desired."),
    DOI: todo("Add a DOI if one is registered."),
    TREE: tree,
    BLOB: blob,
    SHORT_SHA: commit.slice(0, 7),
    SHORT_SNAPSHOTS:
      "GTFS 2026-09-25 · OSM " +
      meta.osm_date +
      " · registry " +
      meta.registry_date,
    OSM: meta.osm_date,
    METADATA: metadata(meta.benchmark_version),
    TOC:
      '<nav aria-label="On this page">' +
      toc
        .map(([id, label]) => '<a href="#' + id + '">' + label + "</a>")
        .join("") +
      "</nav>",
    ABSTRACT: "<p>" + abstract + "</p>",
    KEY_RESULTS:
      '<dl class="key-grid"><div><dt>Open book · joint highest</dt><dd>' +
      l +
      "/" +
      n +
      "<p>" +
      leaders +
      " each completed the same number of feasible days.</p></dd></div><div><dt>Closed book · verified</dt><dd>" +
      c.passed +
      "/" +
      c.total +
      "<p>The grader could not resolve " +
      c.unverified +
      "/" +
      c.total +
      " answers with the available records.</p></dd></div></dl>",
    FIGURE1: renderFigure1(read("./figure1.html"), bundle),
    RESULTS: html,
    DIALOGS: read("./dialogs.html").replace(
      "@@RECORDS@@",
      tree + "/results/answers",
    ),
    VALIDATION: [
      "Exact optimal finish|230",
      "Verified, different finish|12",
      "Infeasible|22",
      "Unverified|6",
    ]
      .map((s) => s.split("|"))
      .map(
        ([v, n]) =>
          '<tr><th scope="row">' +
          v +
          '</th><td class="number">' +
          n +
          "</td></tr>",
      )
      .join(""),
    GAP_ANALYSIS:
      "The grader verified " +
      m.passed +
      " of " +
      m.total +
      " open-book plans and " +
      c.passed +
      " of " +
      c.total +
      " closed-book plans on feasible days. In closed book, " +
      c.unverified +
      " of " +
      c.total +
      " answers remained unverified. A missing record or unknown opening time leaves the proposed trip unresolved.",
    CASES: cases(meta.benchmark_version),
    COST_ANALYSIS:
      leaders +
      " each verified " +
      l +
      "/" +
      n +
      " days. Their open-book spend per attempted task was $" +
      astra.costPerTask.toFixed(3) +
      " and $" +
      grok.costPerTask.toFixed(3) +
      ", respectively. GPT-6 Astra’s recorded total of $" +
      astra.cost.toFixed(4) +
      " over " +
      astra.total +
      " tasks rounds directly to $" +
      astra.costPerTask.toFixed(3) +
      ' per task. The earlier README rounded an intermediate value and displayed $0.069. <a href="#table-1">Table 1</a> divides each model’s total spend by its verified completions to show cost per success.',
    REPRO: reproducibility(meta, json("../../data/MANIFEST.json"), todo),
    BIBTEX: esc(
      "@misc{almajnouni2026llmuni,\n  author = {Amr Almajnouni},\n  title = {{Can LLMs ride Muni?}},\n  year = {2026},\n  version = {" +
        meta.benchmark_version +
        "},\n  url = {" +
        home +
        "}\n}",
    ),
    TASKS: table(
      "Evaluation tasks in the final run",
      ["Task ID", "Tier", "Service day", "Errands"],
      tasks
        .slice()
        .sort(
          (a, b) =>
            ["easy", "medium", "hard"].indexOf(a.tier) -
              ["easy", "medium", "hard"].indexOf(b.tier) ||
            a.id.localeCompare(b.id),
        )
        .map((t) => [
          '<a href="#task=' + t.id + '">' + t.id + "</a>",
          t.tier,
          t.weekday + " · " + t.date,
          t.errands.length,
        ]),
      [3],
    ),
  };
  return template.replace(/@@([A-Z0-9_]+)@@/g, (_, key) => {
    if (!(key in values)) throw new Error("Missing paper field " + key);
    return values[key];
  });
}
