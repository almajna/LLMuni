import type { Bundle, OraclePlan, Plan, TaskInfo } from "../src/data";
export function renderFigure1(template: string, bundle: Bundle): string;
export function routeCaption(task: TaskInfo, mode: string, reference: OraclePlan | null, routedHops: [number, number]): string;
export function sequenceItems(task: TaskInfo, plan: OraclePlan | Plan | null): string;
export function legendItem(sample: string, name: string, outcome: string): string;
