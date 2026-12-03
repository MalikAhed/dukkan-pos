import {
  hiddenWeights, hiddenWeightsScale, hiddenBias, hiddenBiasScale,
  outputWeights, outputWeightsScale, outputBias, outputBiasScale,
} from "./barcode-digit-model.js";
import { expandUpcE, validRetailCheckDigit } from "./barcode-number.js";

const inputs = new Float32Array(193);
const hidden = new Float32Array(48);
const scores = new Float32Array(11);
const frameBuffers = [];

function buffers(width, height) {
  const cached = frameBuffers.find(frame => frame.width === width && frame.height === height);
  if (cached) return cached;
  const size = (width + 2) * (height + 2);
  const frame = {
    width, height,
    contrast: new Int16Array(size),
    integral: new Uint32Array(size),
    binary: new Uint8Array(size),
    remaining: new Uint8Array(size),
    queue: new Int32Array(size),
  };
  frameBuffers.unshift(frame);
  if (frameBuffers.length > 2) frameBuffers.pop();
  return frame;
}

function classify(binary, stride, box) {
  for (let y = 0; y < 16; y++) {
    const top = box.top + Math.min(box.height - 1, Math.round(y * box.height / 16));
    const bottom = Math.max(top + 1, box.top + Math.round((y + 1) * box.height / 16));
    for (let x = 0; x < 12; x++) {
      const left = box.left + Math.min(box.width - 1, Math.round(x * box.width / 12));
      const right = Math.max(left + 1, box.left + Math.round((x + 1) * box.width / 12));
      let ink = 0;
      for (let row = top; row < bottom; row++) {
        for (let col = left; col < right; col++) ink += binary[row * stride + col];
      }
      inputs[y * 12 + x] = ink / ((bottom - top) * (right - left));
    }
  }
  inputs[192] = Math.min(1, box.width / box.height);

  for (let unit = 0; unit < hidden.length; unit++) {
    let sum = 0;
    const start = unit * inputs.length;
    for (let i = 0; i < inputs.length; i++) sum += inputs[i] * hiddenWeights[start + i];
    hidden[unit] = Math.max(0, sum * hiddenWeightsScale + hiddenBias[unit] * hiddenBiasScale);
  }
  let best = 0;
  for (let digit = 0; digit < scores.length; digit++) {
    let sum = 0;
    const start = digit * hidden.length;
    for (let i = 0; i < hidden.length; i++) sum += hidden[i] * outputWeights[start + i];
    scores[digit] = sum * outputWeightsScale + outputBias[digit] * outputBiasScale;
    if (scores[digit] > scores[best]) best = digit;
  }
  let alternatives = 0;
  for (let i = 0; i < scores.length; i++) {
    if (i !== best) alternatives += Math.exp(scores[i] - scores[best]);
  }
  return { digit: best === 10 ? "" : String(best), confidence: 1 / (1 + alternatives) };
}

// Measure contrast against nearby pixels so shadows and glossy gradients do not
// wipe out the digits. Reuse the same measurements for dark and light printing.
function measureContrast(pixels, width, height) {
  const stride = width + 2;
  const { contrast, integral } = buffers(width, height);
  for (let y = 1, pixel = 0; y <= height; y++) {
    let rowSum = 0;
    for (let x = 1; x <= width; x++, pixel += 4) {
      const i = y * stride + x;
      contrast[i] = (77 * pixels[pixel] + 150 * pixels[pixel + 1] + 29 * pixels[pixel + 2]) >> 8;
      rowSum += contrast[i];
      integral[i] = integral[i - stride] + rowSum;
    }
  }
  const x1 = Math.floor(width * 0.22), x2 = width - x1;
  const y1 = Math.floor(height * 0.3), y2 = height - y1;
  const centralMean = (integral[y2 * stride + x2] - integral[y2 * stride + x1]
    - integral[y1 * stride + x2] + integral[y1 * stride + x1]) / ((x2 - x1) * (y2 - y1));
  let darkPeak = 0;
  let lightPeak = 0;
  for (let y = 1; y <= height; y++) {
    const upper = Math.max(0, y - 15);
    const lower = Math.min(height, y + 14);
    for (let x = 1; x <= width; x++) {
      const left = Math.max(0, x - 15);
      const right = Math.min(width, x + 14);
      const sum = integral[lower * stride + right] - integral[lower * stride + left]
        - integral[upper * stride + right] + integral[upper * stride + left];
      const average = sum / ((right - left) * (lower - upper));
      const index = y * stride + x;
      const difference = contrast[index] - average;
      contrast[index] = difference;
      darkPeak = Math.max(darkPeak, -difference);
      lightPeak = Math.max(lightPeak, difference);
    }
  }
  return { preferLight: centralMean < 115, darkPeak, lightPeak };
}

function mask(width, height, cutoff, light = false) {
  const { binary, contrast } = buffers(width, height);
  if (light) {
    for (let i = 0; i < binary.length; i++) binary[i] = Number(contrast[i] > cutoff);
  } else {
    for (let i = 0; i < binary.length; i++) binary[i] = Number(contrast[i] < -cutoff);
  }
  return binary;
}

function glyphBox(left, right, top, bottom) {
  return { left, right, top, bottom, width: right - left + 1, height: bottom - top + 1, middle: (top + bottom) / 2 };
}

function splitTouchingGlyphs(binary, stride, box) {
  const { left, right, top, bottom, height, width } = box;
  if (width > height * 8) return [];
  const ink = new Uint16Array(width);
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) ink[x - left] += binary[y * stride + x];
  }
  const sections = [];
  let start = 0;
  while (width - start > height * 1.12) {
    const from = start + Math.round(height * 0.28);
    const to = Math.min(width - Math.round(height * 0.28) - 1, start + Math.round(height * 0.98));
    let cut = -1;
    let cost = Infinity;
    for (let i = from; i <= to; i++) {
      if (ink[i] > height * 0.30 || ink[i] > Math.min(ink[i - 1], ink[i + 1])) continue;
      const distance = ink[i] + Math.abs(i - start - height * 0.63) * 0.12;
      if (distance < cost) {
        cost = distance;
        cut = i;
      }
    }
    if (cut < 0) return [];
    sections.push([start, cut]);
    start = cut + 1;
  }
  sections.push([start, width - 1]);
  const parts = sections.map(([first, last]) => {
    let x1 = right, x2 = left, y1 = bottom, y2 = top;
    for (let x = left + first; x <= left + last; x++) {
      if (!ink[x - left]) continue;
      for (let y = top; y <= bottom; y++) {
        if (!binary[y * stride + x]) continue;
        x1 = Math.min(x1, x); x2 = Math.max(x2, x);
        y1 = Math.min(y1, y); y2 = Math.max(y2, y);
      }
    }
    return glyphBox(x1, x2, y1, y2);
  });
  return parts.every(part => part.width >= 2 && part.height >= height * 0.62) ? parts : [];
}

function findGlyphs(binary, width, height, cut = 0, separate = false) {
  const stride = width + 2;
  const { remaining, queue } = buffers(width, height);
  remaining.set(binary);
  remaining.fill(0, 0, cut * stride);
  const neighbors = separate ? [-stride, -1, 1, stride]
    : [-stride - 1, -stride, -stride + 1, -1, 1, stride - 1, stride, stride + 1];
  const glyphs = [];
  for (let start = stride + 1; start < remaining.length - stride; start++) {
    if (!remaining[start]) continue;
    let left = width, right = 0, top = height, bottom = 0;
    let size = 1;
    queue[0] = start;
    remaining[start] = 0;
    for (let next = 0; next < size; next++) {
      const i = queue[next];
      const x = i % stride;
      const y = Math.floor(i / stride);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      for (const offset of neighbors) {
        const neighbor = i + offset;
        if (remaining[neighbor]) {
          remaining[neighbor] = 0;
          queue[size++] = neighbor;
        }
      }
    }

    const w = right - left + 1;
    const h = bottom - top + 1;
    if (size < 10 || h < 7 || h > height * 0.5 || w < 2 || w < 0.12 * h) continue;
    if (left <= 2 || right >= width - 1 || top <= 2 || bottom >= height - 1) continue;
    const box = glyphBox(left, right, top, bottom);
    if (w <= h * 1.12) glyphs.push(box);
    else if (separate) glyphs.push(...splitTouchingGlyphs(binary, stride, box));
  }
  if (glyphs.length > 200) {
    const distance = glyph => Math.abs((glyph.left + glyph.right) / 2 - width / 2) * 0.35
      + Math.abs(glyph.middle - height / 2) - Math.min(40, glyph.height);
    glyphs.sort((a, b) => distance(a) - distance(b));
    glyphs.length = 200;
  }
  return glyphs.sort((a, b) => a.left - b.left);
}

function groupLines(glyphs) {
  const lines = [];
  for (const glyph of glyphs) {
    let closest;
    let distance = Infinity;
    for (const line of lines) {
      const previous = line.at(-1);
      const size = Math.max(glyph.height, previous.height);
      const gap = glyph.left - previous.right;
      const vertical = Math.abs(glyph.middle - previous.middle);
      if (gap < -size * 0.19 || gap > size * 2.85 || vertical > size * 0.45 || Math.min(glyph.height, previous.height) < size * 0.54) continue;
      const separation = Math.abs(gap) + 2 * vertical;
      if (separation < distance) {
        distance = separation;
        closest = line;
      }
    }
    if (closest) closest.push(glyph);
    else lines.push([glyph]);
  }
  return lines;
}

function barcodeSide(binary, width, height, line, size) {
  const first = line[0];
  const last = line.at(-1);
  const margin = size * (line.length < 4 ? 2.2 : 1);
  const left = Math.max(2, Math.floor(first.left - margin));
  const right = Math.min(width - 1, Math.ceil(last.right + margin));
  const stride = width + 2;
  for (const direction of [-1, 1]) {
    for (const distance of [0.65, 1, 1.6, 2.3]) {
      const offset = Math.round(size * distance * direction);
      const stagger = Math.round(size * 0.30 * direction);
      let edges = 0, persistent = 0;
      for (let x = left; x <= right; x++) {
        const fraction = Math.max(0, Math.min(1, (x - first.left) / (last.right - first.left)));
        const y = Math.round(first.middle + fraction * (last.middle - first.middle)) + offset;
        if (y <= 1 || y >= height || y + stagger <= 1 || y + stagger >= height) continue;
        const i = y * stride + x;
        if (binary[i] === binary[i - 1]) continue;
        edges++;
        const other = i + stagger * stride;
        if (binary[other] !== binary[other - 1] || binary[other] !== binary[other + 1]
          || binary[other - 1] !== binary[other - 2]) persistent++;
      }
      if (edges >= Math.max(13, line.length * 1.5) && persistent >= edges * 0.58) return direction;
    }
  }
  return 0;
}

function readDigits(pixels, width, height, rescue = true) {
  const { preferLight, darkPeak, lightPeak } = measureContrast(pixels, width, height);
  if (Math.max(darkPeak, lightPeak) < 17) return null;
  const regular = readMask(mask(width, height, 11, preferLight), width, height, { deskew: rescue });
  if (!rescue || regular?.checked) return regular;

  // Keep the strongest strokes when the camera has blurred the gaps between digits.
  const cutoff = Math.max(19, Math.min(55, Math.round((preferLight ? lightPeak : darkPeak) * 0.36)));
  const separated = readMask(mask(width, height, cutoff, preferLight), width, height, { separate: true });
  if (separated?.checked) return separated;
  const reversed = readMask(mask(width, height, 12, !preferLight), width, height, { deskew: true });
  return [regular, separated, reversed].filter(Boolean).sort((a, b) => b.rank - a.rank)[0] ?? null;
}

function readMask(binary, width, height, options) {
  const upright = readOrientation(binary, width, height, options);
  if (upright?.side === -1 && upright.checked && upright.confidence >= 0.96) return upright;
  // Reversing the padded raster rotates it 180 degrees, including the empty border.
  binary.reverse();
  const rotated = readOrientation(binary, width, height, options);
  if (!upright || !rotated) return upright ?? rotated;
  if (upright.value !== rotated.value && Math.abs(upright.rank - rotated.rank) < 0.07) return null;
  return upright.rank >= rotated.rank ? upright : rotated;
}

function levelLine(binary, width, height, line, slope) {
  const stride = width + 2;
  const frame = buffers(width, height);
  const leveled = frame.leveled ??= new Uint8Array(binary.length);
  const first = line[0], last = line.at(-1);
  const centerX = (first.left + last.right) / 2;
  const centerY = (first.middle + last.middle) / 2;
  const size = (first.height + last.height) / 2;
  const angle = Math.atan(slope);
  const cosine = Math.cos(angle), sine = Math.sin(angle);
  const left = Math.max(1, Math.floor(first.left - size));
  const right = Math.min(width, Math.ceil(last.right + size));
  const top = Math.max(1, Math.floor(centerY - 3 * size));
  const bottom = Math.min(height, Math.ceil(centerY + 3 * size));
  leveled.fill(0);
  for (let y = top; y <= bottom; y++) {
    const dy = y - centerY;
    let sx = centerX + (left - centerX) * cosine - dy * sine;
    let sy = centerY + (left - centerX) * sine + dy * cosine;
    for (let x = left; x <= right; x++, sx += cosine, sy += sine) {
      const col = Math.round(sx), row = Math.round(sy);
      if (col > 0 && col <= width && row > 0 && row <= height) leveled[y * stride + x] = binary[row * stride + col];
    }
  }
  return rankLines(leveled, width, height, groupLines(findGlyphs(leveled, width, height)));
}

function readOrientation(binary, width, height, { separate = false, deskew = false }) {
  const lines = groupLines(findGlyphs(binary, width, height, 0, separate));
  let result = rankLines(binary, width, height, lines);
  if (deskew && !result?.checked) {
    const line = lines.reduce((longest, next) => next.length > longest.length ? next : longest, []);
    if (line.length >= 6) {
      const first = line[0], last = line.at(-1);
      const slope = (last.middle - first.middle) / (last.left - first.left);
      if (Math.abs(slope) > 0.09 && Math.abs(slope) < 0.67) {
        const straight = levelLine(binary, width, height, line, slope);
        if (straight?.checked || (straight && straight.rank > (result?.rank ?? 0))) result = straight;
      }
    }
  }
  if (result && result.value.length >= 8) return result;

  // A stroke from a damaged label can touch a digit. If an entire row has a shared
  // baseline but unusually tall glyphs, try separating the digits from the bars.
  const joined = lines.find(line => {
    if (line.length < 5) return false;
    const bottom = line[0].bottom;
    return line.every(glyph => Math.abs(glyph.bottom - bottom) <= line[0].height * 0.2)
      && line.filter(glyph => glyph.height > glyph.width * 2.25).length >= line.length * 0.7;
  });
  if (joined) {
    const baseline = joined.reduce((sum, glyph) => sum + glyph.bottom, 0) / joined.length;
    const widths = joined.map(glyph => glyph.width).sort((a, b) => a - b);
    const cut = Math.round(baseline - widths[Math.floor(widths.length / 2)] * 1.65);
    if (cut > 2) {
      const separated = rankLines(binary, width, height, groupLines(findGlyphs(binary, width, height, cut, separate)));
      if (separated && (!result || separated.value.length > result.value.length)) result = separated;
    }
  }
  return result;
}

function hasPunctuation(binary, stride, line, size) {
  for (let i = 1; i < line.length; i++) {
    const before = line[i - 1];
    const after = line[i];
    const baseline = Math.round((before.bottom + after.bottom) / 2);
    const top = Math.max(1, Math.round(baseline - size * 0.6));
    const bottom = Math.min(Math.floor(binary.length / stride) - 2, Math.round(baseline + size * 0.18));
    let ink = 0;
    let first = bottom, last = top;
    for (let y = top; y <= bottom; y++) {
      for (let x = before.right + 1; x < after.left; x++) {
        if (!binary[y * stride + x]) continue;
        ink++;
        first = Math.min(y, first);
        last = Math.max(y, last);
      }
    }
    if (ink >= Math.max(2, size * 0.15) && last - first < size * 0.41) return true;
  }
  return false;
}

function rankLines(binary, width, height, lines) {
  const stride = width + 2;
  const candidates = [];
  for (const line of lines) {
    if (line.length > 120) continue;
    const classified = line.map(box => ({ box, ...classify(binary, stride, box) }));
    const isDigit = ({ digit, confidence }) => digit && confidence >= 0.58;
    const firstDigit = classified.findIndex(isDigit);
    const lastDigit = classified.findLastIndex(isDigit);
    if (firstDigit < 0) continue;
    const digits = classified.slice(firstDigit, lastDigit + 1);
    if (!digits.every(isDigit)) continue;
    const value = digits.map(({ digit }) => digit).join("");
    const checked = validRetailCheckDigit(value) || validRetailCheckDigit(expandUpcE(value));
    if (digits.length !== line.length && !checked) continue;
    const glyphs = digits.map(({ box }) => box);
    const first = glyphs[0];
    const last = glyphs.at(-1);
    const centerX = (first.left + last.right) / 2;
    const centerY = (first.middle + last.middle) / 2;
    if (Math.abs(centerX - width / 2) > width * 0.26) continue;
    const confidence = digits.reduce((sum, digit) => sum + digit.confidence, 0) / digits.length;
    if (confidence < 0.88) continue;
    const size = glyphs.reduce((sum, glyph) => sum + glyph.height, 0) / glyphs.length;
    if (first.left < size * 0.3 || width - last.right < size * 0.3) continue;
    const side = barcodeSide(binary, width, height, glyphs, size);
    if ((!side || !checked) && hasPunctuation(binary, stride, glyphs, size)) continue;
    if (digits.length < 3 && !side) continue;
    const compact = glyphs.every((glyph, i) => i === 0 || glyph.left - glyphs[i - 1].right <= size * 0.82);
    candidates.push({
      value,
      confidence,
      marks: Boolean(side),
      side,
      checked,
      compact,
      centered: Math.abs(centerX - width / 2) <= width * 0.17 && Math.abs(centerY - height / 2) <= height * 0.18,
      outerDigits: digits.length === 8 && first.height < size * 0.9 && last.height < size * 0.9,
      rank: (side ? 0.28 : 0) + (side === -1 ? 0.18 : 0) + (checked ? 0.24 : 0)
        + confidence * 0.35 + Math.min(digits.length, 14) / 35
        - Math.abs(centerX - width / 2) / width - Math.abs(centerY - height / 2) / height,
    });
  }
  candidates.sort((a, b) => b.rank - a.rank);
  if (candidates.length > 1 && candidates[0].rank - candidates[1].rank < 0.07) return null;
  return candidates[0] ?? null;
}

self.onmessage = ({ data }) => {
  const { id, pixels, width, height, rescue } = data;
  try {
    self.postMessage({ id, result: readDigits(new Uint8ClampedArray(pixels), width, height, rescue) });
  } catch {
    self.postMessage({ id, failed: true });
  }
};
