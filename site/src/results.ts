import { renderResults, type ResultVariant } from "./result-views.mjs";

let variants: Record<string, ResultVariant> | undefined;
let current = "open_book/all";

export function initResults(onTierChange: (tier: string) => void) {
  const data = document.querySelector("#paper-results-data");
  if (!data?.textContent) return;
  variants = JSON.parse(data.textContent);
  const select = document.querySelector<HTMLSelectElement>("[data-results-tier]")!;
  select.addEventListener("change", () => onTierChange(select.value));
  document.querySelector<HTMLElement>(".results-toolbar")!.hidden = false;
  document.querySelector<HTMLDetailsElement>("[data-static-closed]")!.hidden = true;
}

export function showResults(mode: string, tier: string) {
  if (!variants) return;
  const targetMode = mode === "closed_book" ? mode : "open_book";
  const targetTier = Object.hasOwn(variants, tier) ? tier : "all";
  if (current === targetMode + "/" + targetTier) return;
  const panels = document.querySelector<HTMLElement>("[data-result-panels]")!;
  const opened = new Set(Array.from(panels.querySelectorAll<HTMLDetailsElement>("details[open]"), el => el.dataset.disclosure));
  panels.innerHTML = renderResults(variants[targetTier], targetMode, targetTier);
  panels.querySelectorAll<HTMLDetailsElement>("details").forEach(el => el.open = opened.has(el.dataset.disclosure));
  document.querySelector<HTMLSelectElement>("[data-results-tier]")!.value = targetTier;
  document.querySelector<HTMLElement>("[data-result-status]")!.textContent =
    `${targetMode === "open_book" ? "Open book" : "Closed book"}, ${targetTier === "all" ? "all tiers" : targetTier + " tier"}. Showing ${variants[targetTier].days.length} feasible days per model.`;
  current = targetMode + "/" + targetTier;
}
