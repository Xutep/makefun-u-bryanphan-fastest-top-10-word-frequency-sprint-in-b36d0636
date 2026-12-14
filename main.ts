import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const names = readdirSync(inDir);
let name = names[0];
for (let i = 0; i < names.length; i++) {
  if (names[i].endsWith('.in')) { name = names[i]; break; }
}
const buf = readFileSync(inDir + '/' + name);
const n = buf.length;

// Open-addressing table; slots hold distinct-index + 1, and each distinct
// word is stored once by the offset of its first occurrence in buf.
// Words up to 10 letters key exactly on their base-27 packing (27^10 < 2^53).
// Longer words key on length plus their first and last four letters and are
// confirmed by a full byte compare, so no hash collision can merge words.
let cap = 1024;
while (cap < n / 12 && cap < 1048576) cap <<= 1;
let mask = cap - 1;
let slots = new Int32Array(cap);
let starts = new Int32Array(cap);
let lens = new Int32Array(cap);
let counts = new Int32Array(cap);
let keys = new Float64Array(cap);
let distinct = 0;

let i = 0;
while (i < n) {
  while (i < n && (buf[i] < 97 || buf[i] > 122)) i++;
  if (i >= n) break;
  const start = i;
  let p = 0;
  while (i < n) {
    const c = buf[i];
    if (c < 97 || c > 122) break;
    p = p * 27 + (c - 96);
    i++;
  }
  const len = i - start;
  let key;
  if (len <= 10) {
    key = p;
  } else {
    key = len * 4294967296
      + ((buf[start] << 24) | (buf[start + 1] << 16) | (buf[start + 2] << 8) | buf[start + 3]) * 4294967296
      + ((buf[i - 4] << 24) | (buf[i - 3] << 16) | (buf[i - 2] << 8) | buf[i - 1]);
  }
  let h = Math.imul(key % 4294967296, 2654435761) ^ Math.imul((key / 4294967296) | 0, 2246822519);
  h ^= h >>> 15;
  let s = h & mask;
  for (;;) {
    const v = slots[s];
    if (v === 0) {
      const d = distinct++;
      slots[s] = d + 1;
      starts[d] = start;
      lens[d] = len;
      counts[d] = 1;
      keys[d] = key;
      if (distinct * 2 > cap) {
        const old = slots;
        cap <<= 1; mask = cap - 1;
        slots = new Int32Array(cap);
        const ns = new Int32Array(cap); ns.set(starts); starts = ns;
        const nl = new Int32Array(cap); nl.set(lens); lens = nl;
        const nc = new Int32Array(cap); nc.set(counts); counts = nc;
        const nk = new Float64Array(cap); nk.set(keys); keys = nk;
        for (let j = 0; j < old.length; j++) {
          const ov = old[j];
          if (ov !== 0) {
            const od = ov - 1;
            const k2 = keys[od];
            let h2 = Math.imul(k2 % 4294967296, 2654435761) ^ Math.imul((k2 / 4294967296) | 0, 2246822519);
            h2 ^= h2 >>> 15;
            let s2 = h2 & mask;
            while (slots[s2] !== 0) s2 = (s2 + 1) & mask;
            slots[s2] = ov;
          }
        }
      }
      break;
    }
    const d = v - 1;
    if (lens[d] === len && keys[d] === key) {
      if (len <= 10) { counts[d]++; break; }
      const os = starts[d];
      let same = true;
      for (let j = 0; j < len; j++) {
        if (buf[os + j] !== buf[start + j]) { same = false; break; }
      }
      if (same) { counts[d]++; break; }
    }
    s = (s + 1) & mask;
  }
}

function wordLess(a, b) {
  const la = lens[a], lb = lens[b];
  const sa = starts[a], sb = starts[b];
  const m = la < lb ? la : lb;
  for (let j = 0; j < m; j++) {
    const d = buf[sa + j] - buf[sb + j];
    if (d !== 0) return d < 0;
  }
  return la < lb;
}
const top = [];
for (let d = 0; d < distinct; d++) {
  const cd = counts[d];
  if (top.length === 10) {
    const last = top[9];
    if (cd < counts[last]) continue;
    if (cd === counts[last] && !wordLess(d, last)) continue;
  }
  let pos = top.length;
  while (pos > 0) {
    const e = top[pos - 1];
    if (counts[e] > cd) break;
    if (counts[e] === cd && wordLess(e, d)) break;
    pos--;
  }
  top.splice(pos, 0, d);
  if (top.length > 10) top.length = 10;
}

let out = '';
for (let k = 0; k < top.length; k++) {
  const d = top[k];
  out += buf.toString('latin1', starts[d], starts[d] + lens[d]) + ' ' + counts[d] + '\n';
}
writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', out);
