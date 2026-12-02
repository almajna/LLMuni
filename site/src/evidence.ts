import { MODE_LABEL, modelName } from "./data";
import { verdictInfo } from "./verdicts.mjs";

interface AnswerRecord {
  model: string;
  mode: string;
  system: string | null;
  prompt: string | null;
  answer: string;
  verdict: string;
  detail: string | null;
  repaired: boolean;
  source: string;
}

export function wireEvidence(current: () => { task: string; mode: string; infeasible: boolean }) {
  const dialog = document.querySelector<HTMLDialogElement>(".evidence")!;
  const field = (name: string) => dialog.querySelector<HTMLElement>(`[data-record="${name}"]`)!;
  const body = field("body");
  const status = field("status");
  let request: AbortController;
  dialog.addEventListener("close", () => request?.abort());
  document.querySelector(".unit-list")!.addEventListener("click", async (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-answer-model]") : null;
    const model = button?.dataset.answerModel;
    if (!model) return;
    const { task, mode, infeasible } = current();
    const controller = request = new AbortController();
    field("title").textContent = modelName(model);
    field("context").textContent = `${task} · ${MODE_LABEL[mode]}`;
    body.hidden = true;
    status.textContent = "Loading the saved answer…";
    dialog.querySelectorAll("details").forEach((details) => { details.open = false; });
    dialog.showModal();
    dialog.scrollTop = 0;
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}data/evidence/${encodeURIComponent(task)}.json`, { signal: controller.signal });
      if (!response.ok) throw new Error("Answer file unavailable");
      const records: AnswerRecord[] = await response.json();
      const record = records.find((r) => r.mode === mode && r.model === model);
      if (!record) throw new Error("Missing run record");
      field("verdict").textContent = verdictInfo(record.verdict).label;
      field("detail").textContent = record.verdict === "declined"
        ? (infeasible ? "The task is impossible by design." : "The reference search found a feasible plan.") : record.detail ?? "";
      field("repair").textContent = record.repaired ? "The grader requested a second reply after the first failed the format check." : "";
      let answer = record.answer || "The model returned an empty reply.";
      try { answer = JSON.stringify(JSON.parse(answer), null, 2); } catch { /* Preserve malformed replies exactly as saved. */ }
      field("answer").textContent = answer;
      field("prompt").textContent = record.prompt ?? "The run did not save a user prompt.";
      field("system").textContent = record.system ?? "The run did not save system instructions.";
      const source = field("source") as HTMLAnchorElement;
      const base = document.documentElement.dataset.sourceBase;
      source.hidden = !base;
      if (base) source.href = base.replace(/\/$/, "") + "/" + record.source.split("/").map(encodeURIComponent).join("/");
      status.textContent = "";
      body.hidden = false;
    } catch {
      if (!controller.signal.aborted) status.textContent = "The saved answer is unavailable. Close this window and try again.";
    }
  });
}
