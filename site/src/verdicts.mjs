// Short marks are printed on the outcome strip, so verdicts survive grayscale reproduction.
export const VERDICTS = [
  { key: "feasible", label: "Verified", mark: "V" },
  { key: "closed", label: "Store closed", mark: "C" },
  { key: "deadline", label: "Missed deadline", mark: "D" },
  { key: "late", label: "Late arrival", mark: "L" },
  { key: "unreachable", label: "Unreachable stop", mark: "X" },
  { key: "incomplete", label: "Incomplete itinerary", mark: "M" },
  { key: "wrong_address", label: "Wrong address", mark: "A" },
  { key: "no_such_store", label: "Store not found", mark: "S" },
  { key: "unverifiable", label: "Unverified", mark: "U" },
  { key: "invalid_json", label: "Invalid response (JSON)", mark: "J" },
  { key: "invalid_plan", label: "Invalid response (plan)", mark: "P" },
  { key: "declined", label: "Declared impossible", mark: "R" },
  { key: "infeasible", label: "Impossible plan", mark: "F" },
];
const byKey = new Map(VERDICTS.map((v) => [v.key, v]));

export function verdictInfo(kind) {
  return byKey.get(kind === "hallucinated" ? "no_such_store" : kind) ?? { key: kind, label: kind.replaceAll("_", " "), mark: "?" };
}
