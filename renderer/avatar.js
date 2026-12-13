// Blocky avatars: build from a spec, draw faces on a canvas, pose them by action + time.
import * as THREE from "three";

export const rng = (seed) => {
  let a = 0;
  for (const c of String(seed)) a = (Math.imul(a ^ c.charCodeAt(0), 2654435761) >>> 0);
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0, ...opts });
const box = (w, h, d, m) => {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.castShadow = true; b.receiveShadow = true;
  return b;
};

// ---------- faces ----------
const faceCache = new Map();
function drawFace(skin, mood, eyes, mouthOpen, glasses) {
  const key = [skin, mood, eyes, mouthOpen, glasses].join("|");
  if (faceCache.has(key)) return faceCache.get(key);
  const S = 256, c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d");
  g.fillStyle = skin; g.fillRect(0, 0, S, S);
  g.fillStyle = "#1b1b1f"; g.strokeStyle = "#1b1b1f"; g.lineCap = "round"; g.lineWidth = 12;
  const ex = [84, 172], ey = 108;
  // brows
  // brows: [outer y, inner y] offsets above the eye
  const brow = { angry: [-50, -32], sad: [-36, -52], shock: [-60, -60], smug: [-40, -40] }[mood];
  if (brow) {
    g.lineWidth = 10;
    for (let i = 0; i < 2; i++) {
      const x = ex[i], dir = i ? -1 : 1; // inner side points to the face centre
      const lift = mood === "smug" && i === 1 ? -12 : 0;
      g.beginPath(); g.moveTo(x - 22 * dir, ey + brow[0] + lift); g.lineTo(x + 22 * dir, ey + brow[1] + lift); g.stroke();
    }
  }
  // eyes
  for (const x of ex) {
    if (eyes === "closed" || mood === "happy") {
      g.lineWidth = 11; g.beginPath();
      if (mood === "happy") g.arc(x, ey + 8, 18, Math.PI * 1.1, Math.PI * 1.9);
      else { g.moveTo(x - 18, ey); g.lineTo(x + 18, ey); }
      g.stroke();
    } else if (mood === "smug") {
      g.fillRect(x - 18, ey - 4, 36, 18);
    } else {
      const r = mood === "shock" ? 22 : 17;
      g.beginPath(); g.ellipse(x, ey, r * 0.8, r * 1.15, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(x + 5, ey - 8, r * 0.33, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#1b1b1f";
    }
  }
  if (glasses) {
    g.lineWidth = 7; g.strokeStyle = "#111";
    for (const x of ex) { g.strokeRect(x - 30, ey - 26, 60, 50); }
    g.beginPath(); g.moveTo(ex[0] + 30, ey - 4); g.lineTo(ex[1] - 30, ey - 4); g.stroke();
  }
  // mouth
  g.strokeStyle = "#1b1b1f"; g.fillStyle = "#3a1218"; g.lineWidth = 11;
  const my = 178;
  if (mouthOpen) {
    const w = mood === "shock" ? 26 : 34, h = mood === "shock" ? 30 : 20;
    g.beginPath(); g.ellipse(128, my, w, h, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#e0566b"; g.beginPath(); g.ellipse(128, my + h * 0.45, w * 0.6, h * 0.35, 0, 0, Math.PI * 2); g.fill();
  } else if (mood === "shock") {
    g.beginPath(); g.ellipse(128, my, 18, 24, 0, 0, Math.PI * 2); g.fill();
  } else if (mood === "sad" || mood === "angry") {
    g.beginPath(); g.arc(128, my + 26, 30, Math.PI * 1.2, Math.PI * 1.8); g.stroke();
  } else if (mood === "grin" || mood === "happy") {
    g.beginPath(); g.moveTo(84, my - 12); g.quadraticCurveTo(128, my + 48, 172, my - 12); g.closePath(); g.fill();
    g.fillStyle = "#fff"; g.fillRect(96, my - 10, 64, 12);
  } else if (mood === "smug") {
    g.beginPath(); g.moveTo(100, my + 4); g.quadraticCurveTo(140, my + 10, 168, my - 14); g.stroke();
  } else if (mood === "neutral") {
    g.beginPath(); g.moveTo(104, my); g.lineTo(152, my); g.stroke();
  } else {
    g.beginPath(); g.arc(128, my - 18, 34, Math.PI * 0.2, Math.PI * 0.8); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  faceCache.set(key, t);
  return t;
}

// ---------- build ----------
export const DEFAULT = { skin: "#f2c79b", shirt: "#3d7be0", pants: "#2b3a67", hair: "short", hair_color: "#3b2416",
  hat: null, hat_color: "#d93838", beard: null, extra: null, extra_color: "#c9a227", scale: 1, face: "smile", glasses: false };

const PALETTE = ["#e53935", "#43a047", "#1e88e5", "#fdd835", "#8e24aa", "#fb8c00", "#00acc1", "#f06292", "#6d4c41", "#546e7a", "#c0ca33", "#ffffff", "#212121"];
const SKINS = ["#f2c79b", "#e0ac69", "#c68642", "#8d5524", "#ffdbac", "#f1c27d", "#fce0c4"];
const HAIRS = ["short", "short", "spiky", "long", "bun", "bald", "twintails"];
export function randomSpec(seed) {
  const r = rng(seed), p = (a) => a[Math.floor(r() * a.length)];
  return { ...DEFAULT, skin: p(SKINS), shirt: p(PALETTE), pants: p(PALETTE), hair: p(HAIRS), hair_color: p(["#3b2416", "#111", "#d6a756", "#a33", "#6b4226", "#eee"]),
    hat: r() < 0.25 ? p(["cap", "beanie"]) : null, hat_color: p(PALETTE), scale: 0.85 + r() * 0.25, face: p(["smile", "neutral", "grin", "smile"]) };
}

export function buildAvatar(specIn) {
  const s = { ...DEFAULT, ...specIn };
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const skin = mat(s.skin), shirt = mat(s.shirt), pants = mat(s.pants), hairM = mat(s.hair_color, { roughness: 0.8 });
  const parts = { root, body, spec: s };

  // limbs have real joints: hip -> knee, shoulder -> elbow, so poses bend instead of swinging rigid planks
  const leg = (x) => { const p = new THREE.Group(); p.position.set(x, 2, 0); const t = box(0.95, 1.02, 0.95, pants); t.position.y = -0.5; p.add(t);
    const knee = new THREE.Group(); knee.position.y = -1.0; p.add(knee); const sh = box(0.93, 1.0, 0.93, pants); sh.position.y = -0.5; knee.add(sh);
    const foot = box(0.97, 0.22, 1.15, mat("#2a2a30")); foot.position.set(0, -0.92, 0.1); knee.add(foot);
    body.add(p); p.knee = knee; return p; };
  parts.legR = leg(-0.5); parts.legL = leg(0.5);
  const torso = new THREE.Group(); torso.position.y = 2; body.add(torso); parts.torso = torso;
  const tb = box(2, 2, 1, shirt); tb.position.y = 1; torso.add(tb);
  const arm = (x) => { const p = new THREE.Group(); p.position.set(x, 1.85, 0); const u = box(0.95, 1.05, 0.95, shirt); u.position.y = -0.4; p.add(u);
    const el = new THREE.Group(); el.position.y = -0.92; p.add(el); const f = box(0.9, 0.95, 0.9, shirt); f.position.y = -0.45; el.add(f);
    const hand = box(0.86, 0.45, 0.86, skin); hand.position.y = -1.08; el.add(hand); torso.add(p); p.elbow = el; return p; };
  parts.armR = arm(-1.5); parts.armL = arm(1.5);
  const neck = new THREE.Group(); neck.position.y = 2; torso.add(neck); parts.head = neck;
  const faceMat = new THREE.MeshStandardMaterial({ map: drawFace(s.skin, s.face, "open", false, s.glasses), roughness: 0.5 });
  const head = box(1.3, 1.3, 1.3, [skin, skin, skin, skin, faceMat, skin]); head.position.y = 0.68; neck.add(head);
  parts.faceMat = faceMat;
  const H = (w, h, d, m, x, y, z) => { const b = box(w, h, d, m); b.position.set(x, y, z); neck.add(b); return b; };

  // hair
  const hc = s.hair;
  if (hc && hc !== "bald") {
    H(1.42, 0.32, 1.42, hairM, 0, 1.42, 0);
    H(1.42, hc === "long" ? 1.6 : 0.9, 0.3, hairM, 0, hc === "long" ? 0.7 : 1.0, -0.62);
    if (hc === "bun") H(0.6, 0.5, 0.6, hairM, 0, 1.8, -0.2);
    if (hc === "twintails") { H(0.4, 1.2, 0.4, hairM, -0.9, 0.9, -0.2); H(0.4, 1.2, 0.4, hairM, 0.9, 0.9, -0.2); }
    if (hc === "spiky") for (let i = -1; i <= 1; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.7, 4), hairM); c.position.set(i * 0.45, 1.85, 0); c.castShadow = true; neck.add(c); }
  }
  const hatM = mat(s.hat_color);
  if (s.hat === "cap") { H(1.44, 0.4, 1.44, hatM, 0, 1.5, 0); H(1.3, 0.1, 0.7, hatM, 0, 1.32, 0.95); }
  if (s.hat === "beanie") H(1.46, 0.6, 1.46, hatM, 0, 1.55, 0);
  if (s.hat === "tophat") { H(1.9, 0.12, 1.9, hatM, 0, 1.38, 0); H(1.2, 1.3, 1.2, hatM, 0, 2.05, 0); }
  if (s.hat === "crown") {
    const gold = mat("#f5c242", { metalness: 0.8, roughness: 0.25, emissive: "#5a3d00" });
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.4, 8, 1, true), gold); ring.position.y = 1.55; neck.add(ring);
    for (let i = 0; i < 8; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 4), gold); const a = (i / 8) * Math.PI * 2; c.position.set(Math.sin(a) * 0.74, 1.95, Math.cos(a) * 0.74); neck.add(c); }
  }
  if (s.beard) { const bm = mat(s.beard === "long" ? "#eeeeee" : s.hair_color, { roughness: 0.9 }); H(1.2, s.beard === "long" ? 1.5 : 0.6, 0.3, bm, 0, s.beard === "long" ? -0.2 : 0.2, 0.62); }

  const xm = mat(s.extra_color);
  if (s.extra === "robe") { const r = box(2.2, 3.9, 1.2, shirt); r.position.y = -0.1; torso.add(r); parts.robe = r; }
  if (s.extra === "apron") { const a = box(1.6, 2.6, 0.1, xm); a.position.set(0, 0.5, 0.56); torso.add(a); }
  if (s.extra === "sash") { const a = box(0.4, 2.8, 0.1, xm); a.rotation.z = 0.75; a.position.set(0, 1, 0.56); torso.add(a); }
  if (s.extra === "cape") { const a = box(2.1, 3.6, 0.12, xm); a.position.set(0, 0.1, -0.6); torso.add(a); parts.cape = a; }
  if (s.extra === "tie") { const a = box(0.3, 1.4, 0.08, xm); a.position.set(0, 1.2, 0.54); torso.add(a); }

  root.scale.setScalar(s.scale);
  parts.height = 5.4 * s.scale;
  parts.blinkSeed = rng(JSON.stringify(s))() * 10;
  return parts;
}

// ---------- actions ----------
export const ACTIONS = ["idle", "talk", "walk", "walk_away", "walk_left", "walk_right", "run", "point", "point_up", "wave", "laugh", "shock",
  "sad", "cry", "angry", "cheer", "dance", "think", "whisper", "sit", "cross_arms", "facepalm", "shrug", "fall", "float", "bow", "kneel", "jump", "stare", "hide"];

const MOOD = { laugh: "happy", cheer: "happy", dance: "happy", shock: "shock", sad: "sad", cry: "sad", angry: "angry", facepalm: "sad",
  fall: "shock", float: "happy", stare: "neutral", think: "neutral", jump: "happy", hide: "shock", kneel: "sad" };
export const moodFor = (action, spec) => MOOD[action] || spec.face || "smile";

const S = Math.sin, C = Math.cos, PI = Math.PI;
const clamp01 = (x) => Math.min(Math.max(x, 0), 1);
const ease = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };

// Target pose for an action at time t. Joints: shoulders aR/aL = [forward(-)/back(+), out(-)/in(+)],
// elbows eR/eL (<=0 bends the forearm forward), hips lR/lL (forward -), knees kR/kL (>=0 bends back).
// The motion system (motion.js) springs the body toward these targets, so they can be crisp.
export function pose(action, t, ph = 0) {
  const p = { aR: [0, 0.08], aL: [0, 0.08], eR: -0.14, eL: -0.14, lR: 0, lL: 0, kR: 0.04, kL: 0.04, lean: [0, 0], torsoY: 0, hipZ: 0,
    head: [0, 0, 0], y: 0, jump: 0, rotY: 0, rotX: 0, move: [0, 0] };
  const breathe = S(t * 1.9 + ph) * 0.025;
  // idle weight shift: hips sway, the loaded leg straightens, the other knee softens
  const shift = S(t * 0.75 + ph);
  p.y = breathe; p.hipZ = 0.025 * shift; p.kR = 0.04 + 0.1 * clamp01(shift); p.kL = 0.04 + 0.1 * clamp01(-shift);
  p.head = [0.02 * S(t * 0.6 + ph * 2), 0.04 * S(t * 0.37 + ph), 0];
  const gait = (sp, amp, kneeAmp, bob) => {
    const c = t * sp + ph, s = S(c);
    p.lR = -s * amp; p.lL = s * amp;
    p.kR = Math.max(0, C(c)) * kneeAmp + 0.06; p.kL = Math.max(0, -C(c)) * kneeAmp + 0.06; // knee bends while the leg swings through
    p.aR = [s * amp * 0.8, 0.1]; p.aL = [-s * amp * 0.8, 0.1];
    p.eR = -0.25 - Math.max(0, -s) * 0.45; p.eL = -0.25 - Math.max(0, s) * 0.45;
    p.torsoY = -s * 0.12; p.hipZ = s * 0.05;                       // shoulders counter-rotate against the hips
    p.jump = Math.abs(C(c)) * bob; p.y = -bob * 0.6;                // pelvis is lowest when the feet pass
    p.head[0] = 0.03 * S(c * 2);
  };
  switch (action) {
    case "talk": { const g = S(t * 2.6 + ph); p.aR = [-0.55 - 0.12 * g, 0.2]; p.eR = -1.0 - 0.25 * S(t * 3.3 + ph); p.aL = [-0.2, 0.12]; p.eL = -0.5;
      p.head = [0.05 * S(t * 4.2 + ph), 0.1 * S(t * 1.4), 0.03 * S(t * 1.1)]; p.torsoY = 0.05 * g; break; }
    case "walk": gait(6.2, 0.55, 0.75, 0.16); p.move = [0, Math.min(t, 3) * 1.3]; break;
    case "run": gait(10.5, 0.95, 1.55, 0.32); p.lean[0] = 0.22; p.eR = -1.45; p.eL = -1.45; p.move = [0, Math.min(t, 2.5) * 3]; break;
    case "walk_away": gait(6.2, 0.55, 0.75, 0.16); p.rotY = PI; p.move = [0, -Math.min(t, 3) * 1.3]; break;
    case "walk_left": gait(6.2, 0.55, 0.75, 0.16); p.rotY = -PI / 2; p.move = [-Math.min(t, 3) * 1.3, 0]; break;
    case "walk_right": gait(6.2, 0.55, 0.75, 0.16); p.rotY = PI / 2; p.move = [Math.min(t, 3) * 1.3, 0]; break;
    case "point": { const k = ease(t / 0.3); p.aR = [-1.5 * k, 0.05]; p.eR = -0.6 * (1 - k) - 0.05; p.lean[0] = 0.06 * k; p.torsoY = -0.12 * k; p.head[1] = -0.05; break; }
    case "point_up": { const k = ease(t / 0.3); p.aR = [-2.85 * k, 0.12]; p.eR = -0.1; p.head[0] = -0.3 * k; p.lean[0] = -0.05; break; }
    case "wave": p.aR = [-0.25, -2.35]; p.eR = -0.55 + 0.4 * S(t * 8); p.head[2] = 0.06; p.torsoY = -0.08; break;
    case "laugh": { const b = Math.abs(S(t * 9 + ph)); p.y = -0.12 * b; p.kR = p.kL = 0.25 * b + 0.1; p.lean[0] = -0.16 + 0.22 * b;
      p.aR = [-0.75, 0.25]; p.aL = [-0.75, 0.25]; p.eR = p.eL = -1.4; p.head[0] = -0.28 + 0.12 * b; break; }
    case "shock": { const k = ease(t / 0.18); p.aR = [-0.4 * k, -0.6 * k]; p.aL = [-0.4 * k, -0.6 * k]; p.eR = p.eL = -1.6 * k; p.lean[0] = -0.2 * k;
      p.kR = 0.5 * k; p.lR = 0.25 * k; p.move = [0, -0.7 * k]; p.head[0] = -0.12 * k; break; }
    case "sad": p.lean[0] = 0.2; p.head = [0.42, 0.02 * S(t * 0.5), 0]; p.aR = [0.05, 0.05]; p.aL = [0.05, 0.05]; p.eR = p.eL = -0.05; p.y = breathe * 0.5 - 0.06; p.kR = p.kL = 0.12; break;
    case "cry": { const sob = S(t * 13) * 0.5 + 0.5; p.lean[0] = 0.2 + 0.04 * sob; p.head = [0.38 + 0.06 * sob, 0, 0]; p.aR = [-1.25, 0.32]; p.aL = [-1.25, 0.32]; p.eR = p.eL = -1.95;
      p.y = -0.04 * sob; p.kR = p.kL = 0.15; break; }
    case "angry": { const st = S(t * 8 + ph); p.lR = -Math.max(0, st) * 0.45; p.kR = Math.max(0, st) * 0.8; p.jump = Math.abs(st) * 0.05;
      p.aR = [0.15, 0.28]; p.aL = [0.15, 0.28]; p.eR = p.eL = -0.75; p.lean[0] = 0.14; p.head[0] = 0.12 + 0.04 * S(t * 16); break; }
    case "cheer": { const b = Math.abs(S(t * 5.5 + ph)); p.aR = [-0.3, -2.55 + 0.15 * S(t * 11)]; p.aL = [-0.3, -2.55 + 0.15 * S(t * 11 + 1)]; p.eR = p.eL = -0.25;
      p.jump = b * 0.7; p.kR = p.kL = (1 - b) * 0.55; p.y = -(1 - b) * 0.25; p.head[0] = -0.2; break; }
    case "dance": { const b = S(t * 6 + ph); p.hipZ = 0.12 * b; p.lean[1] = -0.1 * b; p.aR = [-1.0 + 0.6 * b, -0.9]; p.aL = [-1.0 - 0.6 * b, -0.9]; p.eR = p.eL = -1.2;
      p.kR = p.kL = 0.3 + 0.25 * Math.abs(b); p.y = -0.15 * Math.abs(b); p.rotY = 0.3 * S(t * 3); p.head[2] = 0.1 * b; break; }
    case "think": p.aR = [-1.05, 0.55]; p.eR = -2.35; p.aL = [-0.55, 0.55]; p.eL = -1.5; p.head = [-0.12, 0.22, 0.1]; p.torsoY = 0.06; break;
    case "whisper": p.lean = [0.12, -0.08]; p.aR = [-1.15, 0.35]; p.eR = -1.9; p.head = [0.08, -0.25, -0.1]; break;
    case "sit": p.lR = -PI / 2; p.lL = -PI / 2; p.kR = p.kL = PI / 2; p.y = -1.0; p.aR = [-0.55, 0.12]; p.aL = [-0.55, 0.12]; p.eR = p.eL = -0.7; p.lean[0] = 0.05; break;
    case "cross_arms": p.aR = [-0.55, -0.15]; p.aL = [-0.55, -0.15]; p.eR = p.eL = -1.85; p.head[0] = -0.12; p.lean[0] = -0.06; p.kR = 0.2; p.hipZ = 0.05; break;
    case "facepalm": p.aR = [-1.25, 0.45]; p.eR = -2.25; p.head[0] = 0.35; p.lean[0] = 0.14; break;
    case "shrug": { const k = ease(t / 0.22) * (0.75 + 0.25 * C(Math.min(t, 1.4) * 4)); p.aR = [-0.35 * k, -0.45 * k]; p.aL = [-0.35 * k, -0.45 * k];
      p.eR = p.eL = -1.5 * k; p.head[2] = 0.16 * k; p.y = 0.08 * k; break; }
    case "fall": { const k = ease(t / 0.55); p.rotX = -PI / 2 * k * k; p.aR = [-2.4 * k, -0.6]; p.aL = [-2.4 * k, -0.6]; p.eR = p.eL = -0.4; p.kR = p.kL = 0.5 * k; break; }
    case "float": p.jump = 0.6 + Math.min(t, 4) * 0.6 + 0.15 * S(t * 2); p.aR = [0, -1.1]; p.aL = [0, -1.1]; p.eR = p.eL = -0.3; p.kR = p.kL = 0.5; p.head[0] = -0.2; break;
    case "bow": { const k = ease(t / 0.45); p.lean[0] = 0.85 * k; p.aR = [0.15, 0.05]; p.aL = [0.15, 0.05]; p.head[0] = 0.15 * k; p.kR = p.kL = 0.12 * k; break; }
    case "kneel": p.lR = 0; p.kR = PI / 2; p.lL = -PI / 2; p.kL = PI / 2; p.y = -1.0; p.head[0] = 0.32; p.lean[0] = 0.12; p.aR = [-0.2, 0.1]; p.eR = -0.6; break;
    case "jump": { const c = (t * 1.1 + ph) % 1, air = c > 0.25 && c < 0.8 ? S((c - 0.25) / 0.55 * PI) : 0, crouch = c <= 0.25 ? S(c / 0.25 * PI) : c >= 0.8 ? S((c - 0.8) / 0.2 * PI) : 0;
      p.jump = air * 1.8; p.y = -crouch * 0.45; p.kR = p.kL = crouch * 1.1 + air * 0.4; p.lR = p.lL = -crouch * 0.5 - air * 0.2;
      p.aR = [-0.3 - air * 1.9, -0.3]; p.aL = [-0.3 - air * 1.9, -0.3]; p.eR = p.eL = -0.3; p.lean[0] = crouch * 0.25; break; }
    case "stare": p.head = [0, 0, 0]; p.aR = [0, 0.06]; p.aL = [0, 0.06]; p.y = 0; p.hipZ = 0; p.kR = p.kL = 0.04; break;
    case "hide": p.lean[0] = 0.4; p.aR = [-2.3, 0.5]; p.aL = [-2.3, 0.5]; p.eR = p.eL = -1.6; p.y = -0.75; p.kR = p.kL = 1.0; p.lR = p.lL = -0.5; p.head[0] = 0.3; break;
    default: p.aR[0] = 0.04 * S(t * 1.2 + ph); p.aL[0] = -0.04 * S(t * 1.2 + ph);
  }
  return p;
}

export function applyPose(av, p) {
  av.armR.rotation.set(p.aR[0], 0, -p.aR[1]);
  av.armL.rotation.set(p.aL[0], 0, p.aL[1]);
  av.armR.elbow.rotation.x = p.eR; av.armL.elbow.rotation.x = p.eL;
  av.legR.rotation.x = p.lR; av.legL.rotation.x = p.lL;
  av.legR.knee.rotation.x = p.kR; av.legL.knee.rotation.x = p.kL;
  av.torso.rotation.set(p.lean[0], p.torsoY || 0, p.lean[1]);
  av.head.rotation.set(p.head[0], p.head[1], p.head[2]);
  av.body.position.y = p.y + p.jump;
  av.body.rotation.set(p.rotX, 0, p.hipZ || 0);
  if (av.cape) av.cape.rotation.x = -(p.swing || 0) * 0.6;
}

export function setFace(av, mood, blink, mouthOpen) {
  const s = av.spec;
  const tex = drawFace(s.skin, mood, blink ? "closed" : "open", mouthOpen, s.glasses);
  if (av.faceMat.map !== tex) { av.faceMat.map = tex; av.faceMat.needsUpdate = true; }
}
