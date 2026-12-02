# LLMuni paper redesign

## Interface inventory

| Existing element or action | Paper location |
| --- | --- |
| Research question, version, sample, project source | Title block, abstract, key results and §7 |
| Section navigation and skip link | Header, desktop contents, mobile contents disclosure |
| Open / closed book in three sections | One global condition control in the header |
| Day chooser, event clock, play, pause, scrub, previous / next event and speed | Figure 1 |
| 3D camera rotation, zoom, reset and flat fallback | Figure 1 plan and optional relief controls |
| Errand brief, highlighted itinerary, verdicts, mobile map link | Figure 1 and its selected stop sequence |
| Prompt, system instructions, raw answer, grader, repair note and GitHub record | Figure 1 answer inspector; §5.2 case links |
| URL state and copy-link fallback | Share in header; task and case permalinks |
| Feasibility comparison, mode and tier filtering | Figure 2 and Tables 1–2 |
| Ranking, gap, cost, impossible calls, address errors, baselines | Tables 1–2 and §3.4 definitions |
| Per-model failure strip and exact breakdown | Figure 3 and its accessible data |
| Address examples, validation check, limitations and provenance | §§3, 5, 6 and 7 |
| Downloadable JSON, methods, code and credits | Title links, §§7–8 |

## Published preview

[Open the paper](https://llmuni-preview.vercel.app/) or [inspect the recorded Thursday errand day](https://llmuni-preview.vercel.app/#task=hard-010&mode=open_book&tier=all&model=openai%2Fgpt-6-astra). The deployed output is a static Vite build. The public preview exposes the bundled benchmark data and saved answers. Research links point to the [benchmark source snapshot](https://github.com/almajna/LLMuni/tree/320b149c9a7aaee5d6a8cacee3b06656b6d031f3).

## Acceptance

| Requirement | Result | Evidence |
| --- | --- | --- |
| Title, abstract, key results, sections 1–8 and Appendix A | Pass | The static HTML includes a 162-word abstract, Git-credited byline, release date and version, snapshot dates, Code, Data and Cite. Appendix A includes 30 linked tasks. |
| Numbered results and common outcome vocabulary | Pass | Figure 1 names the current condition. Figures 2–3 and Tables 1–2 have linked captions. The replay, inspector, outcome strip and case studies use the same verdict dictionary. Table 2 distinguishes overlapping store flags from primary verdicts. |
| Statistical precision, ties and baselines | Pass | Counts accompany observed completion rates. Computed Wilson intervals are identified in Figure 2 and Table 1. Median time gaps include the number of verified plans. Greedy and random have separate rows. DeepSeek V4 Pro and Llama 4 Maverick verified fewer feasible days than greedy’s 19/27 in open book. |
| Closed-book interpretation | Pass | The grader verified 0/189 answers on feasible days and could not resolve 30/189. These counts appear together in the abstract, key results and analysis. Three case studies link prompt, proposed branch and grader finding to the saved answer. |
| Typography, colour and motion | Pass for the screen UI | Self-hosted variable Geist Sans and Geist Mono, tabular figures, the requested near-black ground, neutral keyboard focus and a single gold accent. H1 uses the requested responsive 40–48 px range. Marks differ by shape, text or dash pattern. Only the scrubber uses a gradient. Reduced-motion playback advances in discrete clock steps. |
| Replay and previous interactions | Pass | All 60 task/condition combinations were exercised, including all seven model entries. Transport, camera, selected stop sequences, evidence, saved-run link, clipboard and restored URL state were checked. [Replay checks](replay.json) and [keyboard checks](keyboard-and-fallbacks.json). |
| Global condition, tiers and readable tables | Pass | One condition control updates Figure 1, the tables and Figure 3. Figure 2 always compares both conditions. All eight tier/condition combinations are checked against the saved grades. All-tier closed results are also readable without JavaScript. |
| No-JS, no-WebGL and print | Pass in tested Chromium | The static plan, route legend, stop sequence, full paper and both conditions’ result tables are in the HTML. The live map supports flat operation without WebGL. Print uses a light plan-view SVG, including the selected task when the replay has loaded. [Fallback checks](keyboard-and-fallbacks.json) and [replay checks](replay.json). |
| Reproducibility | Pass with documented unknowns | Section 7 gives exact endpoint slugs, run-report date, service windows, seed, provider-default temperature, output limit, reasoning effort, repair policy, schema, clone/checkout/Make commands and commit-pinned links. No new model calls were made. |
| Citation, metadata and sharing | Pass for the built site and public preview assets | BibTeX copy, ScholarlyArticle and Dataset JSON-LD, citation metadata, canonical, Open Graph, Twitter, sitemap, robots, manifest, custom 404 and generated card were checked. The canonical domain points at production. Its previous social image remains accessible there pending a production release. [Preview HTTP checks](preview.json). |
| Accessibility, five widths and speed | Pass for the requested checks | axe found zero violations in the tested open, filtered closed and answer-dialog states at 390 and 1440 px. Keyboard-only operation covered skip navigation, copying, selecting plans, opening evidence, Escape and restored focus. Every tested viewport had zero horizontal page overflow. These are browser and lab checks, not a formal WCAG certification. [Browser audit](browser.json), [keyboard checks](keyboard-and-fallbacks.json), [Lighthouse](lighthouse.json). |

The public preview scored 100 in Performance, Accessibility, Best Practices and SEO. Simulated mobile 4G LCP was 0.92 seconds and CLS was 0. [Published preview Lighthouse results](lighthouse-public.json).

## Counts and costs

- Completion denominators are feasible days for each model. The headline totals exclude baselines. Of 30 evaluation days, 27 were feasible. The seven models therefore supplied 189 answers on feasible days in each condition. The grader verified 152/189 in open book and 0/189 in closed book.
- For each model, tier and condition, the build computes the two-sided Wilson score interval from the integer verified count and denominator using a standard-normal 0.975 quantile. With 26/27 the interval is 81.7%–99.3%. Intervals describe uncertainty under a binomial model. They do not measure repeated-run variation or establish pairwise superiority.
- Cost per task divides spend across all attempts, including impossible tasks, by the attempted count. Cost per verified completion uses the same spend divided by successes. Zero successes leave the ratio undefined. GPT-6 Astra’s open-book total in the summary is $2.0536 for 30 attempts, which rounds to **$0.068/task**. Rounding a pre-rounded intermediate had produced $0.069. The site and README now round once.
- The four research tests check Wilson examples, undefined denominators, each displayed result for all eight mode/tier views, and README parity. The figures use individual grades to recover precision lost in the rounded summary. Raw counts, money and summary rates are cross-checked against `results/results.json`. TypeScript, the production build, all four research tests and the 326 default Python tests passed. The separately marked R5 integration test was outside this site review.

## Screenshots and diffs

The baseline was the previous public preview. Each comparison uses the same CSS viewport and 900 px height. The diffs quantify design changes. They are supplemented by layout, accessibility and interaction checks.

| Width | Before | Paper | Difference | Figure 1 |
| ---: | --- | --- | --- | --- |
| 390 | [Before](screens/390-before.png) | [After](screens/390.png) | [Diff](screens/390-diff.png) | [Map](screens/390-map.png) |
| 768 | [Before](screens/768-before.png) | [After](screens/768.png) | [Diff](screens/768-diff.png) | [Map](screens/768-map.png) |
| 1024 | [Before](screens/1024-before.png) | [After](screens/1024.png) | [Diff](screens/1024-diff.png) | [Map](screens/1024-map.png) |
| 1440 | [Before](screens/1440-before.png) | [After](screens/1440.png) | [Diff](screens/1440-diff.png) | [Map](screens/1440-map.png) |
| 1920 | [Before](screens/1920-before.png) | [After](screens/1920.png) | [Diff](screens/1920-diff.png) | [Map](screens/1920-map.png) |

## Files changed

| Area | Files |
| --- | --- |
| Paper, static rendering and source-derived content | `site/index.html`, `site/404.html`, `site/vite.config.ts`, `site/paper/paper.mjs`, `site/paper/figure1.*`, `site/paper/dialogs.html`, `site/paper/results.mjs`, `site/paper/metrics.mjs`, `site/paper/results.test.mjs` |
| Reading layout, styling and controls | `site/src/main.ts`, `styles.css`, `print.css`, `not-found.css`, `replay.css`, `results.css`, `results.ts`, `result-views.*` |
| Replay, map and grading evidence | `site/src/data.ts`, `replay.ts`, `evidence.ts`, `figure-map.ts`, `map-relief.ts`, `map-extent.json`, `route-map.ts`, `route-lines.*`, `models.*`, `verdicts.*`, `src/llmuni/site/export.py`, `site/public/data/evidence/` |
| Assets, fonts and metadata | `site/scripts/`, `site/public/map-data/`, `figure1.svg`, `figure1-print.svg`, `favicon.svg`, `wordmark.svg`, `og.png`, `robots.txt`, `sitemap.xml`, `site.webmanifest`, `geist-license.txt`, `site/package*.json` |
| Replaced implementations | Previous board, failure chart, split-flap rendering and map styling in `site/src/board.ts`, `failures.ts`, `flaps.ts`, `mapstyle.ts` |
| Documentation and verification | `README.md`, `src/llmuni/site/readme.py`, `DESIGN.md`, `.impeccable/`, `reports/paper-review/` |

## Open TODOs

The public byline uses Amr Almajnouni from the benchmark Git history. The citation date is the documented benchmark release date, September 26, 2026. The author asked for minor unknowns to be left blank in the public paper. These four placeholders appear in development.

- TODO(author): Add an affiliation if desired.
- TODO(author): Confirm a standalone prompt-template version, if one was assigned. The commit and original messages are available.
- TODO(author): Document the redistribution terms for each bundled source dataset. The repository declares an MIT code licence.
- TODO(author): Add a DOI if one is registered.

The source contains no paper PDF. The article supports browser printing. This release was deployed to the authorized preview alias. Publishing the redesign and updated social image on the production domain is a separate release. Performance numbers were measured with simulated mobile 4G on the built site. Cross-browser and screen-reader behavior beyond the recorded Chromium checks was not independently verified.
