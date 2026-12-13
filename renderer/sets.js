// Sets (places) built from boxes, plus time-of-day lighting and sky.
import * as THREE from "three";
import { rng } from "./avatar.js";

export const SETS = ["town_square", "street", "school", "classroom", "throne_hall", "corridor", "bedroom", "park", "stage", "shop", "house", "void",
  "forest", "hospital", "office", "apartment", "rooftop", "car", "abandoned_house", "cafe"];
export const TIMES = ["day", "sunset", "night"];
const INDOOR = new Set(["classroom", "throne_hall", "corridor", "bedroom", "shop", "stage", "hospital", "office", "apartment", "abandoned_house", "cafe"]);

const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...o });
function B(g, w, h, d, m, x, y, z, shadow = true) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z); b.castShadow = shadow; b.receiveShadow = true; g.add(b); return b;
}
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
export function textTexture(text, { w = 1024, h = 384, bg = "#14161f", fg = "#ffd84a", border = "#f5c242", font = "Arial Black" } = {}) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    if (border) { g.strokeStyle = border; g.lineWidth = 22; g.strokeRect(11, 11, w - 22, h - 22); }
    let size = h * 0.55; g.font = `${size}px "${font}"`;
    while (g.measureText(text).width > w * 0.86 && size > 20) { size -= 6; g.font = `${size}px "${font}"`; }
    g.fillStyle = fg; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, w / 2, h / 2 + size * 0.05);
  });
}
const windowsTex = (wall, lit) => canvasTex(256, 512, (g, w, h) => {
  g.fillStyle = wall; g.fillRect(0, 0, w, h);
  for (let y = 30; y < h - 60; y += 80) for (let x = 28; x < w - 40; x += 72) {
    g.fillStyle = lit && ((x * 7 + y * 3) % 5 < 3) ? "#ffd479" : "#2c3e57"; g.fillRect(x, y, 44, 52);
  }
  g.fillStyle = "#3b2a20"; g.fillRect(w / 2 - 30, h - 80, 60, 80);
});
const tiles = (a, b, n = 8) => canvasTex(512, 512, (g, w) => {
  const s = w / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.fillStyle = (i + j) % 2 ? a : b; g.fillRect(i * s, j * s, s, s); }
});
const plain = (base, noise = 10) => canvasTex(256, 256, (g, w) => {
  g.fillStyle = base; g.fillRect(0, 0, w, w); const r = rng(base);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${r() < 0.5 ? "0,0,0" : "255,255,255"},${r() * noise / 100})`; g.fillRect(r() * w, r() * w, 3, 3); }
});

function ground(g, tex, size = 200, repeat = 40) {
  if (tex.wrapS !== THREE.RepeatWrapping) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; }
  tex.repeat.set(repeat, repeat);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
  m.rotation.x = -Math.PI / 2; m.receiveShadow = true; g.add(m); return m;
}
function tree(g, x, z, s = 1) {
  B(g, 0.8 * s, 3 * s, 0.8 * s, M("#6b4a2b"), x, 1.5 * s, z);
  B(g, 3.2 * s, 2.6 * s, 3.2 * s, M("#3f9b4a"), x, 4 * s, z);
  B(g, 2.2 * s, 1.6 * s, 2.2 * s, M("#4fb85b"), x, 5.8 * s, z);
}
// A practical is a visible light source in the set. The shot's key, rim and fill are built from these (see light.js),
// so a character is always lit by something the audience can see: colour, direction and flicker all match.
function prac(ctx, pos, color, power, o = {}) {
  ctx.practicals.push({ pos: new THREE.Vector3(...pos), color: new THREE.Color(color), power, reach: o.reach || 8, kind: o.kind || "point", level: o.level || null, name: o.name || "" });
}
function lamp(g, x, z, ctx) {
  const night = ctx.night;
  B(g, 0.25, 5, 0.25, M("#2d2d33"), x, 2.5, z);
  B(g, 0.8, 0.5, 0.8, M("#fff2c0", { emissive: night ? "#ffd27a" : "#000", emissiveIntensity: 2 }), x, 5.1, z, false);
  if (night) { const l = new THREE.PointLight("#ffcf7a", 30, 16, 1.6); l.position.set(x, 4.6, z); ctx.lights.push(l); g.add(l);
    prac(ctx, [x, 4.8, z], "#ffcf7a", 1.1, { reach: 9, name: "street lamp" }); }
}
function building(g, x, z, w, h, d, color, night, rotY = 0) {
  const tex = windowsTex(color, night); tex.wrapS = THREE.RepeatWrapping; tex.repeat.set(Math.max(1, Math.round(w / 4)), Math.max(1, Math.round(h / 8)));
  const side = M(color), face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, emissiveMap: night ? tex : null, emissive: night ? "#ffffff" : "#000", emissiveIntensity: night ? 0.35 : 0 });
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [side, side, M(color), side, face, side]);
  b.position.set(x, h / 2, z); b.rotation.y = rotY; b.castShadow = b.receiveShadow = true; g.add(b);
  B(g, w + 0.6, 0.5, d + 0.6, M("#555a66"), x, h + 0.25, z).rotation.y = rotY;
}
const PASTEL = ["#e8a0a0", "#a0c4e8", "#f0d890", "#b0e0b0", "#d8b0e8", "#f0b880", "#c8c8c8", "#e8e0d0"];

function room(g, w, d, h, wallC, floorTex) {
  ground(g, floorTex, Math.max(w, d) + 2, (Math.max(w, d) + 2) / 4);
  const wm = new THREE.MeshStandardMaterial({ map: plain(wallC, 6), roughness: 0.9 });
  B(g, w, h, 0.5, wm, 0, h / 2, -d / 2, false);
  B(g, 0.5, h, d, wm, -w / 2, h / 2, 0, false);
  B(g, 0.5, h, d, wm, w / 2, h / 2, 0, false);
  B(g, w, 0.4, d, M("#f4f1ea"), 0, h, 0, false);
}

// ---------- the sets ----------
const BUILDERS = {
  town_square(g, ctx) {
    ground(g, tiles("#a9a49b", "#b8b3aa"), 200, 50);
    const r = rng("town");
    B(g, 6, 0.8, 6, M("#9c9c9c"), 0, 0.4, -10); B(g, 1.2, 3, 1.2, M("#9c9c9c"), 0, 1.5, -10);
    B(g, 5.2, 0.2, 5.2, M("#4aa3df", { roughness: 0.1, metalness: 0.2 }), 0, 0.85, -10);
    for (let i = 0; i < 9; i++) { const a = -Math.PI * 0.95 + (i / 8) * Math.PI * 0.9; const R = 24;
      building(g, Math.cos(a) * R, Math.sin(a) * R * 0.75 - 6, 7 + r() * 3, 7 + r() * 9, 6, PASTEL[i % PASTEL.length], ctx.night, -a - Math.PI / 2); }
    tree(g, -11, -3); tree(g, 11, -4); tree(g, -14, 4, 0.9); tree(g, 14, 3, 1.1);
    lamp(g, -6.5, -1, ctx); lamp(g, 6.5, -1, ctx);
    B(g, 3, 0.4, 1, M("#7b5230"), -8, 0.8, 2); B(g, 3, 0.4, 1, M("#7b5230"), 8, 0.8, 2);
  },
  street(g, ctx) {
    ground(g, plain("#8f8f8f", 8), 200, 40);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(10, 200), new THREE.MeshStandardMaterial({ map: canvasTex(128, 512, (x, w, h) => {
      x.fillStyle = "#3c3d42"; x.fillRect(0, 0, w, h); x.fillStyle = "#e8e2a0"; for (let y = 0; y < h; y += 128) x.fillRect(w / 2 - 4, y, 8, 64); }, [1, 25]), roughness: 0.95 }));
    road.rotation.x = -Math.PI / 2; road.position.y = 0.01; road.receiveShadow = true; g.add(road);
    const r = rng("street");
    for (let side of [-1, 1]) for (let i = 0; i < 9; i++) {
      const w = 7 + r() * 2; building(g, side * 13, 4 - i * 10, 6, 8 + r() * 12, w, PASTEL[(i + (side > 0 ? 3 : 0)) % PASTEL.length], ctx.night, side * -Math.PI / 2);
      if (i % 2 === 0) lamp(g, side * 6.2, 2 - i * 10, ctx);
    }
    B(g, 2.2, 1.4, 4.4, M("#d93838", { roughness: 0.3 }), -3.2, 0.9, -12); B(g, 2, 0.9, 2.2, M("#9fd3ff", { roughness: 0.1 }), -3.2, 1.9, -12.3);
  },
  school(g, ctx) {
    ground(g, plain("#5daa4f", 12), 200, 50);
    B(g, 8, 0.05, 30, M("#c9c3b5"), 0, 0.03, -8);
    building(g, 0, -20, 34, 11, 8, "#b5523b", ctx.night);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(12, 2.4), new THREE.MeshStandardMaterial({ map: textTexture("SCHOOL", { bg: "#f4efe2", fg: "#20314f", border: "#20314f" }) }));
    sign.position.set(0, 9.2, -15.9); g.add(sign);
    B(g, 0.25, 10, 0.25, M("#ccc"), 9, 5, -12);
    B(g, 3, 2, 0.1, M("#3d7be0"), 10.6, 9, -12);
    const bus = new THREE.Group(); g.add(bus); bus.position.set(-9, 0, -6); bus.rotation.y = 0.5;
    B(bus, 3, 3, 10, M("#f2b705", { roughness: 0.4 }), 0, 2.1, 0); B(bus, 3.05, 1, 9, M("#26313f"), 0, 2.9, -0.3);
    for (const z of [-3.3, 3.3]) for (const x of [-1.5, 1.5]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.4, 12), M("#111")); w.rotation.z = Math.PI / 2; w.position.set(x, 0.6, z); bus.add(w); }
    tree(g, 13, -6); tree(g, -15, -14);
  },
  classroom(g, ctx) {
    room(g, 22, 20, 9, "#e9dfc7", plain("#b98a5a", 12));
    B(g, 12, 4.5, 0.3, M("#24453a"), 0, 4.6, -9.6, false);
    B(g, 12.6, 0.3, 0.6, M("#8a6a44"), 0, 2.3, -9.4);
    const desk = M("#d9b27c"), chair = M("#3d6fb6");
    for (const x of [-7.5, -4.5, 4.5, 7.5]) for (const z of [-4, 0, 4]) { B(g, 2.2, 0.2, 1.6, desk, x, 2.2, z); B(g, 0.2, 2.1, 1.4, desk, x, 1.05, z); B(g, 1.4, 0.2, 1.4, chair, x, 1.3, z + 1.6); }
    for (const x of [-5, 5]) { const l = new THREE.Mesh(new THREE.BoxGeometry(4, 0.1, 1), M("#fff", { emissive: "#fff8e8", emissiveIntensity: 2 })); l.position.set(x, 8.75, 0); g.add(l); }
    B(g, 0.2, 3, 5, M("#9fd3ff", { emissive: ctx.night ? "#1a2a55" : "#bfe6ff", emissiveIntensity: 0.6 }), -10.7, 5, -2, false);
    for (const x of [-5, 5]) prac(ctx, [x, 8.6, 0], "#fff4e2", 0.7, { reach: 9, kind: "soft", name: "ceiling panel" });
    prac(ctx, [-10.5, 5, -2], ctx.night ? "#5a70b0" : "#d8ecff", ctx.night ? 0.35 : 1.4, { reach: 14, kind: "soft", name: "window" });
  },
  throne_hall(g, ctx) {
    ground(g, tiles("#e9e4da", "#2b2b33", 6), 60, 6);
    B(g, 4, 0.06, 40, M("#9e1b2a"), 0, 0.03, -6);
    const marble = M("#e8e2d6", { roughness: 0.35 }), gold = M("#f5c242", { metalness: 0.8, roughness: 0.3, emissive: "#3a2600" });
    for (const z of [3, -3, -9, -15]) for (const x of [-7, 7]) { B(g, 1.8, 16, 1.8, marble, x, 8, z); B(g, 2.4, 0.6, 2.4, gold, x, 0.3, z); B(g, 2.4, 0.6, 2.4, gold, x, 15.7, z); }
    B(g, 30, 22, 0.5, M("#3a2b4a"), 0, 11, -22, false);
    B(g, 14, 2.4, 6, marble, 0, 1.2, -16);
    for (const x of [-4.2, 0, 4.2]) { B(g, 2.6, 0.4, 2.2, gold, x, 3.3, -15.5); B(g, 2.6, 5, 0.4, gold, x, 5.6, -16.6); B(g, 0.4, 1.2, 2.2, gold, x - 1.3, 4, -15.5); B(g, 0.4, 1.2, 2.2, gold, x + 1.3, 4, -15.5); }
    for (const x of [-12, 12]) { B(g, 0.5, 22, 30, M("#2c2238"), x, 11, -6, false); }
    for (const [x, z] of [[-6, -14], [6, -14], [-6, 0], [6, 0]]) { const l = new THREE.PointLight("#ffbe6b", 60, 22, 1.5); l.position.set(x, 9, z); g.add(l); ctx.lights.push(l);
      B(g, 0.5, 0.5, 0.5, M("#ffcf8a", { emissive: "#ffb347", emissiveIntensity: 3 }), x, 9.4, z, false); prac(ctx, [x, 9, z], "#ffbe6b", 1.0, { reach: 10, name: "brazier" }); }
    ctx.anchors.throne = [[-4.2, 3.5, -15.3], [0, 3.5, -15.3], [4.2, 3.5, -15.3]];
  },
  corridor(g, ctx) {
    ground(g, tiles("#3b3442", "#2d2734", 4), 120, 30);
    const wall = M("#4a3f55"), pil = M("#6b5d7a");
    B(g, 0.5, 12, 120, wall, -5, 6, -50, false); B(g, 0.5, 12, 120, wall, 5, 6, -50, false); B(g, 10, 0.5, 120, M("#2a2333"), 0, 12, -50, false);
    for (let z = 4; z > -60; z -= 8) { B(g, 1, 12, 1, pil, -4.4, 6, z); B(g, 1, 12, 1, pil, 4.4, 6, z);
      for (const x of [-4.1, 4.1]) { B(g, 0.3, 0.6, 0.3, M("#ffb347", { emissive: "#ff8a1f", emissiveIntensity: 3 }), x, 6.5, z - 4, false);
        const l = new THREE.PointLight("#ff9a3d", 14, 10, 1.6); l.position.set(x * 0.8, 6.5, z - 4); g.add(l); ctx.lights.push(l);
        prac(ctx, [x * 0.9, 6.5, z - 4], "#ff9a3d", 0.75, { reach: 6, name: "torch", level: (T) => 0.85 + 0.15 * Math.sin(T * 13 + z) * Math.sin(T * 7.7 + x) }); } }
    B(g, 8, 10, 0.6, M("#f5c242", { metalness: 0.9, roughness: 0.25, emissive: "#c98a10", emissiveIntensity: 0.8 }), 0, 5, -62);
    const l = new THREE.PointLight("#ffd27a", 120, 40, 1.4); l.position.set(0, 6, -58); g.add(l); ctx.lights.push(l);
    prac(ctx, [0, 6, -58], "#ffd27a", 3.0, { reach: 40, name: "golden doors" });
  },
  bedroom(g, ctx) {
    room(g, 16, 16, 8, "#bcd3ee", plain("#c99a6b", 10));
    B(g, 4, 1.2, 6.5, M("#6a4a3a"), -5, 0.6, -4.5); B(g, 3.8, 0.5, 4.5, M("#e05a6a"), -5, 1.45, -3.6); B(g, 2.6, 0.5, 1.2, M("#fff"), -5, 1.5, -7);
    B(g, 4.4, 0.25, 2, M("#8a6a44"), 4.5, 2.6, -7); B(g, 0.2, 2.5, 1.6, M("#8a6a44"), 2.6, 1.3, -7); B(g, 0.2, 2.5, 1.6, M("#8a6a44"), 6.4, 1.3, -7);
    B(g, 2.6, 1.6, 0.15, M("#111", { emissive: "#58b5ff", emissiveIntensity: 1.5 }), 4.5, 3.7, -7.6, false);
    B(g, 2.2, 3, 0.1, M("#f2b705"), 0, 5, -7.7, false); B(g, 2, 2.4, 0.1, M("#7d4fd1"), -2.8, 5.2, -7.7, false);
    B(g, 6, 0.05, 4, M("#e8c860"), 0, 0.03, 0);
    B(g, 0.1, 3.4, 4, M("#bfe3ff", { emissive: ctx.night ? "#16244a" : "#e6f4ff", emissiveIntensity: 0.7 }), -7.7, 4.6, 1.5, false);
    prac(ctx, [4.5, 3.7, -7.3], "#58b5ff", ctx.night ? 1.3 : 0.35, { reach: 6, kind: "soft", name: "monitor" });
    prac(ctx, [-7.5, 4.6, 1.5], ctx.night ? "#6f86c8" : "#e8f4ff", ctx.night ? 0.3 : 1.4, { reach: 14, kind: "soft", name: "window" });
  },
  park(g, ctx) {
    ground(g, plain("#5daa4f", 14), 200, 50);
    const pond = new THREE.Mesh(new THREE.CircleGeometry(5, 24), M("#3f8fd6", { roughness: 0.1, metalness: 0.3 })); pond.rotation.x = -Math.PI / 2; pond.position.set(7, 0.02, -9); g.add(pond);
    B(g, 3, 0.05, 40, M("#d8c9a3"), -1, 0.02, -10);
    const r = rng("park"); for (let i = 0; i < 14; i++) tree(g, (r() < 0.5 ? -1 : 1) * (8 + r() * 14), -4 - r() * 30, 0.8 + r() * 0.5);
    B(g, 3, 0.4, 1, M("#7b5230"), -5, 0.9, -3); B(g, 3, 1, 0.2, M("#7b5230"), -5, 1.4, -3.5);
    lamp(g, -3, -6, ctx);
  },
  stage(g, ctx) {
    ground(g, plain("#2a2a32", 6), 80, 20);
    B(g, 22, 1, 12, M("#5a3b28"), 0, -0.5, -2);
    B(g, 24, 16, 0.5, M("#8e1426"), 0, 8, -8, false);
    for (const x of [-11, 11]) B(g, 2, 16, 1, M("#6e0f1d"), x, 8, -7.5);
    for (const x of [-5, 0, 5]) { const s = new THREE.SpotLight("#fff1d6", 400, 30, 0.45, 0.5, 1.2); s.position.set(x, 14, 6); s.target.position.set(x * 0.4, 0, -1); g.add(s); g.add(s.target); ctx.lights.push(s);
      prac(ctx, [x, 14, 6], "#fff1d6", 2.2, { reach: 20, kind: "hard", name: "stage spot" }); }
  },
  shop(g, ctx) {
    room(g, 18, 16, 8, "#f1e6c8", tiles("#ddd", "#f4f4f4", 8));
    B(g, 8, 2.4, 1.8, M("#3d6fb6"), 0, 1.2, -4); B(g, 8.2, 0.2, 2, M("#eee"), 0, 2.5, -4);
    const r = rng("shop"), cols = ["#e53935", "#fdd835", "#43a047", "#1e88e5", "#fb8c00"];
    for (const x of [-6, 6]) for (let y = 1; y < 6; y += 1.6) { B(g, 0.6, 0.12, 5, M("#8a6a44"), x + (x < 0 ? -2 : 2), y, -2);
      for (let k = 0; k < 4; k++) B(g, 0.5, 0.8, 0.8, M(cols[Math.floor(r() * 5)]), x + (x < 0 ? -2 : 2), y + 0.46, -4 + k * 1.3); }
    B(g, 3, 6, 2, M("#ddeeff", { emissive: "#9fd3ff", emissiveIntensity: 0.5 }), 6, 3, -7);
    B(g, 10, 0.1, 1.2, M("#fff", { emissive: "#fffaf0", emissiveIntensity: 2 }), 0, 7.75, -1, false);
    prac(ctx, [0, 7.6, -1], "#fff6e6", 0.9, { reach: 10, kind: "soft", name: "ceiling strip" });
    prac(ctx, [6, 3, -5.8], "#9fd3ff", 0.45, { reach: 5, kind: "soft", name: "fridge" });
  },
  house(g, ctx) {
    ground(g, plain("#5daa4f", 12), 200, 50);
    B(g, 3, 0.05, 12, M("#c9c3b5"), 0, 0.03, -5);
    const h = new THREE.Group(); h.position.set(0, 0, -16); g.add(h);
    building(h, 0, 0, 14, 7, 9, "#f0d890", ctx.night);
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 6.5, 4, 4, 1), M("#a33b2f")); roof.rotation.y = Math.PI / 4; roof.scale.set(1.5, 1, 1); roof.position.set(0, 9, 0); roof.castShadow = true; h.add(roof);
    for (let x = -14; x <= 14; x += 1.4) if (Math.abs(x) > 2) B(g, 0.25, 1.3, 0.25, M("#fff"), x, 0.65, -9);
    B(g, 28, 0.2, 0.2, M("#fff"), 0, 1.1, -9);
    B(g, 0.2, 1.4, 0.2, M("#555"), 3, 0.7, -8); B(g, 0.8, 0.6, 1, M("#3d7be0"), 3, 1.6, -8);
    tree(g, -9, -12); tree(g, 10, -13, 1.2);
  },
  void(g) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(40, 48), new THREE.MeshStandardMaterial({ color: "#1d1d2a", roughness: 0.6, metalness: 0.2 }));
    m.rotation.x = -Math.PI / 2; m.receiveShadow = true; g.add(m);
  },
  forest(g, ctx) {
    ground(g, plain("#3e6b35", 18), 200, 50);
    B(g, 3, 0.05, 60, M("#6b5a3e"), 0, 0.02, -20);
    const r = rng("forest");
    for (let i = 0; i < 70; i++) {
      const x = (r() < 0.5 ? -1 : 1) * (2.8 + r() * 22), z = 6 - r() * 60, s = 0.8 + r() * 0.9;
      B(g, 0.7 * s, 4 * s, 0.7 * s, M("#4a3524"), x, 2 * s, z);
      for (let k = 0; k < 3; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry((2.6 - k * 0.6) * s, 2.6 * s, 4), M(k % 2 ? "#2f5d34" : "#27502c")); c.position.set(x, (3.6 + k * 1.6) * s, z); c.rotation.y = r(); c.castShadow = true; g.add(c); }
    }
    if (ctx.night) { const moon = new THREE.Mesh(new THREE.SphereGeometry(3, 16, 12), new THREE.MeshBasicMaterial({ color: "#f4f1d0" })); moon.position.set(-14, 34, -70); g.add(moon); }
    ctx.fog = [14, 70];
  },
  hospital(g, ctx) {
    room(g, 16, 16, 8, "#dfeef0", tiles("#e9eef0", "#dfe6e9", 8));
    B(g, 3.4, 1.4, 6.5, M("#d0d6da"), -3.5, 1.2, -4); B(g, 3.2, 0.4, 6.2, M("#ffffff"), -3.5, 2.05, -4); B(g, 2.2, 0.4, 1.2, M("#fff"), -3.5, 2.4, -6.6);
    B(g, 3.5, 0.15, 4, M("#8fb8de"), -3.5, 2.3, -3);
    const mon = canvasTex(256, 160, (x, w, h) => { x.fillStyle = "#06140c"; x.fillRect(0, 0, w, h); x.strokeStyle = "#39ff88"; x.lineWidth = 4; x.beginPath();
      for (let i = 0; i <= w; i += 4) { const k = i % 64; x.lineTo(i, h / 2 + (k > 24 && k < 30 ? -50 : k > 30 && k < 34 ? 30 : 0)); } x.stroke(); });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.1), new THREE.MeshBasicMaterial({ map: mon, toneMapped: false }));
    B(g, 0.2, 4, 0.2, M("#888"), 0.4, 2, -6.5); B(g, 2, 1.3, 0.5, M("#333"), 0.4, 4.2, -6.5); scr.position.set(0.4, 4.2, -6.24); g.add(scr);
    B(g, 0.1, 6, 7, M("#9fd0c8"), 3.2, 3.4, -3, false);
    for (const x of [-4, 4]) { const l = new THREE.Mesh(new THREE.BoxGeometry(3, 0.1, 1), M("#fff", { emissive: "#eefaff", emissiveIntensity: 2 })); l.position.set(x, 7.75, 0); g.add(l);
      prac(ctx, [x, 7.6, 0], "#eefaff", 0.8, { reach: 9, kind: "soft", name: "ceiling panel" }); }
    prac(ctx, [0.4, 4.2, -6.1], "#39ff88", 0.35, { reach: 4, kind: "soft", name: "heart monitor" });
    ctx.update = (T) => { mon.offset.x = (T * 0.35) % 1; mon.wrapS = THREE.RepeatWrapping; };
  },
  office(g, ctx) {
    room(g, 24, 20, 8, "#e6e6e2", tiles("#9aa3ad", "#a3acb6", 10));
    B(g, 22, 5, 0.2, M("#9fd3ff", { emissive: ctx.night ? "#0b1530" : "#cfe9ff", emissiveIntensity: 0.6 }), 0, 4, -9.6, false);
    const desk = M("#efefef"), dark = M("#2a2a2e");
    for (const x of [-7, -3.5, 3.5, 7]) for (const z of [-5, -1]) {
      B(g, 2.8, 0.15, 1.6, desk, x, 2.4, z); B(g, 0.15, 2.4, 1.4, dark, x - 1.3, 1.2, z); B(g, 0.15, 2.4, 1.4, dark, x + 1.3, 1.2, z);
      B(g, 1.6, 1, 0.12, M("#111", { emissive: "#5aa9ff", emissiveIntensity: 0.9 }), x, 3.1, z - 0.5, false); B(g, 2.8, 1.4, 0.1, M("#7d8a99"), x, 3.1, z - 0.82, false);
    }
    B(g, 0.8, 2.6, 0.8, M("#cde8ff", { roughness: 0.2 }), 10, 1.3, -7);
    for (const x of [-6, 0, 6]) { const l = new THREE.Mesh(new THREE.BoxGeometry(4, 0.1, 1.2), M("#fff", { emissive: "#ffffff", emissiveIntensity: 2 })); l.position.set(x, 7.75, -2); g.add(l);
      prac(ctx, [x, 7.6, -2], "#f4f8ff", 0.6, { reach: 9, kind: "soft", name: "ceiling panel" }); }
    prac(ctx, [0, 4, -9.4], ctx.night ? "#3a5598" : "#d6ecff", ctx.night ? 0.3 : 1.5, { reach: 16, kind: "soft", name: "window wall" });
    prac(ctx, [0, 3.1, -1.5], "#5aa9ff", ctx.night ? 0.8 : 0.15, { reach: 5, kind: "soft", name: "monitors" });
  },
  apartment(g, ctx) {
    room(g, 20, 16, 8, "#d9cbb8", plain("#a8835c", 10));
    B(g, 6, 1.2, 2.4, M("#5b6c8f"), -3.5, 0.9, -5.5); B(g, 6, 1.8, 0.6, M("#4b5b7c"), -3.5, 2.2, -6.6); B(g, 0.6, 1.6, 2.4, M("#4b5b7c"), -6.6, 1.5, -5.5);
    B(g, 3, 0.2, 1.6, M("#7a5634"), -3.5, 1.2, -2.6);
    B(g, 4.6, 2.6, 0.2, M("#111", { emissive: ctx.night ? "#4d7cff" : "#223", emissiveIntensity: ctx.night ? 1.4 : 0.3 }), 5, 3.6, -7.7, false);
    B(g, 4, 1.2, 1.2, M("#6b4a2b"), 5, 0.6, -7.2);
    B(g, 5, 3.4, 0.1, M("#bfe3ff", { emissive: ctx.night ? "#16244a" : "#cfeaff", emissiveIntensity: 0.7 }), -9.7, 4.6, -1, false).rotation.y = Math.PI / 2;
    B(g, 0.6, 3, 0.6, M("#5d8f4e"), 8.5, 1.5, -4);
    if (ctx.night) { const l = new THREE.PointLight("#ffcf8a", 25, 14, 1.5); l.position.set(-6, 5, -3); g.add(l); ctx.lights.push(l);
      B(g, 0.15, 4.6, 0.15, M("#333"), -6.5, 2.3, -3.5); B(g, 1.1, 0.8, 1.1, M("#fff1cf", { emissive: "#ffcf8a", emissiveIntensity: 2.5 }), -6.5, 4.9, -3.5, false);
      prac(ctx, [-6.5, 4.9, -3.5], "#ffcf8a", 0.9, { reach: 8, kind: "soft", name: "floor lamp" }); }
    prac(ctx, [5, 3.6, -7.4], "#4d7cff", ctx.night ? 1.0 : 0.12, { reach: 7, kind: "soft", name: "TV" });
    prac(ctx, [-9.5, 4.6, -1], ctx.night ? "#3b5aa0" : "#dff0ff", ctx.night ? 0.3 : 1.4, { reach: 14, kind: "soft", name: "window" });
  },
  rooftop(g, ctx) {
    ground(g, plain("#2b2b30", 6), 300, 30);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(24, 40, 20), M("#8d8d92")); roof.position.set(0, -20, -4); roof.receiveShadow = true; g.add(roof);
    g.children[0].position.y = -40;
    for (const x of [-12, 12]) B(g, 0.2, 1.4, 20, M("#555"), x, 0.7, -4);
    B(g, 24, 1.4, 0.2, M("#555"), 0, 0.7, -14);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 3, 16), M("#7a5a3a")); tank.position.set(7, 4.5, -10); g.add(tank);
    for (const [x, z] of [[5.5, -8.5], [8.5, -8.5], [5.5, -11.5], [8.5, -11.5]]) B(g, 0.2, 3, 0.2, M("#444"), x, 1.5, z);
    const r = rng("skyline");
    for (let i = 0; i < 40; i++) { const a = Math.PI * (1.05 + r() * 0.9), R = 40 + r() * 50, h = 20 + r() * 60;
      building(g, Math.cos(a) * R, Math.sin(a) * R - 10, 8 + r() * 6, h, 8, PASTEL[i % PASTEL.length], ctx.night); g.children.at(-2).position.y = h / 2 - 40; g.children.at(-1).position.y = h - 40 + 0.25; }
    if (ctx.night) prac(ctx, [0, 10, -60], "#ffb070", 0.5, { reach: 200, kind: "soft", name: "city glow" });
  },
  car(g, ctx) {
    BUILDERS.street(g, ctx);
    const shell = new THREE.Group(); g.add(shell);
    const body = M("#c0392b", { roughness: 0.35 }), dark = M("#1b1b1f"), glassM = new THREE.MeshStandardMaterial({ color: "#9fd3ff", transparent: true, opacity: 0.12, roughness: 0.05 });
    B(shell, 6.4, 0.3, 7, dark, 0, 0.45, -0.5); B(shell, 6.4, 0.3, 7, M("#5a5a60"), 0, 5.2, -0.5);
    for (const x of [-3.1, 3.1]) { B(shell, 0.25, 1.8, 7, body, x, 1.3, -0.5); B(shell, 0.25, 2.2, 0.4, body, x, 4, 2.8); B(shell, 0.25, 2.2, 0.4, body, x, 4, -3.8); }
    B(shell, 6.4, 1.2, 1.4, dark, 0, 1.8, 3.4);
    const ws = new THREE.Mesh(new THREE.PlaneGeometry(6, 2.8), glassM); ws.position.set(0, 3.8, 3.4); shell.add(ws);
    for (const x of [-1.55, 1.55]) { B(shell, 2.2, 0.6, 2.2, M("#2d2d33"), x, 1.1, -0.2); B(shell, 2.2, 3, 0.5, M("#2d2d33"), x, 2.3, -1.4); }
    ctx.anchors.seats = [[-1.55, 0.35, 0], [1.55, 0.35, 0]];
    B(shell, 2, 0.15, 0.4, M("#111", { emissive: "#7fd0ff", emissiveIntensity: ctx.night ? 1.5 : 0.2 }), -1.55, 2.5, 2.8, false);
    if (ctx.night) prac(ctx, [-1.55, 2.6, 2.6], "#7fd0ff", 0.5, { reach: 3, kind: "soft", name: "dashboard" });
    const road = g.children.find((c) => c.geometry?.type === "PlaneGeometry" && c.geometry.parameters.width === 10);
    ctx.update = (T) => { if (road) road.material.map.offset.y = (T * 0.6) % 1; shell.position.y = Math.sin(T * 9) * 0.03; };
  },
  abandoned_house(g, ctx) {
    room(g, 18, 18, 9, "#5a5048", plain("#4a3a2c", 22));
    const wood = M("#3d2e22");
    for (let i = 0; i < 6; i++) { const b = B(g, 4, 0.5, 0.15, wood, -4 + i * 0.3, 5 + i * 0.6, -8.6, false); b.rotation.z = (i % 2 ? 0.3 : -0.25); }
    B(g, 4, 4.4, 0.1, M("#0b0f1a", { emissive: "#1a2440", emissiveIntensity: 0.5 }), -4, 5.6, -8.7, false);
    B(g, 2.4, 1.2, 1.6, M("#4b3a2e"), 4, 0.6, -5); B(g, 0.3, 2.6, 1.6, M("#4b3a2e"), 5.1, 1.6, -5);
    const chair = B(g, 1.4, 0.2, 1.4, wood, -2, 0.15, -3); chair.rotation.z = 1.4;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), new THREE.MeshBasicMaterial({ color: "#ffd9a0" })); bulb.position.set(0, 7.6, -1); g.add(bulb);
    B(g, 0.04, 1.2, 0.04, M("#111"), 0, 8.3, -1);
    const l = new THREE.PointLight("#ffcf8a", 40, 16, 1.4); l.position.set(0, 7.3, -1); l.castShadow = true; g.add(l); ctx.lights.push(l);
    const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(Array.from({ length: 600 }, (_, i) => (rng("d" + i)() - 0.5) * (i % 3 === 1 ? 8 : 16) + (i % 3 === 1 ? 4 : 0))), 3)),
      new THREE.PointsMaterial({ color: "#d8c8a8", size: 0.05, transparent: true, opacity: 0.6 })); g.add(dust);
    const flick = (T) => (Math.sin(T * 23) + Math.sin(T * 7.3) > 1.6 ? 0.15 : 1);
    prac(ctx, [0, 7.3, -1], "#ffcf8a", 1.3, { reach: 8, kind: "hard", name: "bare bulb", level: flick });
    prac(ctx, [-4, 5.6, -8.5], "#4a6aa8", 0.5, { reach: 12, kind: "soft", name: "boarded window" });
    ctx.update = (T) => { const f = flick(T); l.intensity = 40 * f; bulb.material.color.set(f < 1 ? "#3a3020" : "#ffd9a0"); dust.rotation.y = T * 0.02; };
  },
  cafe(g, ctx) {
    room(g, 20, 16, 8, "#e8d2b0", tiles("#c79a6b", "#b98a5a", 10));
    B(g, 8, 2.4, 1.6, M("#5b3a24"), -4, 1.2, -6); B(g, 8.2, 0.2, 1.8, M("#2b2b2b"), -4, 2.5, -6);
    B(g, 1.2, 1.4, 0.8, M("#b0b0b0", { metalness: 0.6, roughness: 0.3 }), -6, 3.3, -6.3);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(6, 2.4), new THREE.MeshStandardMaterial({ map: textTexture("MENU", { bg: "#1f2a22", fg: "#f4efe2", border: "#c9a227" }) }));
    board.position.set(-4, 5.6, -7.7); g.add(board);
    for (const [x, z] of [[4, -4], [6, 0], [2.5, 1.5]]) { const t = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.15, 16), M("#f4efe2")); t.position.set(x, 2.3, z); t.castShadow = true; g.add(t);
      B(g, 0.2, 2.2, 0.2, M("#333"), x, 1.1, z); }
    for (const x of [-5, 0, 5]) { const l = new THREE.PointLight("#ffc27a", 18, 10, 1.6); l.position.set(x, 6.5, -2); g.add(l); ctx.lights.push(l);
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), new THREE.MeshBasicMaterial({ color: "#ffd9a0" })); s.position.set(x, 7, -2); g.add(s);
      prac(ctx, [x, 6.8, -2], "#ffc27a", 0.8, { reach: 6, name: "pendant lamp" }); }
    prac(ctx, [9.5, 4, -1], ctx.night ? "#2a3d78" : "#e6f4ff", ctx.night ? 0.25 : 1.3, { reach: 14, kind: "soft", name: "window" });
    B(g, 0.1, 3.6, 7, M("#bfe3ff", { emissive: ctx.night ? "#16244a" : "#e6f4ff", emissiveIntensity: 0.6 }), 9.7, 4, -1, false);
  },
};

const SKY = {
  day: ["#4fa3f7", "#a9d8ff", "#e6f4ff"],
  sunset: ["#2d1f5c", "#e8645a", "#ffc46b"],
  night: ["#03050f", "#0d1736", "#253563"],
  void: ["#120c24", "#2a1a4a", "#4b2a6e"],
};
function skyTex(stops, stars) {
  return canvasTex(64, 1024, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, stops[0]); gr.addColorStop(0.55, stops[1]); gr.addColorStop(1, stops[2]);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    if (stars) { const r = rng("stars"); for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(255,255,240,${0.3 + r() * 0.7})`; g.fillRect(r() * w, r() * h * 0.6, 1, 1); } }
  });
}

export function buildSet(name, time) {
  const group = new THREE.Group();
  const night = time === "night", indoor = INDOOR.has(name);
  const ctx = { night, lights: [], anchors: {}, practicals: [] };
  BUILDERS[name](group, ctx);

  const key = name === "void" ? "void" : time;
  const sky = skyTex(SKY[key], night && !indoor);
  const hemiC = { day: ["#dff0ff", "#8a7a60", 1.9], sunset: ["#ffc8a0", "#6a4a70", 1.7], night: ["#6a80c8", "#1a1a30", 0.9] }[time];
  const hemi = new THREE.HemisphereLight(hemiC[0], hemiC[1], indoor ? hemiC[2] * 0.9 + 0.4 : hemiC[2]);
  if (name === "throne_hall") hemi.intensity = 1.2;
  if (name === "corridor") hemi.intensity = 0.8;
  if (name === "stage") hemi.intensity = 0.35;
  if (name === "void") { hemi.color.set("#9a7cff"); hemi.intensity = 0.8; }
  group.add(hemi);
  const sunC = { day: ["#fff4e0", 2.6, [6, 14, 10]], sunset: ["#ffa866", 2.6, [9, 7, 9]], night: ["#9fb4ff", 0.8, [-6, 12, 8]] }[time];
  // Indoors there is no sun: daylight enters only through the windows registered as practicals.
  const sun = new THREE.DirectionalLight(sunC[0], indoor ? 0 : sunC[1]);
  sun.position.set(...sunC[2]); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 70 });
  group.add(sun); group.add(sun.target);
  if (name === "void") { const rim = new THREE.DirectionalLight("#c58bff", 2); rim.position.set(-6, 6, -8); group.add(rim);
    prac(ctx, [-60, 60, -80], "#c58bff", 1.2, { kind: "sky", name: "void glow" }); prac(ctx, [50, 30, 60], "#7a6cff", 0.6, { kind: "sky", name: "void bounce" }); }
  else if (!indoor) prac(ctx, sunC[2].map((v) => v * 10), sunC[0], night ? 0.55 : time === "sunset" ? 1.6 : 2.0, { kind: "sky", name: night ? "moon" : "sun" });

  const fogC = new THREE.Color(SKY[key][name === "forest" ? 1 : 2]);
  const fog = indoor ? null : new THREE.Fog(fogC, ...(ctx.fog || [45, 140]));
  if (name === "abandoned_house") hemi.intensity *= 0.45;
  return { group, sky, fog, anchors: ctx.anchors, hemi, sun, indoor, update: ctx.update, practicals: ctx.practicals, night };
}
