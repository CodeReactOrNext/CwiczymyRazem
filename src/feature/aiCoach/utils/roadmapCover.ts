/**
 * A cover drawn from the roadmap itself, for roadmaps that have no picture of
 * their own (the ones players generate). The roadmap's id is the seed: the same
 * roadmap always gets the same cover, and the seed also picks the family
 * (contour map or ridges), its variant and its hue. The shape comes from the
 * roadmap — a hill or a bump per phase, sized by its steps — and the steps
 * already finished are drawn in emerald, the one under way in white.
 */

export type CoverStepState = "done" | "current" | "todo";

export interface CoverInput {
  /** Usually the roadmap's id. */
  seed: string;
  /** Step states per phase, in map order. */
  road: CoverStepState[][];
  level?: string;
}

export interface CoverVariant {
  family: "topo" | "ridge";
  /** Contour map: where the hills stand (row, cluster, diagonal, ring). */
  layout: number;
  /** Contour map: lines, shaded, terraces, archipelago, side section. */
  render: number;
  /** Ridges: horizontal, concentric, vertical, diagonal, corner arcs, wave, spiral. */
  form: number;
  /** Ridges drawn as dots instead of lines. */
  dotted: boolean;
}

export const TOPO_LAYOUTS = 4;
export const TOPO_RENDERS = 5;
export const RIDGE_FORMS = 7;

type Ctx = CanvasRenderingContext2D;
type Rgb = [number, number, number];

interface Step {
  phase: number;
  n: number;
  st: CoverStepState;
}

interface Model {
  seed: number;
  total: number;
  steps: Step[];
  phases: number[];
  phaseState: CoverStepState[];
  lvl: number;
  bg: string;
  ink: (alpha: number) => string;
  progColor: (st: CoverStepState) => string | null;
  variant: CoverVariant;
}

// The app's accents at their -300 tints: cyan, amber, orange, emerald, purple.
const HUES: Rgb[] = [
  [103, 232, 249],
  [252, 211, 77],
  [253, 186, 116],
  [110, 231, 183],
  [216, 180, 254],
];
const EMERALD = "#10b981";
const WHITE = "#ffffff";
const LEVELS: Record<string, number> = {
  "Absolute Beginner": 0,
  Beginner: 1,
  Intermediate: 2,
  Advanced: 3,
};

/** cyrb53-style string hash, always a non-negative 32-bit integer. */
export const hashString = (str: string): number => {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0) ^ (h1 >>> 0)) >>> 0;
};

/** mulberry32: a small seeded generator of numbers in [0, 1). */
export const rngFrom = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Smooth 2D value noise on a wrapping 64×64 lattice. */
const makeNoise = (rng: () => number) => {
  const N = 64;
  const g = new Float32Array(N * N);
  for (let i = 0; i < g.length; i++) g[i] = rng();
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const at = (x: number, y: number) =>
    g[(((y % N) + N) % N) * N + (((x % N) + N) % N)];
  return (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = smooth(x - xi);
    const yf = smooth(y - yi);
    const a = at(xi, yi);
    const b = at(xi + 1, yi);
    const c = at(xi, yi + 1);
    const d = at(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
};

const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));

/** What the seed makes of a roadmap: family, variant. */
export const pickCoverVariant = (seedId: string): CoverVariant => {
  const seed = hashString(`${seedId}:0`);
  const family = hashString(`${seedId}:algo:0`) % 2 === 0 ? "topo" : "ridge";
  const r = rngFrom(seed ^ 0x51ed27);
  const topo = Math.floor(r() * TOPO_LAYOUTS * TOPO_RENDERS);
  const ridge = Math.floor(r() * RIDGE_FORMS * 2);
  return {
    family,
    layout: Math.floor(topo / TOPO_RENDERS),
    render: topo % TOPO_RENDERS,
    form: Math.floor(ridge / 2),
    dotted: ridge % 2 === 1,
  };
};

const buildModel = (input: CoverInput, variant: CoverVariant): Model => {
  const seed = hashString(`${input.seed}:0`);
  let road = input.road.filter((phase) => phase.length > 0);
  if (road.length === 0) road = [["todo"]];
  const steps: Step[] = [];
  road.forEach((phase, p) =>
    phase.forEach((st) => steps.push({ phase: p, n: steps.length, st })),
  );
  let currentPlaced = false;
  const phaseState = road.map((phase): CoverStepState => {
    if (phase.every((st) => st === "done")) return "done";
    if (currentPlaced) return "todo";
    currentPlaced = true;
    return "current";
  });
  const hue = HUES[seed % HUES.length];
  const ink = (alpha: number) => `rgba(${hue[0]},${hue[1]},${hue[2]},${alpha})`;
  return {
    seed,
    total: steps.length,
    steps,
    phases: road.map((phase) => phase.length),
    phaseState,
    lvl: LEVELS[input.level ?? ""] ?? 1,
    bg: `rgb(${Math.round(31 + hue[0] * 0.07)},${Math.round(31 + hue[1] * 0.07)},${Math.round(35 + hue[2] * 0.07)})`,
    ink,
    progColor: (st) =>
      st === "done" ? EMERALD : st === "current" ? WHITE : null,
    variant,
  };
};

/* ------------------------------ contour map ------------------------------ */

interface Hill {
  x: number;
  y: number;
  r: number;
  a: number;
}

const topoHills = (
  w: number,
  h: number,
  m: Model,
  rng: () => number,
): Hill[] => {
  const P = m.phases.length;
  const maxSize = Math.max(...m.phases);
  const wide = w / h > 1.6;
  const base = Math.min(w, h);
  const layout = m.variant.layout;
  return m.phases.map((size, i) => {
    const t = P < 2 ? 0.5 : i / (P - 1);
    let x: number;
    let y: number;
    if (layout === 0) {
      x = w * (0.14 + 0.72 * t) + (rng() - 0.5) * w * 0.08;
      y = h * (0.28 + 0.44 * rng());
    } else if (layout === 1) {
      const a = (i / P) * Math.PI * 2 + rng();
      const d = base * (0.1 + 0.18 * rng());
      x = w / 2 + Math.cos(a) * d * (wide ? 2.2 : 1);
      y = h / 2 + Math.sin(a) * d;
    } else if (layout === 2) {
      x = w * (0.15 + 0.7 * t) + (rng() - 0.5) * w * 0.06;
      y = h * (0.8 - 0.6 * t) + (rng() - 0.5) * h * 0.1;
    } else {
      const a = -Math.PI / 2 + (i / P) * Math.PI * 2 + (rng() - 0.5) * 0.4;
      x = w / 2 + Math.cos(a) * w * 0.3;
      y = h / 2 + Math.sin(a) * h * 0.3;
    }
    return {
      x,
      y,
      r:
        base *
        (0.14 + (0.13 * size) / maxSize) *
        (wide ? 1.25 : 1) *
        (layout === 1 ? 0.85 : 1),
      a: 0.55 + (0.45 * size) / maxSize,
    };
  });
};

/** Marching squares: adds the segments of one contour level to the path. */
const contourPath = (
  ctx: Ctx,
  f: Float32Array,
  W: number,
  cols: number,
  rows: number,
  cell: number,
  lv: number,
) => {
  const seg = (p: number[], q: number[]) => {
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(q[0], q[1]);
  };
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = f[j * W + i];
      const b = f[j * W + i + 1];
      const c = f[(j + 1) * W + i + 1];
      const d = f[(j + 1) * W + i];
      const idx =
        (Number(a > lv) << 3) |
        (Number(b > lv) << 2) |
        (Number(c > lv) << 1) |
        Number(d > lv);
      if (idx === 0 || idx === 15) continue;
      const T = [(i + (lv - a) / (b - a)) * cell, j * cell];
      const R = [(i + 1) * cell, (j + (lv - b) / (c - b)) * cell];
      const B = [(i + (lv - d) / (c - d)) * cell, (j + 1) * cell];
      const L = [i * cell, (j + (lv - a) / (d - a)) * cell];
      switch (idx) {
        case 1:
        case 14:
          seg(L, B);
          break;
        case 2:
        case 13:
          seg(B, R);
          break;
        case 3:
        case 12:
          seg(L, R);
          break;
        case 4:
        case 11:
          seg(T, R);
          break;
        case 6:
        case 9:
          seg(T, B);
          break;
        case 7:
        case 8:
          seg(L, T);
          break;
        case 5:
          seg(L, T);
          seg(B, R);
          break;
        case 10:
          seg(T, R);
          seg(L, B);
          break;
      }
    }
  }
};

/** The dashed trail over the hilltops, travelled part in emerald, a flag on the last. */
const topoTrail = (ctx: Ctx, m: Model, pts: { x: number; y: number }[]) => {
  const P = pts.length;
  const trace = (list: { x: number; y: number }[]) => {
    ctx.beginPath();
    list.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
  };
  ctx.setLineDash([2.5, 3.5]);
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = m.ink(0.85);
  trace(pts);
  ctx.setLineDash([]);
  const current = m.phaseState.indexOf("current");
  ctx.strokeStyle = EMERALD;
  ctx.lineWidth = 2;
  trace(pts.slice(0, (current < 0 ? P - 1 : current) + 1));
  pts.forEach((p, i) => {
    ctx.fillStyle = m.progColor(m.phaseState[i]) ?? m.ink(0.95);
    ctx.beginPath();
    ctx.arc(p.x, p.y, i === P - 1 ? 3.6 : 2.4, 0, Math.PI * 2);
    ctx.fill();
  });
  const last = pts[P - 1];
  ctx.strokeStyle = m.ink(0.95);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(last.x, last.y);
  ctx.lineTo(last.x, last.y - 14);
  ctx.stroke();
  ctx.fillStyle = m.ink(0.95);
  ctx.beginPath();
  ctx.moveTo(last.x, last.y - 14);
  ctx.lineTo(last.x + 8, last.y - 11);
  ctx.lineTo(last.x, last.y - 8);
  ctx.fill();
};

const drawTopo = (ctx: Ctx, w: number, h: number, m: Model) => {
  const v = m.variant;
  const rng = rngFrom(m.seed);
  const noise = makeNoise(rng);
  const hills = topoHills(w, h, m, rng);
  const nsc = 0.018 + rng() * 0.01;
  const field = (x: number, y: number) => {
    let s = 0;
    for (const hill of hills) {
      const dx = x - hill.x;
      const dy = y - hill.y;
      s += hill.a * Math.exp(-(dx * dx + dy * dy) / (2 * hill.r * hill.r));
    }
    return (
      s +
      0.32 * noise(x * nsc, y * nsc) +
      0.08 * noise(x * nsc * 3 + 40, y * nsc * 3)
    );
  };
  const cell = 3;
  const cols = Math.ceil(w / cell);
  const rows = Math.ceil(h / cell);
  const W = cols + 1;
  const f = new Float32Array(W * (rows + 1));
  let mn = Infinity;
  let mx = -Infinity;
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const val = field(i * cell, j * cell);
      f[j * W + i] = val;
      if (val < mn) mn = val;
      if (val > mx) mx = val;
    }
  }
  const span = mx - mn || 1;
  const norm = (val: number) => (val - mn) / span;
  const L = 9 + m.lvl * 3;

  if (v.render === 4) {
    // Side section: the same terrain seen from the side, a profile every few rows.
    const N = 15 + m.lvl * 3;
    const top = h * 0.34;
    const bottom = h * 0.96;
    const gap = (bottom - top) / (N - 1);
    const lift = h * 0.3;
    for (let j = 0; j < N; j++) {
      const ym = (j / (N - 1)) * h;
      const y0 = top + j * gap;
      const pts: number[][] = [];
      for (let x = 0; x <= w; x += 2)
        pts.push([x, y0 - lift * norm(field(x, ym))]);
      ctx.beginPath();
      pts.forEach((p, i) =>
        i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]),
      );
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fillStyle = m.bg;
      ctx.fill();
      ctx.beginPath();
      pts.forEach((p, i) =>
        i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]),
      );
      ctx.strokeStyle = j % 4 === 0 ? m.ink(0.7) : m.ink(0.34);
      ctx.lineWidth = j % 4 === 0 ? 1.2 : 0.9;
      ctx.stroke();
    }
    topoTrail(
      ctx,
      m,
      hills.map((hill) => ({
        x: hill.x,
        y:
          top +
          (hill.y / h) * (bottom - top) -
          lift * norm(field(hill.x, hill.y)),
      })),
    );
    return;
  }

  const sea = 0.38;
  if (v.render >= 1) {
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const u = norm(f[j * W + i]);
        const band = Math.floor(u * L);
        let alpha = 0;
        if (v.render === 1) alpha = Math.min(0.03 * band, 0.34);
        else if (v.render === 2) alpha = band % 2 ? 0.12 : band > 0 ? 0.03 : 0;
        else alpha = u < sea ? 0 : 0.06 + 0.035 * (band - Math.floor(sea * L));
        if (alpha <= 0) continue;
        ctx.fillStyle = m.ink(alpha);
        ctx.fillRect(i * cell, j * cell, cell + 0.5, cell + 0.5);
      }
    }
  }
  if (v.render === 3) {
    // Water as short strokes, the way old maps hatch it.
    ctx.strokeStyle = m.ink(0.22);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let j = 2; j < rows; j += 3) {
      for (let i = 0; i < cols; i += 2) {
        if (norm(f[j * W + i]) < sea - 0.05 && rng() < 0.2) {
          ctx.moveTo(i * cell, j * cell);
          ctx.lineTo(i * cell + 5, j * cell);
        }
      }
    }
    ctx.stroke();
  }
  const coastLevel = Math.ceil(sea * L);
  for (let l = 1; l < L; l++) {
    if (v.render === 3 && l < coastLevel) continue;
    const coast = v.render === 3 && l === coastLevel;
    // Every fourth contour heavier, as index contours are on a map.
    const index = l % 4 === 0;
    ctx.strokeStyle = coast
      ? m.ink(0.85)
      : m.ink(index ? 0.62 : v.render === 2 ? 0.2 : 0.28);
    ctx.lineWidth = coast ? 1.6 : index ? 1.25 : 0.8;
    ctx.beginPath();
    contourPath(ctx, f, W, cols, rows, cell, mn + (span * l) / L);
    ctx.stroke();
  }
  topoTrail(ctx, m, hills);
};

/* --------------------------------- ridges -------------------------------- */

const ridgeColor = (m: Model, s: Step) =>
  m.progColor(s.st) ?? (s.phase % 2 ? m.ink(0.5) : m.ink(0.88));
const ridgeWidth = (m: Model, s: Step) =>
  m.progColor(s.st) === WHITE ? 1.8 : 1.15;

interface RidgeLinesOptions {
  top?: number;
  bottom?: number;
  minN?: number;
  maxN?: number;
}

/** A line per step, each with a bump where its phase sits; lower lines hide the ones behind. */
const drawRidgeLines = (
  ctx: Ctx,
  w: number,
  h: number,
  m: Model,
  o: RidgeLinesOptions = {},
) => {
  const rng = rngFrom(m.seed);
  const noise = makeNoise(rng);
  const N = clamp(m.total, o.minN ?? 10, o.maxN ?? 22);
  const top = h * (o.top ?? 0.3);
  const bottom = h * (o.bottom ?? 0.9);
  const gap = (bottom - top) / (N - 1);
  const amp = Math.min(gap * 3.4, h * 0.22);
  const centers = m.phases.map(() => ({
    c: 0.25 + 0.5 * rng(),
    wd: 0.06 + 0.08 * rng(),
    c2: rng(),
    wd2: 0.04 + 0.05 * rng(),
  }));
  const margin = w * 0.07;
  for (let j = 0; j < N; j++) {
    const s = m.steps[Math.floor((j * m.total) / N)];
    const ph = centers[s.phase];
    const y0 = top + j * gap;
    const k = 0.55 + 0.45 * rng();
    const pts: number[][] = [];
    for (let x = 0; x <= w; x += 2) {
      const u = x / w;
      const edge =
        clamp((x - margin) / (w * 0.12), 0, 1) *
        clamp((w - margin - x) / (w * 0.12), 0, 1);
      const g1 = Math.exp(-((u - ph.c) ** 2) / (2 * ph.wd * ph.wd));
      const g2 = 0.4 * Math.exp(-((u - ph.c2) ** 2) / (2 * ph.wd2 * ph.wd2));
      const n = noise(x * 0.06, j * 3.1) - 0.5;
      pts.push([x, y0 - amp * edge * (k * g1 + g2 + 0.35 * n * (0.3 + g1))]);
    }
    ctx.beginPath();
    pts.forEach((p, i) =>
      i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]),
    );
    ctx.lineTo(w, h + 4);
    ctx.lineTo(0, h + 4);
    ctx.closePath();
    ctx.fillStyle = m.bg;
    ctx.fill();
    ctx.beginPath();
    pts.forEach((p, i) =>
      i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]),
    );
    ctx.strokeStyle = ridgeColor(m, s);
    ctx.lineWidth = ridgeWidth(m, s);
    ctx.stroke();
  }
};

interface RidgeRadialOptions {
  cx: number;
  cy: number;
  R: number;
  r0?: number;
  ex?: number;
  minN?: number;
  maxN?: number;
}

/** Rings around a centre, each bulging towards its phase's angle. */
const drawRidgeRadial = (ctx: Ctx, m: Model, o: RidgeRadialOptions) => {
  const rng = rngFrom(m.seed ^ 0x9e3779b9);
  const noise = makeNoise(rng);
  const N = clamp(m.total, o.minN ?? 8, o.maxN ?? 18);
  const { cx, cy, R } = o;
  const ex = o.ex ?? 1;
  const r0 = o.r0 ?? R * 0.22;
  const gap = (R - r0) / (N - 1);
  const amp = Math.min(gap * 2.6, R * 0.26);
  const centers = m.phases.map(() => ({
    a: rng() * Math.PI * 2,
    wd: 0.22 + 0.35 * rng(),
  }));
  for (let j = N - 1; j >= 0; j--) {
    const s = m.steps[Math.floor((j * m.total) / N)];
    const ph = centers[s.phase];
    const rj = r0 + j * gap;
    const k = 0.5 + 0.5 * rng();
    ctx.beginPath();
    for (let i = 0; i <= 240; i++) {
      const a = (i / 240) * Math.PI * 2;
      const d = Math.atan2(Math.sin(a - ph.a), Math.cos(a - ph.a));
      const g = Math.exp(-(d * d) / (2 * ph.wd * ph.wd));
      const n = noise(Math.cos(a) * 2 + 5, Math.sin(a) * 2 + j * 1.7) - 0.5;
      const r = rj + amp * (k * g + 0.45 * n * (0.3 + g));
      const x = cx + r * Math.cos(a) * ex;
      const y = cy + r * Math.sin(a);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = m.bg;
    ctx.fill();
    ctx.strokeStyle = ridgeColor(m, s);
    ctx.lineWidth = ridgeWidth(m, s);
    ctx.stroke();
  }
};

/** Lines opening symmetrically from the middle, like a recording's envelope. */
const drawRidgeWave = (ctx: Ctx, w: number, h: number, m: Model) => {
  const rng = rngFrom(m.seed ^ 0x2545f491);
  const noise = makeNoise(rng);
  const N = clamp(m.total, 11, 23);
  const cy = h / 2;
  const half = h * 0.42;
  const margin = w * 0.06;
  const centers = m.phases.map(() => ({
    c: 0.12 + 0.76 * rng(),
    wd: 0.04 + 0.07 * rng(),
    k: 0.5 + 0.5 * rng(),
  }));
  const envelope = (x: number) => {
    const u = x / w;
    let s = 0.08;
    for (const c of centers) {
      s += c.k * Math.exp(-((u - c.c) ** 2) / (2 * c.wd * c.wd));
    }
    const edge =
      clamp((x - margin) / (w * 0.1), 0, 1) *
      clamp((w - margin - x) / (w * 0.1), 0, 1);
    return (
      Math.min(1, s * 0.8) * edge * (0.8 + 0.4 * (noise(x * 0.09, 3) - 0.5))
    );
  };
  for (let j = 0; j < N; j++) {
    const q = (j / (N - 1)) * 2 - 1;
    const s = m.steps[Math.floor((j * m.total) / N)];
    ctx.beginPath();
    for (let x = 0; x <= w; x += 2) {
      const y = cy + q * half * envelope(x) + q * 1.5;
      if (x) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.strokeStyle = ridgeColor(m, s);
    ctx.lineWidth = ridgeWidth(m, s);
    ctx.stroke();
  }
};

/** One line wound into a spiral, a few steps per turn, bulging where each phase sits. */
const drawRidgeSpiral = (ctx: Ctx, w: number, h: number, m: Model) => {
  const rng = rngFrom(m.seed ^ 0x68e31da4);
  const noise = makeNoise(rng);
  const turns = clamp(Math.round(m.total / 3), 4, 9);
  const base = Math.min(w, h);
  const cx = w / 2;
  const cy = h / 2;
  const R = base * 0.44;
  const ex = Math.min(w * 0.46, R * 2.4) / R;
  const r0 = R * 0.06;
  const amp = ((R - r0) / turns) * 0.75;
  const rot = rng() * Math.PI * 2;
  const centers = m.phases.map(() => ({
    a: rng() * Math.PI * 2,
    wd: 0.3 + 0.4 * rng(),
  }));
  const T = turns * Math.PI * 2;
  const samples = turns * 100;
  let current = -1;
  let last: number[] | null = null;
  for (let i = 0; i <= samples; i++) {
    const th = (i / samples) * T;
    const u = th / T;
    const s = m.steps[Math.min(m.total - 1, Math.floor(u * m.total))];
    const a = th % (Math.PI * 2);
    const ph = centers[s.phase];
    const d = Math.atan2(Math.sin(a - ph.a), Math.cos(a - ph.a));
    const g = Math.exp(-(d * d) / (2 * ph.wd * ph.wd));
    const r =
      r0 +
      (R - r0) * u +
      amp *
        u *
        (g * 0.9 +
          0.5 * (noise(Math.cos(a) * 2, Math.sin(a) * 2 + u * 9) - 0.5));
    const x = cx + r * Math.cos(th + rot) * ex;
    const y = cy + r * Math.sin(th + rot);
    if (s.n !== current) {
      if (current >= 0) ctx.stroke();
      current = s.n;
      ctx.beginPath();
      ctx.strokeStyle = ridgeColor(m, s);
      ctx.lineWidth = ridgeWidth(m, s);
      if (last) ctx.moveTo(last[0], last[1]);
      else ctx.moveTo(x, y);
    }
    ctx.lineTo(x, y);
    last = [x, y];
  }
  ctx.stroke();
};

const drawRidge = (ctx: Ctx, w: number, h: number, m: Model) => {
  const v = m.variant;
  const D = Math.hypot(w, h);
  const base = Math.min(w, h);
  if (v.dotted) ctx.setLineDash([0.1, 3.4]);
  switch (v.form) {
    case 0:
      drawRidgeLines(ctx, w, h, m);
      break;
    case 1:
      drawRidgeRadial(ctx, m, {
        cx: w / 2,
        cy: h / 2,
        R: base * 0.4,
        ex: Math.min(w * 0.44, base * 0.96) / (base * 0.4),
      });
      break;
    case 2:
      ctx.save();
      ctx.translate(w, 0);
      ctx.rotate(Math.PI / 2);
      drawRidgeLines(ctx, h, w, m);
      ctx.restore();
      break;
    case 3: {
      const angle =
        ((m.seed >>> 7) % 2 ? 1 : -1) *
        (0.45 + (0.3 * ((m.seed >>> 9) % 100)) / 100);
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(angle);
      ctx.translate(-D / 2, -D / 2);
      drawRidgeLines(ctx, D, D, m, {
        top: 0.1,
        bottom: 1.02,
        minN: 16,
        maxN: 30,
      });
      ctx.restore();
      break;
    }
    case 4: {
      const corner = (m.seed >>> 11) % 4;
      drawRidgeRadial(ctx, m, {
        cx: corner % 2 ? w : 0,
        cy: corner < 2 ? h : 0,
        R: D * 1.02,
        r0: D * 0.12,
        minN: 12,
        maxN: 24,
      });
      break;
    }
    case 5:
      drawRidgeWave(ctx, w, h, m);
      break;
    default:
      drawRidgeSpiral(ctx, w, h, m);
  }
  ctx.setLineDash([]);
};

/**
 * Paints the cover into a `w`×`h` box (CSS pixels; the caller sets the
 * device-pixel transform). `variant` overrides what the seed picks — for tests.
 */
export const drawRoadmapCover = (
  ctx: Ctx,
  w: number,
  h: number,
  input: CoverInput,
  variant: CoverVariant = pickCoverVariant(input.seed),
) => {
  const m = buildModel(input, variant);
  ctx.fillStyle = m.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (variant.family === "topo") drawTopo(ctx, w, h, m);
  else drawRidge(ctx, w, h, m);
};
