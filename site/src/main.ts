import { loadBundle } from "./data";
import { initResults, showResults } from "./results";
import type { Replay } from "./replay";

const el = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const root = el("#explorer");
const day = el<HTMLSelectElement>(".task-select");
const tasks = Array.from(day.options, (option) => option.value);
const ids = tasks.map((id) => id.replace(/^v[^-]+-/, ""));
const initial = { task: day.value, mode: "open_book", tier: "all", model: "" };
type State = typeof initial;
let state = { ...initial };
let replay: Replay | undefined;
let loading: Promise<void> | undefined;
let infeasible = new Set<string>();

function readState() {
  const params = new URLSearchParams(location.hash.slice(1));
  const request = params.get("task") ?? "";
  return {
    task: tasks.includes(request)
      ? request
      : (tasks[ids.indexOf(request)] ?? initial.task),
    mode: params.has("mode")
      ? params.get("mode") === "closed_book"
        ? "closed_book"
        : "open_book"
      : state.mode,
    tier: params.has("tier")
      ? ["easy", "medium", "hard"].includes(params.get("tier")!)
        ? params.get("tier")!
        : "all"
      : state.tier,
    model: params.get("model") ?? "",
  };
}
function replayLink(s: State) {
  const p = new URLSearchParams({
    task: ids[tasks.indexOf(s.task)] ?? s.task,
    mode: s.mode,
    tier: s.tier,
  });
  if (s.model) p.set("model", s.model);
  return "#" + p;
}
function apply(next: State, updateUrl = true) {
  const prev = state;
  state = next;
  if (prev.task !== next.task || prev.mode !== next.mode)
    replay?.show(next.task, next.mode);
  if (
    prev.model !== next.model ||
    prev.mode !== next.mode ||
    prev.task !== next.task
  )
    replay?.highlight(next.model || null);
  showResults(next.mode, next.tier);
  document
    .querySelectorAll<HTMLButtonElement>("[data-mode]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.mode === next.mode)),
    );
  if (updateUrl) history.replaceState(null, "", replayLink(next));
}
function hydrate() {
  if (loading) return loading;
  loading = Promise.all([
    import("./replay"),
    import("./evidence"),
    loadBundle(),
  ])
    .then(([{ Replay }, { wireEvidence }, data]) => {
      infeasible = new Set(
        data.tasks.filter((t) => t.infeasible).map((t) => t.id),
      );
      replay = new Replay(data, root, (task) =>
        apply({ ...state, task, model: "" }),
      );
      replay.show(state.task, state.mode);
      if (state.model) replay.highlight(state.model);
      wireEvidence(() => ({
        ...state,
        infeasible: infeasible.has(state.task),
      }));
    })
    .catch(() => {
      el(".map-status").textContent =
        "The interactive replay could not load. The static plan is shown below.";
      loading = undefined;
    });
  return loading;
}
const observer = new IntersectionObserver(
  (entries) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      void hydrate();
      observer.disconnect();
    }
  },
  { rootMargin: "160px" },
);
observer.observe(root);
function openReplay() {
  apply(readState(), false);
  root.scrollIntoView();
  root.focus({ preventScroll: true });
  void hydrate();
}
initResults((tier) => apply({ ...state, tier }));
if (location.hash.includes("=")) openReplay();
window.addEventListener("hashchange", () => {
  if (location.hash.includes("=")) openReplay();
});
document
  .querySelectorAll<HTMLButtonElement>("[data-mode]")
  .forEach((b) =>
    b.addEventListener("click", () =>
      apply({ ...state, mode: b.dataset.mode!, model: "" }),
    ),
  );
root.addEventListener("click", (e) => {
  const b = (e.target as Element)?.closest<HTMLButtonElement>(".unit-toggle");
  if (b) {
    state = {
      ...state,
      model: b.getAttribute("aria-pressed") === "true" ? b.dataset.model! : "",
    };
    history.replaceState(null, "", replayLink(state));
  }
});
const share = el<HTMLButtonElement>(".share-link"),
  cite = el<HTMLButtonElement>(".copy-cite");
share.hidden = cite.hidden = el(".mode-switch").hidden = false;
const feedback = el(".share-feedback");
let noticeTimer = 0;
async function copy(text: string, citation: boolean) {
  try {
    await navigator.clipboard.writeText(text);
    feedback.textContent = citation ? "BibTeX copied" : "Link copied";
    clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => (feedback.textContent = ""), 2200);
  } catch {
    if (citation) {
      const range = document.createRange();
      range.selectNodeContents(el("#bibtex"));
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      feedback.textContent = "BibTeX selected. Use your copy command.";
    } else {
      const input = el<HTMLInputElement>("#share-url");
      input.value = text;
      el<HTMLDialogElement>(".share-dialog").showModal();
      input.select();
    }
  }
}
share.addEventListener("click", () => {
  const url = new URL(location.href);
  if (
    !url.hash ||
    url.hash.includes("=") ||
    ["#fig-1", "#explorer"].includes(url.hash)
  )
    url.hash = replayLink(state);
  void copy(url.href, false);
});
cite.addEventListener(
  "click",
  () => void copy(el("#bibtex").textContent!, true),
);
const toc = document.querySelectorAll<HTMLAnchorElement>(".paper-toc nav a");
const sections = [...new Set(Array.from(toc, (a) => el(a.hash)))];
function currentSection() {
  const active = sections
    .filter((s) => s.getBoundingClientRect().top <= 140)
    .at(-1);
  toc.forEach((a) => {
    if (active && a.hash === "#" + active.id)
      a.setAttribute("aria-current", "location");
    else a.removeAttribute("aria-current");
  });
}
let frame = 0;
addEventListener(
  "scroll",
  () => {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        currentSection();
      });
  },
  { passive: true },
);
currentSection();
document
  .querySelectorAll(".mobile-toc a")
  .forEach((a) =>
    a.addEventListener(
      "click",
      () => (el<HTMLDetailsElement>(".mobile-toc").open = false),
    ),
  );
