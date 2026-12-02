import {
  AmbientLight, BufferGeometry, Color, DirectionalLight, Float32BufferAttribute,
  Mesh, MeshLambertMaterial, OrthographicCamera, PlaneGeometry, Scene, ShapeUtils,
  SRGBColorSpace, Texture, Vector2, Vector3, WebGLRenderer,
} from "three";
import { DEPTH, type Project, type View } from "./figure-map";
import extent from "./map-extent.json";

export class Relief {
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 8);
  private readonly renderer: WebGLRenderer;
  private readonly probe = new Vector3();

  constructor(canvas: HTMLCanvasElement, context: WebGL2RenderingContext,
      private readonly image: HTMLImageElement, private readonly heights: DataView,
      buildings: number[][]) {
    this.renderer = new WebGLRenderer({ canvas, context, antialias: true });
    this.renderer.setClearColor("#0a0a0a");
    this.buildSurface();
    this.buildCity(buildings);
  }

  render(view: View): Project {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.renderer.setSize(view.width, view.height, false);
    const pitch = Math.PI / 4;
    const [x, z] = view.center;
    const center = new Vector3(x - 0.5, 0, z - DEPTH / 2);
    const a = view.angle;
    this.camera.position.set(center.x + 2*Math.sin(a)*Math.sin(pitch), 2*Math.cos(pitch), center.z + 2*Math.cos(a)*Math.sin(pitch));
    this.camera.up.set(-Math.sin(a), 0, -Math.cos(a));
    this.camera.lookAt(center);
    this.camera.left = -view.width / (2 * view.scale);
    this.camera.right = -this.camera.left;
    this.camera.top = view.height / (2 * view.scale);
    this.camera.bottom = -this.camera.top;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);
    return ([u, z]) => {
      this.probe.set(u - 0.5, this.elevation(u, z / DEPTH) + 0.003, z - DEPTH / 2).project(this.camera);
      return [(this.probe.x + 1) * view.width / 2, (1 - this.probe.y) * view.height / 2];
    };
  }

  private elevation(u: number, v: number) {
    if (u < 0 || v < 0 || u > 1 || v > 1) return 0;
    const { grid } = extent;
    const x = u * (grid - 1), y = v * (grid - 1);
    const i = Math.min(Math.floor(x), grid - 2), j = Math.min(Math.floor(y), grid - 2);
    const h = (col: number, row: number) => this.heights.getUint16((row * grid + col) * 2, true);
    const top = h(i, j) + (h(i + 1, j) - h(i, j)) * (x - i);
    const bottom = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * (x - i);
    return (top + (bottom - top) * (y - j)) * 0.00023;
  }

  private buildSurface() {
    const { grid } = extent;
    const plane = new PlaneGeometry(1, DEPTH, grid - 1, grid - 1);
    plane.rotateX(-Math.PI / 2);
    const positions = plane.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      positions.setY(i, this.elevation((i % grid) / (grid - 1), Math.floor(i / grid) / (grid - 1)));
    }
    plane.computeVertexNormals();
    const texture = new Texture(this.image);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    texture.needsUpdate = true;
    this.scene.add(new Mesh(plane, new MeshLambertMaterial({ map: texture, alphaTest: 0.5 })));

    const ambient = new AmbientLight("#eff2f3", 1.25);
    const sun = new DirectionalLight("#fffcf2", 2.45);
    sun.position.set(-0.55, 0.62, -0.70);
    this.scene.add(ambient, sun);
  }

  private buildCity(buildings: number[][]) {
    const vertices: number[] = [];
    const colors: number[] = [];
    const roof = new Color("#bdc1c3");
    const wall = new Color("#6c7379");
    const triangle = (a: Vector3, b: Vector3, c: Vector3, color: Color) => {
      vertices.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      for (let i = 0; i < 3; i++) colors.push(color.r, color.g, color.b);
    };
    for (const [height, ...coords] of buildings) {
      const ring: Vector2[] = [];
      for (let i = 0; i < coords.length; i += 2) ring.push(new Vector2(coords[i], coords[i + 1]));
      if (ShapeUtils.isClockWise(ring)) ring.reverse();
      const base = ring.map(({ x, y }) => this.elevation(x, y));
      const level = Math.max(...base) + height * (height > 80 ? 0.00031 : 0.00018);
      const ground = ring.map(({ x, y }, i) => new Vector3((x - 0.5), base[i] - 0.001, (y - 0.5) * DEPTH));
      const top = ground.map((v) => new Vector3(v.x, level, v.z));
      for (const [a, b, c] of ShapeUtils.triangulateShape(ring, [])) triangle(top[a], top[c], top[b], roof);
      for (let a = 0; a < ring.length; a++) {
        const b = (a + 1) % ring.length;
        triangle(ground[a], ground[b], top[b], wall);
        triangle(ground[a], top[b], top[a], wall);
      }
    }
    const mesh = new BufferGeometry();
    mesh.setAttribute("position", new Float32BufferAttribute(vertices, 3));
    mesh.setAttribute("color", new Float32BufferAttribute(colors, 3));
    mesh.computeVertexNormals();
    this.scene.add(new Mesh(mesh, new MeshLambertMaterial({ vertexColors: true })));
  }

}
