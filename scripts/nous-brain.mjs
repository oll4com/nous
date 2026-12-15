// Nous's emblem for the app: SpaceApp's own NousBrain3D (apps/web/src/features/nous/NousBrain3D.tsx), the same nodes, links and
// projection, drawn as SVG frames and encoded to looping animated WebP with ffmpeg (librsvg, libwebp_anim). Upgraded for the app:
// colour by depth, a glow and a halo, and sparks that run along the links (a few at rest, many while Nous thinks).
// Run: node scripts/nous-brain.mjs  (writes assets/images/nous-brain.webp and nous-brain-thinking.webp)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// 4:3, as the brain is wider than tall: 64 x 48 pt in the header at 4.5x, and the empty conversation's larger one.
const W = 288;
const H = 216;
const NODE_COUNT = 110;
const LINKS_PER_NODE = 2;
const NEAR = [97, 210, 195]; // the dock's accent
const FAR = [96, 140, 255];
const CORE = [244, 239, 229];
// Drawn on the app's background (colors.bg): opaque frames are a fraction of the size of frames with alpha.
const BG = '#0f1112';

// NousBrain3D's brainNodes and memory-3d's projectMemoryPoint, unchanged.
function brainNodes() {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const points = [];
  for (let index = 0; index < NODE_COUNT; index += 1) {
    const y = 1 - (2 * (index + 0.5)) / NODE_COUNT;
    const ring = Math.sqrt(1 - y * y);
    const theta = index * golden;
    const x = Math.cos(theta) * ring;
    const z = Math.sin(theta) * ring;
    const ripple = 1 + 0.07 * Math.sin(theta * 5) * Math.sin(y * 9);
    const side = x >= 0 ? 1 : -1;
    let height = y * 40 * ripple;
    if (height < -22) height = -22 + (height + 22) * 0.45;
    points.push({ x: x * 44 * ripple + side * 5, y: height, z: z * 58 * ripple });
  }
  const links = [];
  const seen = new Set();
  points.forEach((point, index) => {
    const nearest = points.map((other, at) => ({ at, distance: (other.x - point.x) ** 2 + (other.y - point.y) ** 2 + (other.z - point.z) ** 2 }))
      .filter((entry) => entry.at !== index && Math.sign(points[entry.at].x) === Math.sign(point.x))
      .sort((left, right) => left.distance - right.distance).slice(0, LINKS_PER_NODE);
    for (const { at } of nearest) {
      const key = index < at ? `${index}:${at}` : `${at}:${index}`;
      if (!seen.has(key)) { seen.add(key); links.push([index, at]); }
    }
  });
  return { points, links };
}
function project(point, yaw, scale) {
  const pitch = -0.28;
  const x = point.x * Math.cos(yaw) + point.z * Math.sin(yaw);
  const depth = -point.x * Math.sin(yaw) + point.z * Math.cos(yaw);
  const y = point.y * Math.cos(pitch) - depth * Math.sin(pitch);
  const z = point.y * Math.sin(pitch) + depth * Math.cos(pitch);
  const perspective = 650 / Math.max(120, 650 + z * scale);
  return { x: W / 2 + x * scale * perspective, y: H / 2 - y * scale * perspective, z, perspective };
}

const { points, links } = brainNodes();
const neighbours = points.map((_, index) => links.flatMap(([a, b]) => (a === index ? [b] : b === index ? [a] : [])));
let seed = 7; // the same frames on every run
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const mix = (t, alpha) => `rgba(${NEAR.map((v, i) => Math.round(v + (FAR[i] - v) * t)).join(',')},${alpha.toFixed(3)})`;
const f = (n) => n.toFixed(1);

/** One loop: a full turn in `frames`; `chains` sparks, each `hops` links long; every spark is out before the loop starts again. */
function render(file, { frames, fps, chains, hops, hopFrames }) {
  const life = (hops + 2) * hopFrames;
  const sparks = Array.from({ length: chains }, () => {
    const path = [Math.floor(random() * NODE_COUNT)];
    while (path.length <= hops) {
      const next = neighbours[path.at(-1)].filter((n) => n !== path.at(-2));
      path.push(next.length ? next[Math.floor(random() * next.length)] : path.at(-2));
    }
    return { start: Math.floor(random() * (frames - life)), path };
  });
  const scale = W / 135; // NousBrain3D's size / 150, a little larger: the turning brain fills the frame with room for the glow
  const dir = mkdtempSync(join(tmpdir(), 'nous-brain-'));
  for (let frame = 0; frame < frames; frame += 1) {
    const projected = points.map((point) => project(point, 0.6 + (2 * Math.PI * frame) / frames, scale));
    const light = new Map();
    const runners = [];
    for (const spark of sparks) {
      const t = (frame - spark.start) / hopFrames;
      if (t < 0 || t > hops + 2) continue;
      spark.path.forEach((node, at) => { if (t >= at) light.set(node, Math.max(light.get(node) ?? 0, 1 - (t - at) / 2)); });
      if (t < hops) {
        const k = Math.floor(t), p = t - k, a = projected[spark.path[k]], b = projected[spark.path[k + 1]];
        runners.push({ x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p });
      }
    }
    const depth = (z) => Math.min(1, Math.max(0, (z + 60) / 120));
    const radius = (point) => Math.max(1.2, 3.8 * point.perspective);
    const order = [...projected.keys()].sort((a, b) => projected[b].z - projected[a].z);
    const out = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
      '<defs><radialGradient id="halo"><stop offset="0" stop-color="rgb(97,210,195)" stop-opacity="0.20"/><stop offset="0.6" stop-color="rgb(97,210,195)" stop-opacity="0.06"/>',
      '<stop offset="1" stop-color="rgb(97,210,195)" stop-opacity="0"/></radialGradient><filter id="glow" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="6"/></filter></defs>',
      `<rect width="${W}" height="${H}" fill="${BG}"/><ellipse cx="${W / 2}" cy="${H / 2}" rx="${W / 2}" ry="${H / 2}" fill="url(#halo)"/>`, '<g filter="url(#glow)">'];
    for (const index of order) {
      const point = projected[index];
      const lit = light.get(index) ?? 0;
      out.push(`<circle cx="${f(point.x)}" cy="${f(point.y)}" r="${f(radius(point) * (2.4 + lit * 2))}" fill="${mix(depth(point.z), 0.16 + lit * 0.6)}"/>`);
    }
    out.push('</g>');
    for (const [from, to] of links) {
      const a = projected[from], b = projected[to];
      const lit = Math.min(light.get(from) ?? 0, light.get(to) ?? 0);
      const alpha = Math.max(0.16, Math.min(0.6, 0.36 - (a.z + b.z) / 400)) + lit * 0.45;
      out.push(`<line x1="${f(a.x)}" y1="${f(a.y)}" x2="${f(b.x)}" y2="${f(b.y)}" stroke="${mix(depth((a.z + b.z) / 2), alpha)}" stroke-width="${f(1.7 + lit * 2)}" stroke-linecap="round"/>`);
    }
    for (const index of order) {
      const point = projected[index];
      const lit = light.get(index) ?? 0;
      // Nearer nodes are larger and brighter: the depth reads without shading.
      out.push(`<circle cx="${f(point.x)}" cy="${f(point.y)}" r="${f(radius(point) * (1 + lit * 0.6))}" fill="${mix(depth(point.z), Math.max(0.35, Math.min(1, 0.75 - point.z / 120)))}"/>`);
      if (lit > 0) out.push(`<circle cx="${f(point.x)}" cy="${f(point.y)}" r="${f(radius(point) * 0.7)}" fill="rgba(${CORE.join(',')},${lit.toFixed(3)})"/>`);
    }
    for (const runner of runners) {
      out.push(`<circle cx="${f(runner.x)}" cy="${f(runner.y)}" r="9" fill="rgba(${NEAR.join(',')},0.35)"/><circle cx="${f(runner.x)}" cy="${f(runner.y)}" r="3.6" fill="rgb(${CORE.join(',')})"/>`);
    }
    out.push('</svg>');
    writeFileSync(join(dir, `f${String(frame).padStart(4, '0')}.svg`), out.join(''));
  }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(dir, 'f%04d.svg'),
    '-c:v', 'libwebp_anim', '-pix_fmt', 'yuv420p', '-quality', '80', '-compression_level', '3', '-loop', '0', file]);
  rmSync(dir, { recursive: true });
}

const assets = new URL('../assets/images/', import.meta.url).pathname;
// At rest a slow turn (NousBrain3D: about 17 s) and now and then a spark; thinking turns faster (about 5 s) and fires all over.
render(join(assets, 'nous-brain.webp'), { frames: 180, fps: 15, chains: 6, hops: 4, hopFrames: 4 });
render(join(assets, 'nous-brain-thinking.webp'), { frames: 120, fps: 24, chains: 26, hops: 5, hopFrames: 3 });
console.log('nous-brain: assets/images/nous-brain.webp, nous-brain-thinking.webp');
