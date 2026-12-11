// Effects. Each returns {update(t, dur)} and adds its objects to the world or the 2D overlay.
import * as THREE from "three";
import { rng } from "./avatar.js";
import { textTexture } from "./sets.js";

export const FX = ["glow", "drain", "pillar", "scoreboard", "pop", "emote", "hearts", "tears", "sweat", "confetti", "rain", "smoke",
  "spotlight", "darken", "shake", "flash", "flashback", "glitch", "static", "slowmo", "card", "timeskip", "pov"];

const tex = (S, draw) => { const c = document.createElement("canvas"); c.width = c.height = S; draw(c.getContext("2d"), S); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
const radial = (color) => tex(256, (g, S) => { const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, color); gr.addColorStop(0.35, color + "aa"); gr.addColorStop(1, color + "00"); g.fillStyle = gr; g.fillRect(0, 0, S, S); });
const symbol = (s, color = "#ffffff", S = 256) => tex(S, (g) => { g.font = `bold ${S * 0.7}px "Arial Black"`; g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = S * 0.07; g.strokeStyle = "#111"; g.strokeText(s, S / 2, S / 2 + S * 0.04); g.fillStyle = color; g.fillText(s, S / 2, S / 2 + S * 0.04); });
const dot = tex(64, (g, S) => { const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2); gr.addColorStop(0, "#fff"); gr.addColorStop(1, "#fff0"); g.fillStyle = gr; g.fillRect(0, 0, S, S); });
const sprite = (map, opts = {}) => new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, ...opts }));
const COLORS = { gold: "#ffd34d", blue: "#59b8ff", red: "#ff4d4d", green: "#5dff7a", purple: "#c07bff", white: "#ffffff", pink: "#ff7ad9" };
const ease = (x) => 1 - Math.pow(1 - Math.min(Math.max(x, 0), 1), 3);

function particles(n, color, size, additive = true) {
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  return new THREE.Points(geo, new THREE.PointsMaterial({ size, map: dot, color, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
}

// ctx: {world, overlay, W, H, chars: Map(id -> {av, pos()}), subject(), shake(v), lights: {hemi, sun}, seed}
export function makeFx(spec, ctx) {
  const [type, a, b] = spec.split(":");
  const r = rng(spec + ctx.seed);
  const who = () => ctx.chars.get(a) || ctx.subject();
  switch (type) {
    case "glow":
    case "drain": {
      const drain = type === "drain", col = drain ? "#9aa0a8" : COLORS[b] || COLORS.gold;
      const sp = sprite(radial(col), { blending: drain ? THREE.NormalBlending : THREE.AdditiveBlending, opacity: 0.9 });
      const pts = particles(90, col, drain ? 0.5 : 0.22, !drain), seeds = Array.from({ length: 90 }, () => [r() * 6.28, 0.6 + r() * 1.6, r() * 6, 0.5 + r()]);
      const light = new THREE.PointLight(col, drain ? 0 : 25, 10, 1.5);
      ctx.world.add(sp, pts, light);
      return { update(t, dur) {
        const c = who(); const p = c.pos(), h = c.h;
        const k = drain ? 1 - ease(t / (dur * 0.8)) : ease(t / 0.5);
        const s = h * 1.5 * (0.15 + 0.85 * k) * (1 + 0.06 * Math.sin(t * 6));
        sp.position.set(p.x, p.y + h * 0.52, p.z - 0.9); sp.scale.set(s, s * 1.15, 1); sp.material.opacity = drain ? 0.6 * k : 0.85;
        light.position.set(p.x, p.y + h * 0.6, p.z + 1.5); light.intensity = drain ? 0 : 25 * k;
        const arr = pts.geometry.attributes.position.array;
        seeds.forEach(([ang, rad, off, sp2], i) => { const y = ((t * sp2 * (drain ? 1.2 : 1.8) + off) % 6);
          arr[i * 3] = p.x + Math.cos(ang + t * 0.5) * rad * h / 5; arr[i * 3 + 1] = p.y + y * h / 5; arr[i * 3 + 2] = p.z + Math.sin(ang + t * 0.5) * rad * h / 5; });
        pts.geometry.attributes.position.needsUpdate = true; pts.material.opacity = drain ? 0.5 : k;
      } };
    }
    case "pillar": {
      const col = COLORS[b] || COLORS.gold;
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 80, 24, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 80, 16, 1, true), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      const sp = sprite(radial(col), { blending: THREE.AdditiveBlending }); const light = new THREE.PointLight(col, 0, 30, 1.2);
      ctx.world.add(beam, core, sp, light);
      return { update(t) {
        const c = who(), p = c.pos(), k = ease(t / 0.6);
        for (const m of [beam, core]) { m.position.set(p.x, p.y + 40 * k, p.z); m.scale.set(1 + 0.1 * Math.sin(t * 20), Math.max(k, 0.001), 1 + 0.1 * Math.sin(t * 20)); }
        sp.position.set(p.x, p.y + c.h * 0.5, p.z + 0.5); sp.scale.setScalar(c.h * 2.4 * k); light.position.set(p.x, p.y + 3, p.z + 2); light.intensity = 80 * k;
        ctx.shake(t < 1.2 ? 0.12 * (1 - t / 1.2) : 0.02);
      } };
    }
    case "scoreboard": {
      const text = a || "0", m = /^([+-]?)([\d,]+)$/.exec(text);
      const target = m ? parseInt(m[2].replace(/,/g, ""), 10) : 0;
      let last = "";
      const mat = new THREE.MeshBasicMaterial({ toneMapped: false });
      const board = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.4), mat);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(9.6, 4, 0.4), new THREE.MeshStandardMaterial({ color: "#222" }));
      ctx.world.add(board, frame);
      const p0 = ctx.subject().pos(), h0 = ctx.subject().h;
      board.position.set(p0.x, p0.y + h0 + 3.6, p0.z - 5); frame.position.copy(board.position).add(new THREE.Vector3(0, 0, -0.25));
      return { update(t, dur) {
        let s = text;
        if (m) { const v = Math.round(target * ease(t / Math.max(0.6, dur * 0.6))); s = (m[1] || "") + v.toLocaleString("en-US"); }
        if (s !== last) { mat.map?.dispose(); mat.map = textTexture(s, { fg: m && m[1] === "-" ? "#ff5a5a" : "#5dff7a" }); mat.needsUpdate = true; last = s; }
      } };
    }
    case "pop": {
      const text = spec.slice(4);
      const neg = /^-/.test(text), col = neg ? "#ff5a5a" : /^\+/.test(text) ? "#5dff7a" : "#ffd84a";
      const t2 = (() => { const c = document.createElement("canvas"); c.width = 1024; c.height = 256; const g = c.getContext("2d");
        let size = 150; g.font = `${size}px "Arial Black"`; while (g.measureText(text).width > 960 && size > 40) { size -= 8; g.font = `${size}px "Arial Black"`; }
        g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round"; g.lineWidth = 22; g.strokeStyle = "#000"; g.strokeText(text, 512, 132); g.fillStyle = col; g.fillText(text, 512, 132);
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(ctx.W * 0.9, ctx.W * 0.9 / 4), new THREE.MeshBasicMaterial({ map: t2, transparent: true, toneMapped: false, depthTest: false }));
      plane.position.set(0, ctx.H / 2 - ctx.H * 0.24, 0); ctx.overlay.add(plane);
      return { update(t) { const k = t < 0.25 ? 0.3 + 1.0 * ease(t / 0.25) + 0.15 * Math.sin(t / 0.25 * Math.PI) : 1 + 0.03 * Math.sin(t * 8); plane.scale.setScalar(k); plane.rotation.z = 0.04 * Math.sin(t * 5); } };
    }
    case "emote": {
      const sym = b || "!", col = { "?": "#7fd0ff", "!": "#ffd84a", "!!": "#ff5a5a", "...": "#ffffff", "zzz": "#c7b8ff", "<3": "#ff6b9a" }[sym] || "#ffffff";
      const sp = sprite(symbol(sym === "<3" ? "♥" : sym, col)); ctx.world.add(sp);
      return { update(t) { const c = who(), p = c.pos(), k = ease(t / 0.2); sp.position.set(p.x + 0.9 * c.h / 5, p.y + c.h + 0.1 + 0.1 * Math.sin(t * 6), p.z + 0.5); sp.scale.setScalar(1.3 * k * c.h / 5); } };
    }
    case "hearts":
    case "tears":
    case "sweat": {
      const n = type === "hearts" ? 6 : type === "tears" ? 10 : 1;
      const m = type === "hearts" ? symbol("♥", "#ff4d7a") : symbol("●", "#7fd0ff", 128);
      const sps = Array.from({ length: n }, () => { const s = sprite(m); ctx.world.add(s); return [s, r()]; });
      return { update(t) {
        const c = who(), p = c.pos(), sc = c.h / 5, hy = p.y + c.h * 0.85;
        sps.forEach(([s, q], i) => {
          if (type === "hearts") { const y = (t * 1.2 + q * 2) % 2.4; s.position.set(p.x + (q - 0.5) * 2.4 * sc, hy + y * sc, p.z + 0.6); s.scale.setScalar(0.7 * sc); s.material.opacity = 1 - y / 2.4; }
          else if (type === "tears") { const side = i % 2 ? 0.3 : -0.3, y = ((t * 2.2 + q) % 1.2); s.position.set(p.x + side * sc, hy - 0.1 * sc - y * sc, p.z + 0.75 * sc); s.scale.setScalar(0.18 * sc); }
          else { const y = Math.min(t * 0.4, 0.4); s.position.set(p.x + 0.75 * sc, hy + 0.35 * sc - y * sc, p.z + 0.5 * sc); s.scale.setScalar(0.3 * sc); }
        });
      } };
    }
    case "confetti": {
      const N = 160, cols = ["#ff4d4d", "#ffd34d", "#5dff7a", "#59b8ff", "#c07bff", "#ff7ad9"];
      const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.18, 0.32), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), N);
      const seeds = Array.from({ length: N }, (_, i) => { mesh.setColorAt(i, new THREE.Color(cols[i % cols.length])); return [r(), r(), r(), r()]; });
      ctx.world.add(mesh); const o = new THREE.Object3D(); const c0 = ctx.subject().pos();
      return { update(t) { seeds.forEach(([x, z, s, sp], i) => { const y = 12 - ((t * (1.5 + sp * 1.5) + s * 12) % 13);
        o.position.set(c0.x + (x - 0.5) * 14 + Math.sin(t * 2 + s * 9) * 0.5, y, c0.z + (z - 0.5) * 8 + 1); o.rotation.set(t * 5 * sp, t * 3 * s, t * 4); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); });
        mesh.instanceMatrix.needsUpdate = true; } };
    }
    case "rain": {
      const N = 900, geo = new THREE.BufferGeometry(), arr = new Float32Array(N * 6), seeds = Array.from({ length: N }, () => [r(), r(), r()]);
      geo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
      const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: "#a8c8ff", transparent: true, opacity: 0.55 })); ctx.world.add(lines);
      ctx.lights.hemi.intensity *= 0.6; ctx.lights.sun.intensity *= 0.4; const c0 = ctx.subject().pos();
      return { update(t) { seeds.forEach(([x, z, s], i) => { const y = 14 - ((t * 22 + s * 14) % 14), X = c0.x + (x - 0.5) * 24, Z = c0.z + (z - 0.5) * 20;
        arr.set([X, y, Z, X + 0.05, y + 0.7, Z], i * 6); }); geo.attributes.position.needsUpdate = true; } };
    }
    case "smoke": {
      const puffs = Array.from({ length: 14 }, () => { const s = sprite(radial("#8a8f99"), { opacity: 0.5 }); ctx.world.add(s); return [s, r(), r()]; });
      return { update(t) { const c = who(), p = c.pos(); puffs.forEach(([s, q, w]) => { const y = (t * 0.9 + q * 3) % 3;
        s.position.set(p.x + (w - 0.5) * 2.5 + Math.sin(t + q * 6) * 0.3, p.y + 0.5 + y * c.h / 3, p.z + 0.4); s.scale.setScalar(1 + y); s.material.opacity = 0.45 * (1 - y / 3); }); } };
    }
    case "spotlight": {
      const s = new THREE.SpotLight("#fff4dc", 260, 40, 0.3, 0.5, 1.1); s.castShadow = true; ctx.world.add(s, s.target);
      ctx.lights.hemi.intensity *= 0.35; ctx.lights.sun.intensity *= 0.15;
      return { update() { const c = who(), p = c.pos(); s.position.set(p.x, p.y + 12, p.z + 9); s.target.position.set(p.x, p.y + c.h * 0.6, p.z); } };
    }
    case "darken": ctx.lights.hemi.intensity *= 0.45; ctx.lights.sun.intensity *= 0.35; return { update() {} };
    case "shake": return { update(t) { ctx.shake(0.07 + 0.03 * Math.sin(t * 3)); } };
    case "flashback": Object.assign(ctx.post, { sepia: 0.7, edgeBlur: Math.max(ctx.post.edgeBlur, 0.9), vignette: ctx.post.vignette + 0.25, grain: 0.05, bloom: ctx.post.bloom + 0.3 });
      return { update() {} };
    case "glitch": return { update(t) { const f = Math.floor(t * 14); ctx.post.glitch = t < 0.35 ? 1 : (Math.sin(f * 12.9898) * 43758.5 % 1 > 0.82 ? 0.8 : 0); } };
    case "static": Object.assign(ctx.post, { grain: 0.3, scan: 0.7, saturation: ctx.post.saturation * 0.4 });
      return { update(t) { ctx.post.glitch = (Math.sin(Math.floor(t * 14) * 7.31) * 43758.5 % 1) > 0.7 ? 0.4 : 0.05; } };
    case "slowmo": ctx.timeScale = 0.4; return { update() {} };
    case "card":
    case "timeskip": {
      const [l1, l2] = spec.slice(type.length + 1).split("|");
      const wes = type === "card";
      const c = document.createElement("canvas"); c.width = 1080; c.height = 1920; const g = c.getContext("2d");
      g.fillStyle = wes ? "#f3d9c4" : "#000"; g.fillRect(0, 0, 1080, 1920);
      if (wes) { g.strokeStyle = "#b5523b"; g.lineWidth = 10; g.strokeRect(70, 640, 940, 640); }
      g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = wes ? "#5a2a1e" : "#fff";
      const fit = (txt, size, font, y) => { let s = size; g.font = `${s}px ${font}`; while (g.measureText(txt).width > 860 && s > 30) { s -= 4; g.font = `${s}px ${font}`; } g.fillText(txt, 540, y); };
      if (l2) { fit(l1, 58, wes ? "Georgia" : '"Arial"', 860); fit(l2, 96, wes ? "italic Georgia" : '"Arial Black"', 1020); }
      else fit(l1, wes ? 92 : 84, wes ? "italic Georgia" : '"Arial Black"', 960);
      const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(ctx.W, ctx.H), new THREE.MeshBasicMaterial({ map: tx, transparent: true, toneMapped: false, depthTest: false }));
      ctx.overlay.add(plane);
      const hold = wes ? 1.4 : 1.1;
      return { update(_t, _d, t) { plane.material.opacity = t < hold ? 1 : Math.max(0, 1 - (t - hold) / 0.2); } };
    }
    case "pov": {
      const text = "POV: " + spec.slice(4);
      const c = document.createElement("canvas"); c.width = 1024; c.height = 160; const g = c.getContext("2d");
      g.font = '64px "Arial Black"'; const w = Math.min(1000, g.measureText(text).width + 60);
      g.fillStyle = "rgba(0,0,0,0.65)"; g.beginPath(); g.roundRect(0, 20, w, 120, 24); g.fill();
      g.fillStyle = "#fff"; g.textBaseline = "middle"; g.fillText(text, 30, 82, 940);
      const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
      const pw = ctx.W * 0.78, plane = new THREE.Mesh(new THREE.PlaneGeometry(pw, pw * 160 / 1024), new THREE.MeshBasicMaterial({ map: tx, transparent: true, toneMapped: false, depthTest: false }));
      plane.position.set(-ctx.W / 2 + pw / 2 + ctx.W * 0.05, ctx.H / 2 - ctx.H * 0.1, 0); ctx.overlay.add(plane);
      return { update(_t, _d, t) { plane.material.opacity = Math.min(1, t / 0.15); } };
    }
    case "flash": {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(ctx.W, ctx.H), new THREE.MeshBasicMaterial({ color: "#fff", transparent: true, toneMapped: false, depthTest: false }));
      ctx.overlay.add(plane); return { update(_t, _d, t) { plane.material.opacity = Math.max(0, 0.85 - t / 0.22); } };
    }
  }
  return { update() {} };
}
