export const TIER_NAMES: string[];
export interface ResultVariant { days: { id: string; short: string; tier: string; feasible: boolean }[]; totalDays: number; open_book: unknown[]; closed_book: unknown[]; }
export function renderResults(view: ResultVariant, mode: string, tier: string): string;
