// Véhicules 3D : un InstancedMesh par mode, rendu dans le contexte WebGL de MapLibre.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import * as maplibregl from "maplibre-gl";
import { MODES, type Mode } from "../types";

// Ombrage « peint » dans la géométrie : le dessus garde exactement la couleur de la ligne (comme les points et les badges).
const FACE = [0.62, 0.62, 0.45, 0.45, 1, 0.3];
function box(l: number, w: number, h: number, x: number, z: number, shade: number) {
  const g = new THREE.BoxGeometry(l, w, h).translate(x, 0, z);
  g.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count * 3 }, (_, i) => shade * FACE[Math.floor(i / 12)]), 3));
  return g;
}
/** Longueur selon +x, hauteur selon +z, en mètres */
function shape(mode: Mode) {
  const car = (x: number, l: number, w: number, h: number) => [
    box(l, w, h * 0.45, x, h * 0.3, 1), box(l * 0.92, w * 1.02, h * 0.28, x, h * 0.66, 0.12), // caisse, vitres
    box(l * 0.97, w * 0.92, h * 0.18, x, h * 0.88, 0.85), box(l * 0.75, w * 0.7, h * 0.12, x, h * 0.04, 0.06), // toit, bogies
  ];
  if (mode === "bus") return mergeGeometries([...car(0, 12, 3.2, 4), box(0.3, 2.6, 1.6, 6.1, 2.3, 0.3)]);
  if (mode === "tram") return mergeGeometries([...car(-9, 8.5, 3, 4), ...car(0, 8.5, 3, 4), ...car(9, 8.5, 3, 4), box(3, 0.2, 1.4, 0, 4.8, 0.3)]);
  if (mode === "other") return mergeGeometries(car(0, 7, 2.8, 3.6));
  const cars = mode === "metro" ? 3 : 4;
  return mergeGeometries(Array.from({ length: cars }, (_, i) => car((i - (cars - 1) / 2) * 15, 14, 3.6, 4.4)).flat());
}

export interface Placed { mode: Mode; lng: number; lat: number; bearing: number; color: string; selected: boolean }

export function vehicleLayer(center: [number, number]) {
  const origin = maplibregl.MercatorCoordinate.fromLngLat(center, 0);
  const unit = origin.meterInMercatorCoordinateUnits();
  const scene = new THREE.Scene(), camera = new THREE.Camera();
  const meshes = new Map<Mode, THREE.InstancedMesh>();
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  for (const m of MODES) {
    const mesh = new THREE.InstancedMesh(shape(m), material, 1500);
    mesh.setColorAt(0, new THREE.Color(0xffffff)); // attribut couleur créé avant le premier rendu
    mesh.count = 0; mesh.frustumCulled = false; meshes.set(m, mesh); scene.add(mesh);
  }
  const halo = new THREE.Mesh(new THREE.RingGeometry(16, 22, 48), new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
  halo.visible = false; scene.add(halo);
  const dummy = new THREE.Object3D(), color = new THREE.Color();
  let renderer: THREE.WebGLRenderer | undefined, map: maplibregl.Map;

  function update(list: Placed[], zoom: number) {
    const scale = Math.max(innerWidth < 768 ? 1.9 : 1.3, 1.5 * 2 ** (16.3 - zoom));
    const used = new Map<Mode, number>();
    halo.visible = false;
    for (const v of list) {
      const mesh = meshes.get(v.mode)!, n = used.get(v.mode) ?? 0;
      if (n >= 1500) continue;
      const c = maplibregl.MercatorCoordinate.fromLngLat([v.lng, v.lat], 0);
      dummy.position.set((c.x - origin.x) / unit, (c.y - origin.y) / unit, 0.5);
      dummy.rotation.set(0, 0, ((v.bearing - 90) * Math.PI) / 180);
      dummy.scale.setScalar(v.selected ? scale * 1.35 : scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
      mesh.setColorAt(n, color.set(v.color));
      used.set(v.mode, n + 1);
      if (v.selected) { halo.visible = true; halo.position.set(dummy.position.x, dummy.position.y, 1); halo.scale.setScalar(scale * (1 + 0.12 * Math.sin(Date.now() / 250))); }
    }
    for (const [m, mesh] of meshes) {
      mesh.count = used.get(m) ?? 0;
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
