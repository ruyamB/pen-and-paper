// Motivated lighting: every light on a character comes from a practical the audience can see.
//
// For each shot we score the set's practicals at the subject's head (power over distance falloff),
// then split them by where they sit relative to the camera:
//   KEY  - the strongest practical in front of / beside the subject  (its colour, its direction, its flicker)
//   RIM  - the strongest practical behind the subject                (edge light that separates them from the set)
//   FILL - bounce: the hemisphere light, tinted by the key's colour mixed with the room/sky ambience
// The look sets only the ratios (soft = gentle 1:2, harsh/noir = hard 1:8+), never the direction.
import * as THREE from "three";
import { LOOKS } from "./look.js";

const _v = new THREE.Vector3();

function score(p, head) {
  if (p.kind === "sky") return { p, dir: p.pos.clone().normalize(), c: p.power, d: Infinity };
  const dir = p.pos.clone().sub(head), d = dir.length();
  return { p, dir: dir.normalize(), c: p.power / (1 + (d / p.reach) ** 2), d };
}

// keep a key readable as modelling light: not straight down, not from the floor
function shape(dir, kind) {
  const el = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
  const lo = kind === "sky" ? 0.12 : 0.15, hi = kind === "hard" ? 1.05 : 0.9;
  const e = THREE.MathUtils.clamp(el, lo, hi), h = Math.hypot(dir.x, dir.z) || 1;
  return new THREE.Vector3((dir.x / h) * Math.cos(e), Math.sin(e), (dir.z / h) * Math.cos(e)).normalize();
}

function spot(color, castShadow) {
  const s = new THREE.SpotLight(color, 0, 0, 0.55, 0.85, 0);
  s.castShadow = castShadow;
  if (castShadow) { s.shadow.mapSize.set(1024, 1024); s.shadow.bias = -0.0006; s.shadow.normalBias = 0.04; s.shadow.camera.near = 1; s.shadow.camera.far = 60; }
  return s;
}

const NEON = [["#ff3dbb", [-6.5, 5.5, -4.5]], ["#29e0ff", [6.5, 4.5, -3.5]]];

export function buildRig(set, look, subjPos, subjH, world, camDir = new THREE.Vector3(0, 0, 1)) {
  const L = (LOOKS[look] || LOOKS.virtual).light;
  const head = subjPos.clone().add(new THREE.Vector3(0, subjH * 0.85, 0));
  const pracs = [...(set.practicals || [])];

  if (L.neon) { // neon look: real tubes in frame, so their colour on the face is motivated
    for (const [c, off] of NEON) {
      const pos = subjPos.clone().add(new THREE.Vector3(...off));
      const tube = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.2, 0.25), new THREE.MeshBasicMaterial({ color: c, toneMapped: false }));
      tube.position.copy(pos); world.add(tube);
      pracs.push({ pos, color: new THREE.Color(c), power: 1.4, reach: 10, kind: "hard", name: "neon" });
    }
  }
  if (!pracs.length) pracs.push({ pos: new THREE.Vector3(30, 60, 50), color: new THREE.Color("#ffffff"), power: 1, kind: "sky", name: "default" });

  const cam = camDir.clone().setY(0).normalize();
  const scored = pracs.map((p) => score(p, head)).sort((a, b) => b.c - a.c);
  const front = scored.filter((s) => s.dir.clone().setY(0).normalize().dot(cam) > -0.3);
  const back = scored.filter((s) => s.dir.clone().setY(0).normalize().dot(cam) <= -0.3);
  let key = front[0], rim = back[0];
  if (!key) { key = scored[0]; rim = scored[1] && scored[1] !== key ? scored[1] : null; } // only back lights: silhouette + bounce
  if (rim && rim.c < key.c * 0.12) rim = null;
  const backlit = !front.length;

  const night = set.night || (set.indoor && key.p.kind !== "soft" && key.p.name !== "window");
  const keyLevel = L.key * (backlit ? 0.35 : 1) * (night ? 0.9 : 1);
  // cheat the key: keep the side the practical is on, but swing it toward the lens so the face reads
  // (how film crews light a face "motivated" by a lamp that is really beside the actor)
  const cheat = L.cheat ?? 0.45, flat = key.dir.clone().setY(0).normalize();
  const swung = flat.lerp(cam, cheat).normalize();
  const keyDir = shape(new THREE.Vector3(swung.x, key.dir.y, swung.z).normalize(), key.p.kind);
  const kL = spot(key.p.color, true);
  kL.penumbra = key.p.kind === "hard" ? 0.35 : key.p.kind === "soft" ? 1 : 0.8;
  world.add(kL, kL.target);

  let rL = null, rimDir = null;
  if (rim) {
    rimDir = shape(rim.dir, rim.p.kind);
    rL = spot(rim.p.color, false); rL.angle = 0.4; rL.penumbra = 0.6;
    world.add(rL, rL.target);
  }

  // fill: tint the hemisphere toward the key (light bounces off the room in the key's colour)
  const ambient = set.hemi.color.clone().lerp(key.p.color, set.indoor ? 0.45 : 0.25);
  if (L.hemiColor) ambient.lerp(new THREE.Color(L.hemiColor), 0.5);
  const hemiBase = set.hemi.intensity;
  set.hemi.color.copy(ambient);

  // the set's sun is the key when the key IS the sky; otherwise it stays as weak environment light
  const skyKey = key.p.kind === "sky";
  if (set.sun) set.sun.intensity *= skyKey ? 0.35 : 0.5;

  const report = `key ${key.p.name}${rim ? `, rim ${rim.p.name}` : ""}`;
  return {
    report,
    update(T, subj) {
      const lvK = key.p.level ? key.p.level(T) : 1, lvR = rim && rim.p.level ? rim.p.level(T) : 1;
      const h = subj.clone().add(new THREE.Vector3(0, subjH * 0.8, 0));
      const dk = key.d === Infinity || !isFinite(key.d) ? 16 : THREE.MathUtils.clamp(key.d, 6, 16);
      kL.position.copy(h).addScaledVector(keyDir, dk); kL.target.position.copy(h).add(new THREE.Vector3(0, -subjH * 0.35, 0));
      kL.intensity = 2.3 * keyLevel * lvK * (skyKey ? 1.1 : 1);
      if (rL) {
        rL.position.copy(h).addScaledVector(rimDir, 12); rL.target.position.copy(h);
        rL.intensity = 3.2 * L.rim * Math.min(1, rim.c / key.c + 0.35) * lvR;
      }
      set.hemi.intensity = Math.max(L.minFill, hemiBase * L.fill) * (0.75 + 0.25 * lvK);
    },
  };
}
