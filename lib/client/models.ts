// Véhicules 3D : deux InstancedMesh par mode (voiture de tête et voiture intermédiaire),
// pour que les rames suivent les courbes de la voie. Rendu dans le contexte WebGL de MapLibre.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import * as maplibregl from "maplibre-gl";
import { MODES, type Mode } from "../types";

/** longueur, largeur, hauteur d'une voiture (m) et nombre de voitures */
export const SPEC: Record<Mode, { l: number; w: number; h: number; cars: number; nose: number }> = {
  bus: { l: 12, w: 3, h: 3.4, cars: 1, nose: 0.9 }, tram: { l: 8.5, w: 2.8, h: 3.5, cars: 4, nose: 2.4 },
  metro: { l: 14, w: 3.2, h: 3.7, cars: 4, nose: 1.4 }, rer: { l: 18, w: 3.4, h: 4.2, cars: 5, nose: 3.6 },
  transilien: { l: 18, w: 3.4, h: 4, cars: 4, nose: 3.2 }, other: { l: 7, w: 2.6, h: 3, cars: 1, nose: 1 },
};
export const scaleFor = (zoom: number) => Math.max(innerWidth < 768 ? 1.7 : 1.3, 1.5 * 2 ** (16.3 - zoom));

/** Ombrage « peint ». Un nombre = nuance de la couleur de ligne ; une chaîne = couleur fixe de la livrée. */
function paint(g: THREE.BufferGeometry, tone: number | string) {
  const out = g.index ? g.toNonIndexed() : g;
  out.deleteAttribute("uv");
  out.computeVertexNormals();
  const base = typeof tone === "string" ? new THREE.Color(tone) : new THREE.Color().setScalar(tone);
  const n = out.attributes.normal, colors = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const light = n.getZ(i) > 0.5 ? 1 : 0.6 + 0.12 * n.getX(i) + 0.14 * n.getY(i);
    colors.set([base.r * light, base.g * light, base.b * light], i * 3);
  }
  out.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return out;
}
/** Emprise arrondie ; `nose` > 0 : avant profilé côté +x */
function outline(l: number, w: number, nose: number) {
  const x = l / 2, y = w / 2, r = 0.45, s = new THREE.Shape();
  s.moveTo(-x + r, -y);
  s.lineTo(x - Math.max(nose, r), -y);
  s.quadraticCurveTo(x, -y, x, -y * 0.45);
  s.lineTo(x, y * 0.45);
  s.quadraticCurveTo(x, y, x - Math.max(nose, r), y);
  s.lineTo(-x + r, y);
  s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r);
  s.quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}
const slab = (l: number, w: number, nose: number, z0: number, z1: number, tone: number | string) =>
  paint(new THREE.ExtrudeGeometry(outline(l, w, nose), { depth: z1 - z0, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, z0), tone);
const box = (l: number, w: number, h: number, x: number, y: number, z: number, tone: number | string) => paint(new THREE.BoxGeometry(l, w, h).translate(x, y, z), tone);

/** Livrées stylisées par mode (inspirées des rames franciliennes, pas des copies modèle par modèle).
 *  win : bas et haut du vitrage (fraction de la hauteur) ; doors : position des portes (fraction de la longueur) */
const LIVERY: Record<Mode, { body: string; low: string; roof: string; door: string | null; win: [number, number]; doors: number[]; panto: boolean }> = {
  bus: { body: "#eef1f4", low: "#8fd3f0", roof: "#d5dbe1", door: "#27323f", win: [0.46, 0.8], doors: [0.3, -0.12], panto: false },
  tram: { body: "#d7dde3", low: "#3b4754", roof: "#aab3bd", door: "#56687c", win: [0.34, 0.83], doors: [0.2, -0.22], panto: true },
  metro: { body: "#f2f4f6", low: "#9aa6b2", roof: "#b8c0c9", door: null, win: [0.48, 0.8], doors: [0.27, 0, -0.27], panto: false },
  rer: { body: "#f4f6f8", low: "#1f3f78", roof: "#9ba5b0", door: "#49b4e6", win: [0.5, 0.77], doors: [0.24, -0.24], panto: true },
  transilien: { body: "#dfe4ea", low: "#2f6fb5", roof: "#8e99a6", door: "#a6dcf2", win: [0.49, 0.76], doors: [0.18, -0.3], panto: true },
  other: { body: "#eef1f4", low: "#64748b", roof: "#d5dbe1", door: "#27323f", win: [0.46, 0.8], doors: [0.1], panto: false },
};

/** Deux géométries par voiture : la livrée (couleurs fixes) et les éléments à la couleur de la ligne. */
function car(mode: Mode, head: boolean) {
  const { l, w, h, nose: n } = SPEC[mode], nose = head ? n : 0.2, v = LIVERY[mode];
  const [w0, w1] = [h * v.win[0], h * v.win[1]], glass = "#16222f";
  const body = [
    slab(l * 0.97, w * 0.9, nose * 0.9, 0.45, 0.9, "#2b323b"),
    slab(l, w, nose, 0.9, 1.25, v.low),
    slab(l, w, nose, 1.25, w0, v.body),
    slab(l - 0.1, w - 0.08, nose, w0, w1, glass),
    slab(l, w, nose, w1, h * 0.93, v.body),
    slab(l * 0.92, w * 0.8, nose, h * 0.93, h, v.roof),
  ];
  const line = [
    box(l * 0.88, w * 0.3, 0.1, -nose * 0.3, 0, h + 0.04, 1), // bande de toit : identifie la ligne vue du dessus
    box(l - nose - 0.4, w + 0.06, 0.24, -nose / 2, 0, w1 + 0.16, 1), // liseré sous la toiture
  ];
  for (let x = -l / 2 + 1.6; x < l / 2 - Math.max(nose, 1.2); x += 2.3) body.push(box(0.14, w + 0.02, w1 - w0, x, 0, (w0 + w1) / 2, v.body));
  for (const d of v.doors) {
    const dh = w1 - 0.9, part = box(1.5, w + 0.08, dh, d * l, 0, 0.9 + dh / 2, v.door ?? 1);
    (v.door ? body : line).push(part);
    body.push(box(0.5, w + 0.11, dh * 0.6, d * l - 0.34, 0, 0.9 + dh * 0.62, glass), box(0.5, w + 0.11, dh * 0.6, d * l + 0.34, 0, 0.9 + dh * 0.62, glass));
  }
  for (const x of [-l * 0.14, l * 0.2]) body.push(box(l * 0.14, w * 0.5, 0.26, x - l * 0.08, 0, h + 0.14, "#7c8794"));
  for (const x of [-l * 0.32, l * 0.3]) for (const y of [-w * 0.45, w * 0.45])
    body.push(paint(new THREE.CylinderGeometry(0.55, 0.55, 0.35, 10).translate(x, y, 0.55), "#14181d"));
  if (head) {
    body.push(box(0.18, w * 0.42, 0.34, l / 2 - 0.02, 0, w1 + 0.22, "#ffb52e")); // girouette
    if (v.panto) for (const [x, z] of [[-1.2, 0.5], [0, 1]]) body.push(box(0.16, w * 0.7, 0.12, x, 0, h + z, "#2b323b"), box(0.12, 0.12, z, x, 0, h + z / 2, "#2b323b"));
  }
  // éclairage nocturne : phares et feux arrière, fenêtres allumées (séparés pour ne les dessiner que la nuit)
  const lamps: THREE.BufferGeometry[] = [], glow = [paint(new THREE.BoxGeometry(l - nose - 0.6, w - 0.06, w1 - w0 - 0.1).translate(-nose / 2, 0, (w0 + w1) / 2), "#ffd98a")];
  if (head) for (const y of [-w * 0.24, w * 0.24]) lamps.push(box(0.3, 0.55, 0.3, l / 2 + 0.05, y, 1.1, "#fff6c8"));
  for (const y of [-w * 0.36, w * 0.36]) lamps.push(box(0.2, 0.4, 0.25, -l / 2 - 0.03, y, 1.1, "#ff2a1a"));
  return { body: mergeGeometries(body), line: mergeGeometries(line), lamps: mergeGeometries(lamps), glow: mergeGeometries(glow) };
}

export interface Placed { mode: Mode; lng: number; lat: number; bearing: number; color: string; selected: boolean; head: boolean; flip: boolean }

export function vehicleLayer(center: [number, number]) {
  const origin = maplibregl.MercatorCoordinate.fromLngLat(center, 0);
  const unit = origin.meterInMercatorCoordinateUnits();
  const scene = new THREE.Scene(), camera = new THREE.Camera();
  const meshes = new Map<string, THREE.InstancedMesh>();
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const lampMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const beamMaterial = new THREE.MeshBasicMaterial({ color: 0xfff1b0, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const beamShape = new THREE.Shape([new THREE.Vector2(0, -0.8), new THREE.Vector2(15, -4.2), new THREE.Vector2(15, 4.2), new THREE.Vector2(0, 0.8)]);
  const shadowMaterial = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  const instanced = (key: string, g: THREE.BufferGeometry, m: THREE.Material, max: number) => {
    const mesh = new THREE.InstancedMesh(g, m, max);
    mesh.setColorAt(0, new THREE.Color(0xffffff)); // attribut couleur créé avant le premier rendu
    mesh.count = 0; mesh.frustumCulled = false; meshes.set(key, mesh); scene.add(mesh);
  };
  for (const m of MODES) {
    for (const [suffix, head, max] of [["1", true, 1500], ["0", false, 3000]] as const) {
      if (!head && SPEC[m].cars <= 2) continue;
      const g = car(m, head);
      instanced(m + suffix, g.body, material, max);
      instanced(m + suffix + "c", g.line, material, max);
      instanced(m + suffix + "l", g.lamps, lampMaterial, max);
      instanced(m + suffix + "g", g.glow, lampMaterial, max);
    }
    instanced(m + "b", new THREE.ShapeGeometry(beamShape).translate(SPEC[m].l / 2, 0, 0.5), beamMaterial, 1500);
    instanced(m + "s", new THREE.ShapeGeometry(outline(SPEC[m].l + 1.2, SPEC[m].w + 1.4, 1)), shadowMaterial, 4000);
  }
  const halo = new THREE.Mesh(new THREE.RingGeometry(14, 19, 48), new THREE.MeshBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
  halo.visible = false; scene.add(halo);
  const dummy = new THREE.Object3D(), color = new THREE.Color();
  let renderer: THREE.WebGLRenderer | undefined, map: maplibregl.Map;

  function update(list: Placed[], zoom: number, night = false) {
    material.color.setScalar(night ? 0.55 : 1); // la nuit la carrosserie s'assombrit, les lumières ressortent
    const scale = scaleFor(zoom);
    const used = new Map<string, number>();
    const put = (key: string, tint: string) => {
      const mesh = meshes.get(key)!, n = used.get(key) ?? 0;
      if (n >= mesh.instanceMatrix.count) return;
      mesh.setMatrixAt(n, dummy.matrix);
      mesh.setColorAt(n, color.set(tint));
      used.set(key, n + 1);
    };
    halo.visible = false;
    for (const v of list) {
      const c = maplibregl.MercatorCoordinate.fromLngLat([v.lng, v.lat], 0);
      dummy.position.set((c.x - origin.x) / unit, (c.y - origin.y) / unit, 0.3);
      // repère Mercator : y vers le sud
      dummy.rotation.set(0, 0, ((v.bearing - 90) * Math.PI) / 180 + (v.flip ? Math.PI : 0));
      dummy.scale.setScalar(v.selected ? scale * 1.15 : scale);
      dummy.updateMatrix();
      put(v.mode + "s", "#ffffff");
      put(v.mode + (v.head ? "1" : "0"), "#ffffff");
      put(v.mode + (v.head ? "1" : "0") + "c", v.color);
      if (night) {
        const k = v.mode + (v.head ? "1" : "0");
        put(k + "g", "#ffffff");
        put(k + "l", v.flip ? "#ff5040" : "#ffffff"); // vu de l'autre bout, les phares deviennent des feux arrière
        if (v.head && !v.flip) put(v.mode + "b", "#ffffff");
      }
      if (v.selected && v.head && !v.flip) { halo.visible = true; halo.position.set(dummy.position.x, dummy.position.y, 0.4); halo.scale.setScalar(scale * (1 + 0.12 * Math.sin(Date.now() / 250))); }
    }
    for (const [key, mesh] of meshes) {
      mesh.count = used.get(key) ?? 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  const layer: maplibregl.CustomLayerInterface = {
    id: "vehicles-3d", type: "custom", renderingMode: "3d",
    onAdd(m, gl) {
      map = m;
      renderer ??= new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl as WebGL2RenderingContext, antialias: devicePixelRatio < 2 && !document.documentElement.dataset.q?.includes("eco") });
      renderer!.autoClear = false;
    },
    render(_gl, args) {
      camera.projectionMatrix = new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix as unknown as number[])
        .multiply(new THREE.Matrix4().makeTranslation(origin.x, origin.y, 0).scale(new THREE.Vector3(unit, unit, unit)));
      renderer!.resetState();
      renderer!.render(scene, camera);
    },
  };
  return { layer, update };
}
