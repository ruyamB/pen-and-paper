// Film player: builds each shot from the story data and renders any frame deterministically.
// Adds automatic beat cuts (~every 2 s, by pacing), camera/light looks and a post-processing grade.
import * as THREE from "three";
import { buildAvatar, randomSpec, pose, applyPose, setFace, moodFor, rng } from "./avatar.js";
import { buildSet } from "./sets.js";
import { makeFx } from "./fx.js";
import { LOOKS, Post, postFor, applyLookLights } from "./look.js";

let R, world, cam, overlay, ocam, D, W, H, post;
const setCache = new Map(), avCache = new Map();
let cur = { i: -1 };

const smooth = (x) => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;

window.setupFilm = (data) => {
  D = data; W = data.width; H = data.height;
  R = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  R.setPixelRatio(1); R.setSize(W, H);
  R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.3;
  R.outputColorSpace = THREE.SRGBColorSpace;
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  R.autoClear = false;
  document.body.appendChild(R.domElement);
  world = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(50, W / H, 0.1, 400);
  overlay = new THREE.Scene();
  ocam = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, -10, 10);
  post = new Post(R, W, H);
  const gl = R.getContext(), ext = gl.getExtension("WEBGL_debug_renderer_info");
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "unknown";
};

function getSet(name, time) {
  const k = name + "|" + time;
  if (!setCache.has(k)) {
    const s = buildSet(name, time);
    s.base = [s.hemi.intensity, s.sun.intensity]; s.baseHemiColor = "#" + s.hemi.color.getHexString(); s.sunOff = s.sun.position.clone();
    setCache.set(k, s);
  }
  return setCache.get(k);
}

function getAvatar(id) {
  if (!avCache.has(id)) {
    const c = D.characters[id];
    avCache.set(id, buildAvatar(c && c.avatar ? c.avatar : randomSpec(id)));
  }
  return avCache.get(id);
}

const PLACE = { left: [-1.9, 0], right: [1.9, 0], center: [0, 0], far_left: [-4.2, 0], far_right: [4.2, 0], back: [0, -4], front: [0, 2.2],
  back_left: [-2.5, -4], back_right: [2.5, -4] };
const AUTO = { 1: [[0, 0]], 2: [[-1.55, 0], [1.55, 0]], 3: [[-2.6, 0.3], [0, -0.3], [2.6, 0.3]], 4: [[-3.6, 0.5], [-1.2, 0], [1.2, 0], [3.6, 0.5]] };

const _v = new THREE.Vector3();
function headY(av) { av.root.updateMatrixWorld(true); av.head.getWorldPosition(_v); return _v.y + 0.68 * av.spec.scale; }

function setShot(i) {
  const s = D.shots[i];
  world.clear(); overlay.clear();
  const set = getSet(s.set, s.time);
  set.hemi.intensity = set.base[0]; set.sun.intensity = set.base[1]; set.hemi.color.set(set.baseHemiColor);
  world.add(set.group); world.background = set.sky; world.fog = set.fog;

  const chars = new Map(), actors = [];
  const named = s.cast.filter((c) => c.id !== "crowd");
  const auto = AUTO[Math.min(named.length, 4)] || [];
  let throneN = 0, autoN = 0;
  named.forEach((c, k) => {
    const av = getAvatar(c.id);
    let x, z, y = 0, rotY = 0;
    if (c.at === "throne" && set.anchors.throne) { [x, y, z] = set.anchors.throne[throneN++ % 3]; }
    else if (c.at && PLACE[c.at]) { [x, z] = PLACE[c.at]; }
    else { [x, z] = auto[autoN++] || [k * 2, 0]; }
    if (c.action === "sit" && set.anchors.seats) { [x, y, z] = set.anchors.seats[k % set.anchors.seats.length]; }
    if (named.length === 2 && !c.action.startsWith("walk") && c.action !== "run") rotY = x < 0 ? 0.42 : -0.42;
    if (c.action === "whisper") rotY *= 2;
    av.root.position.set(x, y, z); av.root.rotation.set(0, rotY, 0);
    world.add(av.root);
    const a = { id: c.id, av, action: c.action, mood: c.mood, base: [x, y, z], rotY, ph: 0, h: av.height };
    a.pos = () => av.root.position; a.headY = () => headY(av); actors.push(a); chars.set(c.id, a);
  });
  const namedActors = [...actors];
  const crowd = s.cast.find((c) => c.id === "crowd");
  if (crowd) {
    const r = rng("crowd" + i), n = 14;
    const c0 = named.length ? chars.get(named[0].id).base : [0, 0, 0];
    for (let k = 0; k < n; k++) {
      const av = getAvatar("crowd_" + k);
      const row = k % 2, ang = Math.PI * (0.08 + 0.84 * ((Math.floor(k / 2) + 0.5 * row) / (n / 2))) + Math.PI;
      const rad = (named.length ? 5.2 : 3) + row * 2.6 + r() * 0.8;
      const x = c0[0] + Math.cos(ang) * rad * 1.25, z = c0[2] + Math.sin(ang) * rad * 0.9 - (named.length ? 1.5 : 4);
      const face = Math.atan2(c0[0] - x, c0[2] - z);
      av.root.position.set(x, 0, z); av.root.rotation.set(0, face, 0); world.add(av.root);
      actors.push({ id: "crowd", av, action: crowd.action, base: [x, 0, z], rotY: face, ph: r() * 6, h: av.height, pos: () => av.root.position });
    }
    if (!chars.has("crowd")) chars.set("crowd", { h: 5.4, pos: () => new THREE.Vector3(0, 0, -5) });
  }

  let subj;
  const on = s.on || (chars.has(s.who) && s.who !== "crowd" ? s.who : "group");
  if (on !== "group" && chars.has(on)) subj = chars.get(on);
  else if (named.length) {
    const xs = namedActors;
    subj = { group: true, h: Math.max(...xs.map((a) => a.h)), spread: Math.max(...xs.map((a) => a.base[0])) - Math.min(...xs.map((a) => a.base[0])),
      headY: () => Math.max(...xs.map((a) => a.headY())),
      pos: () => { const v = new THREE.Vector3(); xs.forEach((a) => v.add(a.pos())); return v.multiplyScalar(1 / xs.length); } };
  } else if (crowd) subj = { group: true, h: 5.4, spread: 10, pos: () => new THREE.Vector3(0, 0, -5) };
  else subj = { h: 5.4, spread: 0, pos: () => new THREE.Vector3(0, 0, 0) };

  const p0 = subj.pos();
  set.sun.target.position.copy(p0); set.sun.position.copy(p0).add(set.sunOff);

  const look = LOOKS[s.look] ? s.look : "virtual";
  const fill = new THREE.DirectionalLight("#fff6ea", set.indoor ? 1.1 : 0.6);
  world.add(fill, fill.target);
  applyLookLights(look, set, fill, world, p0);
  const hemiAfterLook = set.hemi.intensity;

  let shakeAmt = 0;
  const ctx = { world, overlay, W, H, chars, subject: () => subj, lights: { hemi: set.hemi, sun: set.sun }, seed: i,
    shake: (v) => { shakeAmt = Math.max(shakeAmt, v); }, post: postFor(look), timeScale: 1 };
  const fx = (s.fx || []).map((f) => makeFx(f, ctx));
  if (s.flash) fx.push(makeFx("flash", ctx));
  fill.intensity *= hemiAfterLook ? Math.max(0.6, set.hemi.intensity / hemiAfterLook) : 1;
  fill.intensity = Math.max(fill.intensity, 0.32); // faces always readable, even in the darkest look
  cur = { i, s, set, look, actors, named: namedActors, subj, fx, ctx, fill, getShake: () => shakeAmt, resetShake: () => { shakeAmt = 0; } };
}

// ---------- automatic beat cuts ----------
const SIZES = ["extreme_wide", "wide", "medium", "close"];
const BEAT = { hype: 1.5, standard: 2.0, slow: 3.0, dread: 2.7 };
const VARIANTS = { hype: ["punch", "angle", "reaction", "offset", "dutch", "zoom"], standard: ["punch", "reaction", "offset", "angle"],
  slow: ["drift", "punch", "reaction"], dread: ["creep", "offset", "punch", "dutch"] };

function shotParams(s, i, t) {
  const tok = (s.shot || "medium").split(/\s+/);
  const P = { size: SIZES.find((x) => tok.includes(x)) || "medium", angle: ["low", "high", "top"].find((x) => tok.includes(x)) || "eye",
    subj: cur.subj, move: s.cam || "static", mt: t, mdur: s.dur, lx: 0, az: 0, roll: 0, dmul: 1, k: 0, tb: t };
  const pacing = BEAT[D.pacing] ? D.pacing : "standard";
  let beat = BEAT[pacing];
  if (pacing === "dread" && (s.flash || (s.fx || []).some((f) => /^(shake|glitch|flash|static)/.test(f)))) beat = 0.85;
  const n = s.dur > beat * 1.35 ? Math.max(1, Math.round(s.dur / beat)) : 1;
  const bl = s.dur / n, k = Math.min(n - 1, Math.floor(t / bl)), tb = t - k * bl;
  P.k = k; P.tb = tb;
  if (k === 0) return P;
  const r = rng(`${i}:${k}`);
  const sym = s.cam === "symmetric";
  const opts = sym ? ["size"] : VARIANTS[pacing];
  let v = opts[Math.floor(r() * opts.length)];
  const base = SIZES.indexOf(P.size);
  const step = (dir) => { const j = Math.min(3, Math.max(0, base + dir)); if (j === base && dir > 0) P.dmul *= 0.72; P.size = SIZES[j]; };
  P.mt = tb; P.mdur = bl;
  P.move = sym ? "symmetric" : pacing === "slow" || pacing === "dread" ? "creep" : "push_soft";
  switch (v) {
    case "punch": step(1); break;
    case "size": step(k % 2 ? 1 : -1); break;
    case "angle": P.angle = P.angle === "low" ? "high" : "low"; break;
    case "reaction": {
      const others = cur.named.filter((a) => a !== cur.subj);
      if (others.length > (cur.subj.group ? 1 : 0)) { P.subj = others[Math.floor(r() * others.length)]; P.size = "close"; P.angle = "eye"; } else step(1);
      break;
    }
    case "offset": P.lx = (r() < 0.5 ? -1 : 1) * 1.3; P.az = -P.lx * 0.22; break;
    case "dutch": P.roll = (r() < 0.5 ? -1 : 1) * 0.13; step(1); break;
    case "zoom": P.move = "zoom_in"; break;
    case "drift": P.az = (r() - 0.5) * 0.5; break;
    case "creep": P.dmul *= 0.9; P.lx = (r() - 0.5) * 1.2; break;
  }
  return P;
}

function camFor(P, s, t, T) {
  const subj = P.subj, p = subj.pos(), h = subj.h;
  const hfovT = Math.tan((50 * Math.PI) / 360) * (W / H);
  let d, ty;
  const hy = subj.headY ? subj.headY() : p.y + h * 0.87;
  if (P.size === "close") { d = 4.6 * h / 5.4; ty = hy - 0.1 * h / 5.4; }
  else if (P.size === "medium") { d = 9.2 * h / 5.4; ty = lerp(p.y, hy, 0.66); }
  else if (P.size === "wide") { d = 17; ty = p.y + 2.8; }
  else { d = 32; ty = p.y + 5; }
  if (subj.group && P.size !== "close") d = Math.max(d, (subj.spread + 3.2) / (2 * hfovT));
  d *= P.dmul;
  let az = P.az, lx = P.lx, dy = P.size === "close" ? 0.25 : P.size === "medium" ? 0.9 : 3;
  const u = smooth(P.mt / P.mdur), m = P.move;
  if (m === "push_in" || m === "tracking") d *= lerp(1.14, 0.8, u);
  else if (m === "push_soft") d *= lerp(1.05, 0.92, u);
  else if (m === "creep") d *= lerp(1.0, 0.9, u);
  else if (m === "pull_back") d *= lerp(0.78, 1.22, u);
  else if (m === "zoom_in") d *= lerp(1.7, 0.85, 1 - Math.pow(1 - Math.min(P.mt / 0.3, 1), 3));
  else if (m === "pan_left") lx += lerp(2.4, -2.4, u);
  else if (m === "pan_right") lx += lerp(-2.4, 2.4, u);
  else if (m === "orbit") az += lerp(-0.55, 0.55, u);
  else if (m === "tilt_up") ty += lerp(-h * 0.55, h * 0.35, u);
  else if (m === "tilt_down") ty += lerp(h * 0.45, -h * 0.3, u);
  else if (m === "symmetric") d *= lerp(1.02, 0.97, u);
  else d *= 1 - 0.04 * u;
  const lc = LOOKS[cur.look].cam;
  const sym = m === "symmetric";
  if (!sym && lc.orbit) az += lc.orbit * (smooth(t / s.dur) - 0.5);
  let cy = ty + dy;
  if (P.angle === "low") cy = Math.max(0.5, ty - (P.size === "close" ? 0.28 : 0.45) * d);
  if (P.angle === "high") cy = ty + 0.65 * d;
  if (P.angle === "top") cy = ty + 1.3 * d;
  const tgt = new THREE.Vector3(sym ? 0 : p.x + lx, ty, p.z);
  if (sym) az = 0;
  cam.position.set(tgt.x + Math.sin(az) * d, cy, tgt.z + Math.cos(az) * d);
  let shake = cur.getShake() + (s.cam === "shake" ? 0.09 : 0) + (s.cam === "handheld" ? 0.025 : 0) + (sym ? 0 : lc.handheld || 0);
  if (D.pacing === "hype" && P.k > 0 && P.tb < 0.12) shake += 0.07 * (1 - P.tb / 0.12);
  if (shake) { cam.position.x += (Math.sin(T * 47) + Math.sin(T * 13.7) * 0.5) * shake * 1.5; cam.position.y += Math.sin(T * 39 + 1) * shake * 1.5; }
  cam.lookAt(tgt);
  if (P.roll) cam.rotateZ(P.roll);
  cur.fill.position.copy(cam.position).add(new THREE.Vector3(2, 4, 0)); cur.fill.target.position.copy(tgt);
}

function renderAt(T) {
  const shots = D.shots;
  let i = shots.findIndex((s) => T >= s.start && T < s.start + s.dur);
  if (i < 0) i = T < shots[0].start ? 0 : shots.length - 1;
  if (i !== cur.i) setShot(i);
  const s = cur.s, t = T - s.start, ta = t * cur.ctx.timeScale;
  const speaking = (s.words || []).some((w) => T >= w.s - 0.02 && T <= w.e + 0.02);
  for (const a of cur.actors) {
    const talking = speaking && a.id === s.who;
    const act = a.action === "idle" && talking ? "talk" : a.action;
    const p = pose(act, ta, a.ph);
    applyPose(a.av, p);
    a.av.root.rotation.y = a.rotY + p.rotY;
    a.av.root.position.set(a.base[0] + p.move[0], a.base[1], a.base[2] + p.move[1]);
    const blink = ((T + a.av.blinkSeed) % 3.3) < 0.11;
    setFace(a.av, a.mood || moodFor(a.action, a.av.spec), blink, talking && Math.sin(T * 26) > -0.25);
  }
  cur.set.update?.(T);
  cur.resetShake();
  for (const f of cur.fx) f.update(ta, s.dur * cur.ctx.timeScale, t);
  camFor(shotParams(s, cur.i, t), s, t, T);
  post.set(cur.ctx.post, T);
  post.render(world, cam);
  R.clearDepth(); R.render(overlay, ocam);
}

window.renderFrames = (f0, n) => {
  const out = [];
  for (let f = f0; f < f0 + n; f++) { renderAt(f / D.fps); out.push(R.domElement.toDataURL("image/jpeg", 0.9)); }
  return out;
};
window.__ready = true;
