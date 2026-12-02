export interface Verdict { key: string; label: string; mark: string; }
export const VERDICTS: Verdict[];
export function verdictInfo(kind: string): Verdict;
