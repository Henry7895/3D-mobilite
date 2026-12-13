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

/** Ombrage « peint » : le dessus garde la couleur de la ligne (comme les badges). */
function paint(g: THREE.BufferGeometry, tone: number) {
  const out = g.index ? g.toNonIndexed() : g;
  out.deleteAttribute("uv");
  out.computeVertexNormals();
  const n = out.attributes.normal, colors = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const light = n.getZ(i) > 0.5 ? 1 : 0.6 + 0.12 * n.getX(i) + 0.14 * n.getY(i);
    colors.fill(tone * light, i * 3, i * 3 + 3);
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
const slab = (l: number, w: number, nose: number, z0: number, z1: number, tone: number) =>
  paint(new THREE.ExtrudeGeometry(outline(l, w, nose), { depth: z1 - z0, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, z0), tone);
const box = (l: number, w: number, h: number, x: number, y: number, z: number, tone: number) => paint(new THREE.BoxGeometry(l, w, h).translate(x, y, z), tone);

function car(mode: Mode, head: boolean) {
  const { l, w, h, nose: n } = SPEC[mode], nose = head ? n : 0.2;
  const parts = [
    slab(l * 0.97, w * 0.9, nose * 0.9, 0.45, 0.9, 0.16), // bas de caisse
    slab(l, w, nose, 0.9, h * 0.5, 1),
    slab(l - 0.12, w - 0.1, nose, h * 0.5, h * 0.79, 0.14), // vitrage
    slab(l, w, nose, h * 0.79, h * 0.93, 1),
    slab(l * 0.9, w * 0.74, nose, h * 0.93, h, 0.82), // toit
  ];
  // montants entre les vitres
  for (let x = -l / 2 + 1.6; x < l / 2 - Math.max(nose, 1.2); x += 2.3) parts.push(box(0.22, w + 0.02, h * 0.29, x, 0, h * 0.645, 0.9));
  // blocs de climatisation
  parts.push(box(l * 0.22, w * 0.45, 0.28, -l * 0.2, 0, h + 0.12, 0.6), box(l * 0.16, w * 0.45, 0.28, l * 0.14, 0, h + 0.12, 0.6));
  for (const x of [-l * 0.32, l * 0.3]) for (const y of [-w * 0.45, w * 0.45])
    parts.push(paint(new THREE.CylinderGeometry(0.55, 0.55, 0.35, 10).translate(x, y, 0.55), 0.07));
  if (head) for (const y of [-w * 0.24, w * 0.24]) parts.push(box(0.16, 0.45, 0.28, l / 2 + 0.02, y, 1.35, 6)); // phares
  return mergeGeometries(parts);
}

export interface Placed { mode: Mode; lng: number; lat: number; bearing: number; color: string; selected: boolean; head: boolean; flip: boolean }

export function vehicleLayer(center: [number, number]) {
  const origin = maplibregl.MercatorCoordinate.fromLngLat(center, 0);
  const unit = origin.meterInMercatorCoordinateUnits();
  const scene = new THREE.Scene(), camera = new THREE.Camera();
  const meshes = new Map<string, THREE.InstancedMesh>();
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const shadowMaterial = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  const instanced = (key: string, g: THREE.BufferGeometry, m: THREE.Material, max: number) => {
    const mesh = new THREE.InstancedMesh(g, m, max);
    mesh.setColorAt(0, new THREE.Color(0xffffff)); // attribut couleur créé avant le premier rendu
    mesh.count = 0; mesh.frustumCulled = false; meshes.set(key, mesh); scene.add(mesh);
  };
  for (const m of MODES) {
    instanced(m + "1", car(m, true), material, 1500);
    if (SPEC[m].cars > 2) instanced(m + "0", car(m, false), material, 3000);
    instanced(m + "s", new THREE.ShapeGeometry(outline(SPEC[m].l + 1.2, SPEC[m].w + 1.4, 1)), shadowMaterial, 4000);
  }
  const halo = new THREE.Mesh(new THREE.RingGeometry(14, 19, 48), new THREE.MeshBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
  halo.visible = false; scene.add(halo);
  const dummy = new THREE.Object3D(), color = new THREE.Color();
  let renderer: THREE.WebGLRenderer | undefined, map: maplibregl.Map;

  function update(list: Placed[], zoom: number) {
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
      put(v.mode + (v.head ? "1" : "0"), v.color);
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
      renderer ??= new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true });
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
