import { baseTransform, DEPTH, fitView, flatProject, renderLines, type Box, type MapFrame, type Project, type View } from "./figure-map";
import type { Relief } from "./map-relief";

const SVG = "http://www.w3.org/2000/svg";
const assets = import.meta.env.BASE_URL + "map-data/";
type ReliefState = { instance: Relief; canvas: HTMLCanvasElement };

export class RouteMap {
  private readonly svg = document.createElementNS(SVG, "svg");
  private readonly base = document.createElementNS(SVG, "image");
  private readonly lines = document.createElementNS(SVG, "g");
  private readonly printFigure = document.createElementNS(SVG, "svg");
  private readonly printBase = document.createElementNS(SVG, "image");
  private readonly printLines = document.createElementNS(SVG, "g");
  private frame?: MapFrame;
  private view?: View;
  private project?: Project;
  private exclusions: Box[] = [];
  private zoom = 1;
  private angle = 0;
  private pending = 0;
  private visible = false;
  private relief?: ReliefState;
  private inRelief = false;
  private loadingRelief = false;
  private reliefCanvas?: HTMLCanvasElement;
  private context?: WebGL2RenderingContext;
  private reliefButton: HTMLButtonElement | null;

  constructor(private readonly root: HTMLElement) {
    this.svg.classList.add("map-lines");
    this.svg.setAttribute("aria-hidden", "true");
    this.base.setAttribute("width", "1");
    this.base.setAttribute("height", String(DEPTH));
    this.base.setAttribute("preserveAspectRatio", "none");
    this.svg.append(this.base, this.lines);
    this.svg.style.visibility = "hidden";
    root.insertBefore(this.svg, root.querySelector(".map-inset"));
    this.printFigure.classList.add("map-print");
    this.printFigure.setAttribute("aria-hidden", "true");
    this.printBase.setAttribute("width", "1");
    this.printBase.setAttribute("height", String(DEPTH));
    this.printBase.setAttribute("preserveAspectRatio", "none");
    this.printBase.setAttribute("href", assets + "surface-print.webp");
    this.printFigure.append(this.printBase, this.printLines);
    root.insertBefore(this.printFigure, this.svg);
    window.addEventListener("beforeprint", () => this.preparePrint());
    matchMedia("print").addEventListener("change", event => { if (event.matches) this.preparePrint(); });
    root.dataset.view = "plan";
    this.reliefButton = root.querySelector('[data-camera="relief"]');
    this.wire();

    new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      if (!this.visible) return;
      if (!this.reliefCanvas && this.reliefButton) {
        this.reliefCanvas = document.createElement("canvas");
        this.context = this.reliefCanvas.getContext("webgl2", { antialias: true }) ?? undefined;
        this.reliefButton.hidden = !this.context;
      }
      this.layout();
    }).observe(root);
    new ResizeObserver(() => { if (this.visible) this.layout(); }).observe(root);
    const status = root.querySelector(".map-status");
    if (status) status.textContent = "";
  }

  update(frame: MapFrame) {
    const previous = this.frame;
    this.frame = frame;
    if (!this.visible) return;
    if (!previous || previous.routes !== frame.routes) this.layout();
    else this.requestDraw();
  }

  private layout() {
    if (!this.frame || !this.root.clientWidth || !this.root.clientHeight) return;
    this.view = fitView(this.frame, this.root.clientWidth, this.root.clientHeight);
    this.view.angle = this.angle;
    this.view.scale *= this.zoom;
    this.project = this.inRelief && this.relief
      ? this.relief.instance.render(this.view) : flatProject(this.view);
    const { width, height } = this.view;
    this.svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    this.base.setAttribute("href", assets + "surface.webp");
    this.base.setAttribute("transform", baseTransform(this.view));
    this.base.style.display = this.inRelief ? "none" : "";
    this.exclusions = Array.from(this.root.querySelectorAll<HTMLElement>(".camera, .map-inset, .map-status:not(:empty), .route-message:not(:empty)"))
      .filter(el => el.offsetWidth && el.offsetHeight)
      .map(el => [el.offsetLeft-2, el.offsetTop-2, el.offsetLeft+el.offsetWidth+2, el.offsetTop+el.offsetHeight+2]);
    this.requestDraw();
  }

  private preparePrint() {
    if (!this.frame) return;
    // A fixed north-up print scale keeps camera rotation, zoom and relief out of the paper.
    const view = fitView(this.frame, this.root.clientWidth || 720, this.root.clientHeight || 340);
    this.printFigure.setAttribute("viewBox", `0 0 ${view.width} ${view.height}`);
    this.printBase.setAttribute("transform", baseTransform(view));
    this.printLines.innerHTML = renderLines(this.frame, view, flatProject(view), [], true);
    this.root.dataset.printReady = "";
  }

  private requestDraw() {
    if (this.pending || !this.visible || !this.view || !this.project || !this.frame) return;
    this.pending = requestAnimationFrame(() => {
      this.pending = 0;
      if (!this.view || !this.project || !this.frame) return;
      this.svg.style.visibility = "visible";
      this.lines.innerHTML = renderLines(this.frame, this.view, this.project, this.exclusions);
      this.root.dataset.interactive = "";
      document.documentElement.dataset.mapIdle = "1";
    });
  }

  private wire() {
    this.root.querySelectorAll<HTMLButtonElement>("[data-camera]").forEach(button => {
      button.addEventListener("click", () => {
        switch (button.dataset.camera) {
          case "relief": void this.toggleRelief(); return;
          case "in": this.zoom = Math.min(3, this.zoom * 1.25); break;
          case "out": this.zoom = Math.max(0.65, this.zoom / 1.25); break;
          case "rotate": this.angle += Math.PI / 6; break;
          case "reset": this.zoom = 1; this.angle = 0; break;
        }
        this.layout();
      });
    });
    let drag: { id: number; x: number; start: number } | undefined;
    this.root.addEventListener("pointerdown", e => {
      if (e.button || (e.target as Element).closest("button, a")) return;
      drag = { id: e.pointerId, x: e.clientX, start: this.angle };
      this.root.setPointerCapture(e.pointerId);
    });
    this.root.addEventListener("pointermove", e => {
      if (drag?.id !== e.pointerId || Math.abs(e.clientX - drag.x) < 3) return;
      this.angle = drag.start + (e.clientX - drag.x) * 0.005;
      this.layout();
    });
    this.root.addEventListener("lostpointercapture", () => { drag = undefined; });
  }

  private async toggleRelief() {
    if (!this.visible || !this.context || !this.reliefCanvas || this.loadingRelief) return;
    const status = this.root.querySelector(".map-status");
    if (!this.relief) {
      this.loadingRelief = true;
      this.reliefButton!.disabled = true;
      if (status) status.textContent = "Loading relief…";
      try {
        // Importing Three.js is deferred until a visible, WebGL-capable map requests relief.
        const image = new Image();
        image.src = assets + "surface.webp";
        const resource = async (name: string) => {
          const result = await fetch(assets + name);
          if (!result.ok) throw new Error("Map resource unavailable");
          return result;
        };
        const [{ Relief }, heights, buildings] = await Promise.all([
          import("./map-relief"), resource("heights.bin").then(r => r.arrayBuffer()),
          resource("buildings.json").then(r => r.json()), image.decode(),
        ]);
        const canvas = this.reliefCanvas;
        const instance = new Relief(canvas, this.context, image, new DataView(heights), buildings);
        canvas.className = "map-relief";
        canvas.setAttribute("aria-hidden", "true");
        canvas.addEventListener("webglcontextlost", e => {
          e.preventDefault();
          this.inRelief = false;
          this.reliefButton!.hidden = true;
          this.showMode();
          if (status) status.textContent = "Relief unavailable. Showing plan view.";
        });
        this.root.insertBefore(canvas, this.svg);
        this.relief = { instance, canvas };
      } catch {
        if (status) status.textContent = "Relief unavailable. Showing plan view.";
        this.layout();
        return;
      } finally {
        this.reliefButton!.disabled = false;
        this.loadingRelief = false;
      }
    }
    this.inRelief = !this.inRelief;
    if (status) status.textContent = "";
    this.showMode();
  }

  private showMode() {
    this.root.dataset.view = this.inRelief ? "relief" : "plan";
    this.reliefButton?.setAttribute("aria-pressed", String(this.inRelief));
    if (this.relief) this.relief.canvas.hidden = !this.inRelief;
    this.layout();
  }
}
