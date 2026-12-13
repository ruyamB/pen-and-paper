// Body physics: actors don't snap to poses, they are pulled toward them by damped springs.
// - Each joint group has its own stiffness: legs are firm (the gait must read), the head is loose
//   (it lags and settles after the body: follow-through), the arms sit between.
// - Damping slightly under critical gives a small overshoot, the "weight" that rigid snaps lack.
// - Deterministic: the state is re-simulated from the start of the shot at a fixed step, so any
//   frame (and any render batch) gives the same result.
const CH = [ // [name, read(p), write(p, v), stiffness]
  ["aR0", (p) => p.aR[0], (p, v) => (p.aR[0] = v), 70], ["aR1", (p) => p.aR[1], (p, v) => (p.aR[1] = v), 70],
  ["aL0", (p) => p.aL[0], (p, v) => (p.aL[0] = v), 70], ["aL1", (p) => p.aL[1], (p, v) => (p.aL[1] = v), 70],
  ["eR", (p) => p.eR, (p, v) => (p.eR = v), 55], ["eL", (p) => p.eL, (p, v) => (p.eL = v), 55],
  ["lR", (p) => p.lR, (p, v) => (p.lR = v), 420], ["lL", (p) => p.lL, (p, v) => (p.lL = v), 420],
  ["kR", (p) => p.kR, (p, v) => (p.kR = v), 380], ["kL", (p) => p.kL, (p, v) => (p.kL = v), 380],
  ["lean0", (p) => p.lean[0], (p, v) => (p.lean[0] = v), 60], ["lean1", (p) => p.lean[1], (p, v) => (p.lean[1] = v), 60],
  ["torsoY", (p) => p.torsoY, (p, v) => (p.torsoY = v), 90], ["hipZ", (p) => p.hipZ, (p, v) => (p.hipZ = v), 120],
  ["h0", (p) => p.head[0], (p, v) => (p.head[0] = v), 32], ["h1", (p) => p.head[1], (p, v) => (p.head[1] = v), 26],
  ["h2", (p) => p.head[2], (p, v) => (p.head[2] = v), 32],
  ["y", (p) => p.y, (p, v) => (p.y = v), 260], ["jump", (p) => p.jump, (p, v) => (p.jump = v), 520],
  ["rotX", (p) => p.rotX, (p, v) => (p.rotX = v), 140], ["rotY", (p) => p.rotY, (p, v) => (p.rotY = v), 80],
];
const DT = 1 / 120, ZETA = 0.78;

export class Motion {
  // targetAt(t) -> pose object; start -> pose the actor holds at the cut (continuity from the previous shot)
  constructor(targetAt, start) {
    this.targetAt = targetAt; this.start = start; this.reset();
  }
  reset() {
    this.t = 0; this.x = CH.map(([, r]) => r(this.start)); this.v = CH.map(() => 0); this.swing = 0; this.sv = 0;
  }
  at(t) {
    if (t < this.t - 1e-6) this.reset();
    let tgt;
    while (this.t + DT <= t + 1e-9) {
      tgt = this.targetAt(this.t);
      const prevTorso = this.x[10];
      for (let i = 0; i < CH.length; i++) {
        const k = CH[i][3], c = 2 * ZETA * Math.sqrt(k);
        this.v[i] += (k * (CH[i][1](tgt) - this.x[i]) - c * this.v[i]) * DT;
        this.x[i] += this.v[i] * DT;
      }
      // cloth/accessory swing driven by how fast the torso pitches (secondary motion)
      const acc = (this.x[10] - prevTorso) / DT;
      this.sv += (-60 * this.swing - 9 * this.sv + acc * 3) * DT; this.swing += this.sv * DT;
      this.t += DT;
    }
    const out = this.targetAt(t);
    for (let i = 0; i < CH.length; i++) CH[i][2](out, this.x[i]);
    out.swing = this.swing;
    return out;
  }
}
