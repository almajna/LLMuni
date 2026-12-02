export const referenceColor = "#ffd36c";

const inks = ["#d6d6d6", "#aaa", "#e2e2e2", "#bcbcbc", "#eee", "#a8a8a8", "#c9c9c9"];
const dashes = [[8, 4], [3, 4], [11, 4, 2, 4], [6, 5], [2, 3], [12, 4], [6, 3, 2, 3]];

export function modelColor(id, models) {
  return inks[models.indexOf(id) % inks.length] ?? "#aaa";
}

export function modelDash(id, models) {
  return dashes[models.indexOf(id) % dashes.length] ?? [4, 3];
}

export function lineSample(color, dash) {
  return `<svg class="line-sample" aria-hidden="true" viewBox="0 0 42 8" width="42" height="8"><path d="M0 4h42" fill="none" stroke="${color}" stroke-width="2" stroke-dasharray="${dash.length ? dash.join(" ") : "none"}"/></svg>`;
}
