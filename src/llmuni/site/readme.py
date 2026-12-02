"""`llmuni readme`: rewrite the README's generated blocks (headline and leaderboard) from the latest results.

Only the text between `<!-- <name>:start -->` and `<!-- <name>:end -->` markers is replaced, so the rest of the
README stays hand-written.
"""

from __future__ import annotations

import json
import re
from collections import defaultdict
from statistics import median

from llmuni.config import Config
from llmuni.site.export import latest_run

NAMES = {
    "openai/gpt-6-astra": "GPT-6 Astra",
    "anthropic/claude-fable-5.1": "Claude Fable 5.1",
    "google/gemini-3.1-pro-preview": "Gemini 3.1 Pro",
    "x-ai/grok-4.7": "Grok 4.7",
    "deepseek/deepseek-v4-pro-0813": "DeepSeek V4 Pro",
    "qwen/qwen3.8-max-prime": "Qwen 3.8 Max Prime",
    "meta-llama/llama-4-maverick": "Llama 4 Maverick",
    "baseline:greedy": "Greedy baseline",
    "baseline:random": "Random baseline",
}


def name(model: str) -> str:
    return NAMES.get(model, model)


def count_label(k: int, n: int) -> str:
    return f"{k}/{n}" if n else "—"


def summarize_rows(rows: list[dict]) -> dict:
    feasible = [g for g in rows if g["task_feasible"]]
    verified = [g for g in feasible if g["status"] == "feasible"]
    proposed = [g for g in rows if g["claimed_feasible"]]
    impossible = [g for g in rows if not g["task_feasible"]]
    gaps = [g["optimality_gap"] for g in verified if g["optimality_gap"] is not None]
    return {
        "k": len(verified), "n": len(feasible), "gap": median(gaps) if gaps else None, "n_gap": len(gaps),
        "impossible_plan": sum(g["status"] in {"infeasible", "hallucinated", "wrong_address"} for g in feasible),
        "absent": sum(g["hallucinated_store"] for g in proposed), "wrong": sum(g.get("wrong_address", False) for g in proposed),
        "proposed": len(proposed), "unverified": sum(g["status"] == "unverifiable" for g in feasible),
        "detected": sum(g["correct_infeasible_call"] is True for g in impossible), "infeasible": len(impossible),
        "per_task": sum(g["cost_usd"] for g in rows) / len(rows),
    }


def leaderboard_md(results: dict, board: list[dict], scores: dict) -> str:
    n = results["n_tasks_by_tier"]
    lines = []
    for mode, title in (("open_book", "Open book (candidate stores listed)"), ("closed_book", "Closed book (the model names real stores)")):
        rows = [e for e in board if e["mode"] == mode]
        if not rows:
            continue
        rows.sort(key=lambda e: e["model"].startswith("baseline:"))
        lines += [f"**{title}**", "",
                  "| Rank | Model | Verified | Median gap (n) | Impossible plan | Store not found | Wrong address | Detects infeasible | $ / task |",
                  "|---:|---|---:|---:|---:|---:|---:|---:|---:|"]
        models = [scores[(e["model"], mode)] for e in rows if not e["model"].startswith("baseline:")]
        for e in rows:
            s = scores[(e["model"], mode)]
            baseline = e["model"].startswith("baseline:")
            rank = "" if baseline else 1 + sum(other["k"] * s["n"] > s["k"] * other["n"] for other in models)
            cost = "$0" if s["per_task"] == 0 else f"${s['per_task']:.3f}"
            gap = "— (0)" if s["gap"] is None else f"{100 * s['gap']:+.1f}% ({s['n_gap']})"
            lines.append(f"| {rank} | {name(e['model'])} | {count_label(s['k'], s['n'])} | {gap} | "
                         f"{count_label(s['impossible_plan'], s['n'])} | {count_label(s['absent'], s['proposed'])} | "
                         f"{count_label(s['wrong'], s['proposed'])} | {count_label(s['detected'], s['infeasible'])} | {cost} |")
        lines.append("")
    lines.append(f"Each model answered {sum(n.values())} tasks ({', '.join(f'{v} {k}' for k, v in n.items())}) in each mode. "
                 "Equal verification rates share a rank. Median gap measures extra duration among verified completions. "
                 "Store flags use proposed plans and can overlap. See [the metric definitions](docs/methods.md).")
    return "\n".join(lines)


def headline_md(results: dict, run: str, scores: dict) -> str:
    models = results["per_model"]
    open_scores = [(m, scores[(m, "open_book")]) for m in models if (m, "open_book") in scores]
    closed = [scores[(m, "closed_book")] for m in models if (m, "closed_book") in scores]
    lines = []
    if open_scores:
        best = max((s for _, s in open_scores), key=lambda s: s["k"] / s["n"] if s["n"] else 0)
        leaders = [name(m) for m, s in open_scores if s["k"] * best["n"] == best["k"] * s["n"]]
        lines.append(f"- **Open book.** {' and '.join(leaders)} led on verified completions "
                     f"({count_label(best['k'], best['n'])} feasible days per leading model).")
    if closed:
        attempts = sum(s["n"] for s in closed)
        lines.append(f"- **Closed book.** The grader verified {sum(s['k'] for s in closed)}/{attempts} "
                     f"answers on feasible days. It lacked sufficient evidence to resolve {sum(s['unverified'] for s in closed)}/{attempts}.")
    lines.append(f"- **{results['benchmark_version']}** covered {sum(results['n_tasks_by_tier'].values())} tasks in the {run} run, "
                 f"with {len(models)} models. Model calls cost ${results.get('spend_usd_total', 0):.2f}.")
    return "\n".join(lines)


def run_readme(cfg: Config) -> None:
    found = latest_run(cfg)
    if found is None:
        raise FileNotFoundError("no results to write into the README")
    run, folder = found
    results = json.loads((folder / "results.json").read_text(encoding="utf-8"))
    board = json.loads((folder / "leaderboard.json").read_text(encoding="utf-8"))
    grouped = defaultdict(list)
    for line in (folder / "grades.jsonl").read_text(encoding="utf-8").splitlines():
        g = json.loads(line)
        model = f"baseline:{g['model']}" if g["baseline"] else g["model"]
        grouped[(model, g["mode"])].append(g)
    scores = {key: summarize_rows(rows) for key, rows in grouped.items()}
    readme = cfg.root / "README.md"
    text = readme.read_text(encoding="utf-8")
    for block, body in (("headline", headline_md(results, run, scores)), ("leaderboard", leaderboard_md(results, board, scores))):
        pattern = re.compile(rf"(<!-- {block}:start -->)(.*?)(<!-- {block}:end -->)", re.S)
        if not pattern.search(text):
            raise ValueError(f"README.md has no <!-- {block}:start --> / <!-- {block}:end --> markers")
        text = pattern.sub(lambda m: f"{m.group(1)}\n{body}\n{m.group(3)}", text)
    readme.write_text(text, encoding="utf-8")
