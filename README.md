# LLMuni

![Can LLMs ride Muni? The LLMuni San Francisco transit experiment](site/public/og.png)

LLMuni measures how well language models plan errands in San Francisco. A model might need to mail a parcel,
visit a bookstore before it closes and meet a friend across town by 2:15. We check the stores and replay
each itinerary on the Muni and BART schedules. An exact solver gives us the fastest possible plan.

<!-- headline:start -->
- **Open book.** GPT-6 Astra and Grok 4.7 led on verified completions (26/27 feasible days per leading model).
- **Closed book.** The grader verified 0/189 answers on feasible days. It lacked sufficient evidence to resolve 30/189.
- **v2026.10** covered 30 tasks in the final run, with 7 models. Model calls cost $27.14.
<!-- headline:end -->

Run the paper site with `cd site && npm ci && npm run dev`. Use it to replay an errand day, compare models by difficulty,
and inspect the saved model answers. Watch the original video in [16:9](video/out/llmuni_16x9.mp4) or [4:5](video/out/llmuni_4x5.mp4).

## Leaderboard

<!-- leaderboard:start -->
**Open book (candidate stores listed)**

| Rank | Model | Verified | Median gap (n) | Impossible plan | Store not found | Wrong address | Detects infeasible | $ / task |
|---:|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | GPT-6 Astra | 26/27 | +1.9% (26) | 1/27 | 0/27 | 0/27 | 3/3 | $0.068 |
| 1 | Grok 4.7 | 26/27 | +7.0% (26) | 0/27 | 0/26 | 0/26 | 3/3 | $0.083 |
| 3 | Gemini 3.1 Pro | 25/27 | +8.3% (25) | 2/27 | 0/27 | 0/27 | 3/3 | $0.040 |
| 4 | Claude Fable 5.1 | 23/27 | +2.2% (23) | 4/27 | 0/27 | 0/27 | 3/3 | $0.095 |
| 5 | Qwen 3.8 Max Prime | 21/27 | +13.2% (21) | 6/27 | 0/27 | 0/27 | 3/3 | $0.121 |
| 6 | DeepSeek V4 Pro | 16/27 | +11.3% (16) | 4/27 | 0/20 | 0/20 | 3/3 | $0.033 |
| 7 | Llama 4 Maverick | 15/27 | +26.4% (15) | 12/27 | 0/30 | 0/30 | 0/3 | $0.001 |
|  | Greedy baseline | 19/27 | +8.5% (19) | 6/27 | 0/26 | 0/26 | 2/3 | $0 |
|  | Random baseline | 10/27 | +86.0% (10) | 17/27 | 0/30 | 0/30 | 0/3 | $0 |

**Closed book (the model names real stores)**

| Rank | Model | Verified | Median gap (n) | Impossible plan | Store not found | Wrong address | Detects infeasible | $ / task |
|---:|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | Grok 4.7 | 0/27 | — (0) | 11/27 | 6/16 | 7/16 | 3/3 | $0.100 |
| 1 | Claude Fable 5.1 | 0/27 | — (0) | 18/27 | 1/27 | 18/27 | 3/3 | $0.113 |
| 1 | DeepSeek V4 Pro | 0/27 | — (0) | 18/27 | 3/22 | 18/22 | 3/3 | $0.020 |
| 1 | GPT-6 Astra | 0/27 | — (0) | 19/27 | 3/27 | 17/27 | 3/3 | $0.087 |
| 1 | Qwen 3.8 Max Prime | 0/27 | — (0) | 24/27 | 1/25 | 24/25 | 3/3 | $0.106 |
| 1 | Gemini 3.1 Pro | 0/27 | — (0) | 25/27 | 5/27 | 22/27 | 3/3 | $0.035 |
| 1 | Llama 4 Maverick | 0/27 | — (0) | 26/27 | 20/29 | 27/29 | 1/3 | $0.001 |

Each model answered 30 tasks (10 easy, 10 medium, 10 hard) in each mode. Equal verification rates share a rank. Median gap measures extra duration among verified completions. Store flags use proposed plans and can overlap. See [the metric definitions](docs/methods.md).
<!-- leaderboard:end -->

**Open book** gives the model up to six candidate stores per errand, with available addresses, opening hours and coordinates.
**Closed book** gives the model the errands and asks it to supply the stores. In both modes, the model works
out travel times. The paper reports when the grader could not verify a store or its hours.

## How it works

1. **Data.** Muni and BART GTFS timetables for one week (Oct 5-11, 2026), San Francisco stores from an
   OpenStreetMap extract with parseable opening hours, and the city's business registry (used only to tell a real
   store OSM lacks from an invented one). Versions are pinned in [`data/MANIFEST.json`](data/MANIFEST.json).
2. **Router.** [R5](https://github.com/conveyal/r5) door-to-door times on foot, bus, rail and BART on a
   five-minute departure grid. The arrival function accounts for waiting for a later departure.
3. **Tasks.** 300 seeded errand days in three tiers ([`benchmark/v2026.10/`](benchmark/v2026.10)), 10% impossible
   by design (a store type closed that day, a deadline no plan can meet).
4. **Oracle.** An exact label-setting search over (errands done, place) finds the fastest plan; brute force and a
   MILP agree with it on every checked instance.
5. **Grader.** Answers are strict JSON. Each stop is matched to a store (id, address, offline geocoding, name),
   then the plan is replayed with the oracle's own simulator: closed stores, missed deadlines and late arrivals
   are caught exactly.

Full method: [docs/methods.md](docs/methods.md). Budget and run log: [docs/plan.md](docs/plan.md).

## Reproduce

```sh
make setup                 # Python environment (uv)
make data tasks oracle     # data, R5 matrices (~2 h once), 300 tasks and their optimal plans
make estimate              # cost of what remains, and how many rounds fit the budget
make finish BUDGET_USD=29  # final eval (cached answers are never re-paid), results, site, video, README
```

[FINISH.md](FINISH.md) documents `make finish`, the budget rules and the optional tool-mode step (v2).
Every paid answer is committed under `results/answers/`, so the leaderboard can be regraded for free.

## Limitations

- Scheduled GTFS, not real-time: no delays are modeled.
- OSM opening hours can be incomplete or outdated; tasks only use stores with parseable hours.
- Walking speed (1.3 m/s) and time spent at each store are assumptions (`config.yaml`).
- Each model answers each task once, at default temperature, with medium reasoning effort.
- 30 of the 300 tasks were run in this release (10 per tier), a budget decision; the rest run with more budget.
- Closed-book feasibility is bounded by what OpenStreetMap and the business registry can verify; a real store
  registered under a different legal name can be counted as nonexistent.

## Repository

`src/llmuni/` (pipeline: data, router, tasks, oracle, grader, eval, site export) · `tests/` · `benchmark/` ·
`results/` · `site/` (Vite + Three.js) · `video/` (Remotion) · `reports/` (checkpoint reports).

Independent research. Map data © OpenStreetMap contributors. Atlas data credits and build instructions are in [DESIGN.md](DESIGN.md).
