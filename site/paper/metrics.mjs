// Wilson score interval, two-sided 95%, without continuity correction.
export function wilson(k, n) {
  if (!Number.isInteger(n) || !Number.isInteger(k) || n < 0 || k < 0 || k > n) throw new RangeError("Invalid binomial counts");
  if (!n) return null;
  const z = 1.959963984540054;
  const p = k / n;
  const divisor = 1 + z * z / n;
  const center = (p + z * z / (2 * n)) / divisor;
  const half = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / divisor;
  return [k === 0 ? 0 : center - half, k === n ? 1 : center + half];
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function summarize(grades) {
  const feasible = grades.filter((g) => g.task_feasible);
  const verified = feasible.filter((g) => g.status === "feasible");
  const gaps = verified.map((g) => g.optimality_gap).filter((gap) => gap != null);
  const proposed = grades.filter((g) => g.claimed_feasible === true);
  const cost = grades.reduce((sum, g) => sum + g.cost_usd, 0);
  const k = verified.length;
  const n = feasible.length;
  return {
    k, n, total: grades.length, ci: wilson(k, n), medianGap: median(gaps), gapCount: gaps.length,
    cost, costPerTask: grades.length ? cost / grades.length : null, costPerVerified: k ? cost / k : null,
    planned: proposed.length,
    impossible: feasible.filter((g) => ["infeasible", "hallucinated", "wrong_address"].includes(g.status)).length,
    unverified: feasible.filter((g) => g.status === "unverifiable").length,
    absent: proposed.filter((g) => g.hallucinated_store).length,
    wrong: proposed.filter((g) => g.wrong_address).length,
    invalid: grades.filter((g) => g.status === "invalid_json" || g.status === "invalid_plan").length,
    invalidJson: grades.filter((g) => g.status === "invalid_json").length,
    detected: grades.filter((g) => !g.task_feasible && g.correct_infeasible_call === true).length,
    infeasible: grades.length - n,
  };
}
