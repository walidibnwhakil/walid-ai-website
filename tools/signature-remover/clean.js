// Signature background removal, processed entirely on this device.
// 1. Estimate the paper's lighting and divide it out, so shadows and uneven light disappear.
// 2. Measure how much darker than paper each pixel is (darkest channel: black and blue ink).
// 3. Turn darkness into soft, anti-aliased transparency around an automatic threshold.
// 4. Remove ruled lines and tiny specks, then restore clean ink colour at the stroke edges.

function boxBlurH(src, dst, w, h, r) {
  const div = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += src[row + Math.min(w - 1, Math.max(0, k))];
    for (let x = 0; x < w; x++) {
      dst[row + x] = acc * div;
      acc += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
}
function boxBlurV(src, dst, w, h, r) {
  const div = 1 / (2 * r + 1);
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += src[Math.min(h - 1, Math.max(0, k)) * w + x];
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = acc * div;
      acc += src[Math.min(h - 1, y + r + 1) * w + x] - src[Math.max(0, y - r) * w + x];
    }
  }
}
// Three box passes approximate a Gaussian blur.
function gaussLike(buf, w, h, sigma) {
  const r = Math.max(1, Math.round(Math.sqrt(12 * sigma * sigma / 3 + 1) / 2));
  const tmp = new Float32Array(buf.length);
  for (let i = 0; i < 3; i++) { boxBlurH(buf, tmp, w, h, r); boxBlurV(tmp, buf, w, h, r); }
}
// Separable running maximum (square window), O(n) per pass using the van Herk / Gil-Werman scheme.
function maxFilter1D(src, dst, n, stride, offset, r) {
  const size = 2 * r + 1;
  const g = new Float32Array(n + size), hh = new Float32Array(n + size);
  const get = i => src[offset + Math.min(n - 1, Math.max(0, i - r)) * stride];
  const total = n + 2 * r;
  for (let start = 0; start < total; start += size) {
    const end = Math.min(total, start + size);
    let m = -Infinity;
    for (let i = start; i < end; i++) { m = Math.max(m, get(i)); g[i] = m; }
    m = -Infinity;
    for (let i = end - 1; i >= start; i--) { m = Math.max(m, get(i)); hh[i] = m; }
  }
  for (let i = 0; i < n; i++) dst[offset + i * stride] = Math.max(hh[i], g[i + 2 * r]);
}
function maxFilter(buf, w, h, r) {
  const tmp = new Float32Array(buf.length);
  for (let y = 0; y < h; y++) maxFilter1D(buf, tmp, w, 1, y * w, r);
  for (let x = 0; x < w; x++) maxFilter1D(tmp, buf, h, w, x, r);
}
function dilateMask(mask, w, h, r) {
  const f = new Float32Array(mask.length);
  for (let i = 0; i < mask.length; i++) f[i] = mask[i];
  maxFilter(f, w, h, r);
  const out = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) out[i] = f[i] > 0 ? 1 : 0;
  return out;
}

// Long, straight, thin lines (ruled or grid paper) are found by their shape, not by how light they are,
// so lines as dark as the ink are handled too. A line pixel is kept only where a stroke crosses it.
function transposeMask(mask, w, h) {
  const t = new Uint8Array(mask.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) t[x * h + y] = mask[y * w + x];
  return t;
}
function shearedRuns(mask, w, h, tan, minFraction, gap, exclude) {
  // Tilts the mask so a slightly rotated line becomes horizontal, then finds long continuous runs.
  const pad = Math.ceil(Math.abs(tan) * w / 2) + 3, sh = h + 2 * pad;
  const sheared = new Uint8Array(w * sh), strokes = new Uint8Array(w * sh), cx = w / 2;
  const shift = new Int32Array(w);
  for (let x = 0; x < w; x++) shift[x] = Math.round(tan * (x - cx)) + pad;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) {
    sheared[(y + shift[x]) * w + x] = 1;
    if (!(exclude && exclude[y * w + x])) strokes[(y + shift[x]) * w + x] = 1;
  }
  // Rounding makes a tilted line wobble by a row, so look at each row together with its neighbours.
  const thick = new Uint8Array(w * sh);
  for (let y = 1; y < sh - 1; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    thick[i] = sheared[i] | sheared[i - w] | sheared[i + w];
  }
  const runs = new Uint8Array(w * sh);
  let total = 0, count = 0, lastRow = -10;
  const minRun = Math.round(minFraction * w);
  for (let y = 0; y < sh; y++) {
    const row = y * w;
    let start = -1, last = -1;
    for (let x = 0; x <= w; x++) {
      const on = x < w && thick[row + x];
      if (on) { if (start < 0) start = x; last = x; }
      else if (start >= 0 && (x >= w || x - last > gap)) {
        if (last - start + 1 >= minRun) {
          for (let k = start; k <= last; k++) runs[row + k] = 1;
          total += last - start + 1;
          if (y - lastRow > 6) count++;
          lastRow = y;
        }
        start = -1;
      }
    }
  }
  return { sheared, strokes, runs, shift, pad, sh, total, count };
}
function lineGeometry(weak, w, h) {
  // Choose the small tilt that gives the longest straight runs, using a reduced copy.
  const ds = Math.max(1, Math.ceil(w / 500)), dw = Math.ceil(w / ds), dh = Math.ceil(h / ds);
  const small = new Uint8Array(dw * dh);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (weak[y * w + x]) small[((y / ds) | 0) * dw + ((x / ds) | 0)] = 1;
  let bestTan = 0, bestScore = 0;
  for (let step = -60; step <= 60; step++) {
    const tan = step * 0.001, r = shearedRuns(small, dw, dh, tan, 0.6, 1, null);
    const score = r.total * (1 + 0.0002 * (60 - Math.abs(step)));
    if (score > bestScore) { bestScore = score; bestTan = tan; }
  }
  if (!bestScore) return null;
  const moderate = shearedRuns(weak, w, h, bestTan, 0.6, 2, null);
  if (!moderate.count) return null;
  // Lines of moderate length count only when there are several (ruled or grid paper).
  const fraction = moderate.count >= 3 ? 0.6 : 0.85;
  return { tan: bestTan, fraction };
}
function lineBand(weak, w, h, geo, exclude) {
  // Mask (image coordinates) of weak pixels lying on long straight lines; strokes crossing a line are left out.
  const info = shearedRuns(weak, w, h, geo.tan, geo.fraction, 2, exclude);
  if (!info.count) return null;
  const { sheared, strokes, runs, shift, sh } = info;
  const maxThick = Math.max(10, Math.round(h * 0.02)) + 2;
  const remove = new Uint8Array(w * sh);
  const isStroke = (x, y) => (x < 0 || x >= w || y < 0 || y >= sh) ? 0 : (strokes[y * w + x] && !runs[y * w + x] ? 1 : 0);
  for (let x = 0; x < w; x++) {
    let y = 0;
    while (y < sh) {
      if (!runs[y * w + x]) { y++; continue; }
      let y1 = y; while (y1 + 1 < sh && runs[(y1 + 1) * w + x]) y1++;
      if (y1 - y + 1 <= maxThick) {
        let crossing = false;
        if (exclude !== undefined) {
          let above = 0, below = 0;
          for (let dx = -1; dx <= 1; dx++) for (let k = 1; k <= 6; k++) { above += isStroke(x + dx, y - k); below += isStroke(x + dx, y1 + k); }
          crossing = (Math.min(above, below) >= 3) || Math.max(above, below) >= 12;
        }
        if (!crossing) for (let k = y; k <= y1; k++) if (sheared[k * w + x]) remove[k * w + x] = 1;
      }
      y = y1 + 1;
    }
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (remove[(y + shift[x]) * w + x]) out[y * w + x] = 1;
  return out;
}
function ruledLineMasks(weak, w, h) {
  const weakT = transposeMask(weak, w, h);
  const geoH = lineGeometry(weak, w, h), geoV = lineGeometry(weakT, h, w);
  if (!geoH && !geoV) return null;
  // Both orientations first, so a grid's crossing lines are not mistaken for strokes of the signature.
  const candH = geoH ? lineBand(weak, w, h, geoH, undefined) : null;
  const candVT = geoV ? lineBand(weakT, h, w, geoV, undefined) : null;
  const candV = candVT ? transposeMask(candVT, h, w) : null;
  const finalH = geoH ? lineBand(weak, w, h, geoH, candV) : null;
  const finalVT = geoV ? lineBand(weakT, h, w, geoV, candH ? transposeMask(candH, w, h) : null) : null;
  const finalV = finalVT ? transposeMask(finalVT, h, w) : null;
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) if ((finalH && finalH[i]) || (finalV && finalV[i]) ) out[i] = 1;
  // Where the two sets of lines meet there is nothing to keep either.
  if (candH && candV) for (let i = 0; i < out.length; i++) if (candH[i] && candV[i]) out[i] = 1;
  return out;
}

function prepareImage(rgba, width, height) {
  const w = width, h = height, n = w * h;
  if (!n || rgba.length !== n * 4) throw Error('The image could not be processed.');
  // 1. Paper lighting from a small copy: per-channel maximum (closing) then smoothing.
  const s = Math.max(1, Math.ceil(Math.max(w, h) / 600));
  const sw = Math.ceil(w / s), sh = Math.ceil(h / s);
  const small = [new Float32Array(sw * sh), new Float32Array(sw * sh), new Float32Array(sw * sh)];
  const counts = new Float32Array(sw * sh);
  for (let y = 0; y < h; y++) {
    const sy = (y / s) | 0;
    for (let x = 0; x < w; x++) {
      const si = sy * sw + ((x / s) | 0), o = (y * w + x) * 4;
      small[0][si] += rgba[o]; small[1][si] += rgba[o + 1]; small[2][si] += rgba[o + 2]; counts[si]++;
    }
  }
  const k = Math.max(15, Math.round(0.06 * Math.max(sw, sh)) | 1);
  for (let c = 0; c < 3; c++) {
    const ch = small[c];
    for (let i = 0; i < ch.length; i++) ch[i] /= Math.max(1, counts[i]);
    maxFilter(ch, sw, sh, k >> 1);
    gaussLike(ch, sw, sh, k / 3);
  }
  // 2. Normalised colour (paper = 255) and darkness from the darkest channel.
  const norm = new Uint8ClampedArray(n * 3);
  let dark = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(sh - 1, Math.max(0, (y + 0.5) / s - 0.5)), y0 = fy | 0, y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(sw - 1, Math.max(0, (x + 0.5) / s - 0.5)), x0 = fx | 0, x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0;
      const i = y * w + x, o = i * 4;
      let minN = 1;
      for (let c = 0; c < 3; c++) {
        const ch = small[c];
        const bg = (ch[y0 * sw + x0] * (1 - tx) + ch[y0 * sw + x1] * tx) * (1 - ty) + (ch[y1 * sw + x0] * (1 - tx) + ch[y1 * sw + x1] * tx) * ty;
        const v = Math.min(1, rgba[o + c] / Math.max(1, bg));
        norm[i * 3 + c] = v * 255;
        if (v < minN) minN = v;
      }
      // Fully transparent source pixels count as paper.
      dark[i] = rgba[o + 3] < 8 ? 0 : 1 - minN;
    }
  }
  // Light smoothing removes single-pixel camera noise.
  {
    const tmp = new Float32Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      tmp[i] = 0.25 * dark[i - (x > 0 ? 1 : 0)] + 0.5 * dark[i] + 0.25 * dark[i + (x < w - 1 ? 1 : 0)];
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      dark[i] = 0.25 * tmp[i - (y > 0 ? w : 0)] + 0.5 * tmp[i] + 0.25 * tmp[i + (y < h - 1 ? w : 0)];
    }
  }
  // Automatic threshold (Otsu) on darkness.
  const hist = new Float64Array(256);
  for (let i = 0; i < n; i++) hist[Math.min(255, (dark[i] * 255) | 0)]++;
  let sumAll = 0; for (let t = 0; t < 256; t++) sumAll += t * hist[t];
  let wB = 0, sumB = 0, best = -1, otsu = 0;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue;
    const wF = n - wB; if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sumAll - sumB) / wF, between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; otsu = t; }
  }
  let cum = 0, p997 = 0;
  for (let t = 0; t < 256; t++) { cum += hist[t]; if (cum >= n * 0.997) { p997 = t / 255; break; } }
  return { w, h, n, norm, dark, otsu, p997 };
}

function finishImage(ctx, level) {
  const { w, h, n, norm, dark, otsu, p997 } = ctx;
  const hi = Math.min(0.9, Math.max(0.12, (otsu / 255) * (0.55 + 0.01 * level)));
  const lo = hi * 0.55;
  const alpha = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let a = (dark[i] - lo) / (hi - lo);
    a = a <= 0 ? 0 : a >= 1 ? 1 : a * a * (3 - 2 * a);
    alpha[i] = Math.round(a * 255);
  }
  // 4a. Ruled paper. First by shape: long, straight, thin lines of any darkness (strokes crossing them stay).
  const strongCut = 0.6 * Math.max(0.25, p997);
  const strong = new Uint8Array(n), weak = new Uint8Array(n);
  for (let i = 0; i < n; i++) { weak[i] = alpha[i] > 127 ? 1 : 0; strong[i] = dark[i] > strongCut ? 1 : 0; }
  {
    const ruled = ruledLineMasks(weak, w, h);
    if (ruled) for (let i = 0; i < n; i++) if (ruled[i]) { alpha[i] = 0; weak[i] = 0; }
  }
  // Then lighter lines: long thin runs that are weaker than real ink.
  const lines = new Uint8Array(n), spanning = new Uint8Array(n);
  const minH = Math.max(25, Math.round(w / 20)), minV = Math.max(25, Math.round(h / 20));
  for (let y = 0; y < h; y++) {
    let start = -1;
    for (let x = 0; x <= w; x++) {
      const on = x < w && weak[y * w + x];
      if (on && start < 0) start = x;
      if (!on && start >= 0) {
        if (x - start >= minH) for (let k2 = start; k2 < x; k2++) lines[y * w + k2] = 1;
        if (x - start >= 0.8 * w) for (let k2 = start; k2 < x; k2++) spanning[y * w + k2] = 1;
        start = -1;
      }
    }
  }
  for (let x = 0; x < w; x++) {
    let start = -1;
    for (let y = 0; y <= h; y++) {
      const on = y < h && weak[y * w + x];
      if (on && start < 0) start = y;
      if (!on && start >= 0) {
        if (y - start >= minV) for (let k2 = start; k2 < y; k2++) lines[k2 * w + x] = 1;
        if (y - start >= 0.8 * h) for (let k2 = start; k2 < y; k2++) spanning[k2 * w + x] = 1;
        start = -1;
      }
    }
  }
  const lineZone = dilateMask(lines, w, h, 2), protect = dilateMask(strong, w, h, 2);
  for (let i = 0; i < n; i++) if (lineZone[i] && !protect[i]) alpha[i] = 0;
  // Lines that run across the whole page (ruled lines, margins) are removed even next to ink,
  // keeping only the dark ink where a stroke crosses them.
  const spanZone = dilateMask(spanning, w, h, 2), inkCore = 0.8 * Math.max(0.25, p997);
  for (let i = 0; i < n; i++) if (spanZone[i] && dark[i] < inkCore) alpha[i] = 0;
  // 4b. Specks: drop tiny connected pieces and the soft pixels around them.
  const labels = new Int32Array(n);
  const areas = [0], minX = [0], maxX = [0], minY = [0], maxY = [0], inked = [0];
  const stack = new Int32Array(n);
  let next = 0;
  for (let i = 0; i < n; i++) {
    if (alpha[i] <= 127 || labels[i]) continue;
    next++; let top = 0, area = 0, x0 = w, x1 = 0, y0 = h, y1 = 0, ink = 0;
    stack[top++] = i; labels[i] = next;
    while (top) {
      const p = stack[--top]; area++;
      const px = p % w, py = (p - px) / w;
      if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
      if (strong[p]) ink++;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = py + dy; if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = px + dx; if (xx < 0 || xx >= w) continue;
          const q = yy * w + xx;
          if (alpha[q] > 127 && !labels[q]) { labels[q] = next; stack[top++] = q; }
        }
      }
    }
    areas.push(area); minX.push(x0); maxX.push(x1); minY.push(y0); maxY.push(y1); inked.push(ink);
  }
  let largest = 0; for (let l = 1; l <= next; l++) largest = Math.max(largest, areas[l]);
  const minArea = Math.max(12, Math.round(0.0004 * largest));
  // Leftover pieces of ruled lines: thin, straight, and with no dark ink in them.
  const lineLike = new Uint8Array(next + 1);
  for (let l = 1; l <= next; l++) {
    const bw0 = maxX[l] - minX[l] + 1, bh0 = maxY[l] - minY[l] + 1;
    if (!inked[l] && ((bh0 <= 5 && bw0 >= 4 * bh0) || (bw0 <= 5 && bh0 >= 4 * bw0))) lineLike[l] = 1;
    // Small faint smudges with no solid ink (shadow edges, paper texture) are not part of a signature.
    if (!inked[l] && areas[l] < 0.02 * largest) lineLike[l] = 1;
  }
  const keep = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (labels[i] && areas[labels[i]] >= minArea && !lineLike[labels[i]]) keep[i] = 1;
  const nearKeep = dilateMask(keep, w, h, 2);
  for (let i = 0; i < n; i++) if (!nearKeep[i]) alpha[i] = 0;
  // 5. Ink colour: solid stroke centres keep their (lighting-corrected) colour; edge pixels take the
  // average colour of nearby solid ink so no paper tint or light fringe remains.
  const B = 4, bw = Math.ceil(w / B), bh = Math.ceil(h / B);
  const acc = [new Float32Array(bw * bh), new Float32Array(bw * bh), new Float32Array(bw * bh)], wt = new Float32Array(bw * bh);
  let gr = 0, gg = 0, gb = 0, gn = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (alpha[i] < 217) continue;
    const bi = ((y / B) | 0) * bw + ((x / B) | 0);
    acc[0][bi] += norm[i * 3]; acc[1][bi] += norm[i * 3 + 1]; acc[2][bi] += norm[i * 3 + 2]; wt[bi]++;
    gr += norm[i * 3]; gg += norm[i * 3 + 1]; gb += norm[i * 3 + 2]; gn++;
  }
  for (const a of [...acc, wt]) gaussLike(a, bw, bh, 1.5);
  const fallback = gn ? [gr / gn, gg / gn, gb / gn] : [20, 20, 20];
  const out = new Uint8ClampedArray(n * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, o = i * 4, a = alpha[i];
    if (!a) continue;
    if (a >= 217) { out[o] = norm[i * 3]; out[o + 1] = norm[i * 3 + 1]; out[o + 2] = norm[i * 3 + 2]; }
    else {
      const bi = ((y / B) | 0) * bw + ((x / B) | 0), ww = wt[bi];
      if (ww > 1e-3) { out[o] = acc[0][bi] / ww; out[o + 1] = acc[1][bi] / ww; out[o + 2] = acc[2][bi] / ww; }
      else { out[o] = fallback[0]; out[o + 1] = fallback[1]; out[o + 2] = fallback[2]; }
    }
    out[o + 3] = a;
  }
  let visible = 0; for (let i = 0; i < n; i++) if (alpha[i] > 127) visible++;
  return { pixels: out, visible };
}

// Picks the best paper-removal level for each image: starts with the usual level, then moves it if
// almost nothing is left (ink eaten) or far too much is left (paper kept).
export function removeSignatureBackground(rgba, width, height, strength = 'auto') {
  const ctx = prepareImage(rgba, width, height);
  if (typeof strength === 'number' && Number.isFinite(strength)) return finishImage(ctx, strength);
  const n = ctx.n;
  let result = finishImage(ctx, 45);
  let share = result.visible / n;
  if (share > 0.12) {
    for (const level of [60, 75, 90]) {
      const next = finishImage(ctx, level), nextShare = next.visible / n;
      if (next.visible && nextShare < share) { result = next; share = nextShare; }
      if (share <= 0.12) break;
    }
  } else if (result.visible < n * 0.0004) {
    for (const level of [30, 18, 8]) {
      const next = finishImage(ctx, level);
      if (next.visible > result.visible) result = next;
      if (result.visible >= n * 0.0004) break;
    }
  }
  return result;
}
