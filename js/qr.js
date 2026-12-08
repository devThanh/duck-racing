/**
 * Minimal, self-contained ISO/IEC 18004 QR Code Generator
 * Supports Byte mode, Error Correction Level M, Versions 1..10 (up to 213 UTF-8 bytes).
 * Zero external dependencies so QR codes always render reliably on GitHub Pages and offline.
 */

// Version 1..10, ECC Level M parameters:
// [version, totalCodewords, ecCodewordsPerBlock, group1Blocks, group1DataCW, group2Blocks, group2DataCW, alignmentCoords]
const VERSION_SPECS_M = [
  null,
  [1,  26,  10, 1, 16, 0, 0,  []],
  [2,  44,  16, 1, 28, 0, 0,  [6, 18]],
  [3,  70,  26, 1, 44, 0, 0,  [6, 22]],
  [4,  100, 18, 2, 32, 0, 0,  [6, 26]],
  [5,  134, 24, 2, 43, 0, 0,  [6, 30]],
  [6,  172, 16, 4, 27, 0, 0,  [6, 34]],
  [7,  196, 18, 4, 31, 0, 0,  [6, 22, 38]],
  [8,  242, 22, 2, 38, 2, 39, [6, 24, 42]],
  [9,  292, 22, 3, 36, 2, 37, [6, 26, 46]],
  [10, 346, 26, 4, 43, 1, 44, [6, 28, 50]],
];

// GF(256) with primitive polynomial 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeRemainder(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    for (let j = 0; j < ecCount - 1; j++) {
      rem[j] = rem[j + 1];
    }
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

export function computeFormatBits(maskPattern) {
  // ECC Level M = 00
  const data = (0b00 << 3) | (maskPattern & 0x07);
  let rem = data << 10;
  const poly = 0x537;
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) {
      rem ^= poly << (i - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

export function computeVersionBits(version) {
  let rem = version << 12;
  const poly = 0x1f25;
  for (let i = 17; i >= 12; i--) {
    if ((rem >> i) & 1) {
      rem ^= poly << (i - 12);
    }
  }
  return (version << 12) | rem;
}

function utf8Bytes(text) {
  if (typeof TextEncoder !== 'undefined') {
    return Array.from(new TextEncoder().encode(text));
  }
  const out = [];
  for (let i = 0; i < text.length; i++) {
    out.push(text.charCodeAt(i) & 0xff);
  }
  return out;
}

function selectVersion(byteLen) {
  for (let v = 1; v <= 10; v++) {
    const spec = VERSION_SPECS_M[v];
    const dataCodewords = spec[3] * spec[4] + spec[5] * spec[6];
    const countBits = v <= 9 ? 8 : 16;
    const capacityBits = dataCodewords * 8;
    if (4 + countBits + byteLen * 8 <= capacityBits) {
      return v;
    }
  }
  throw new Error('QR payload too long (exceeds Version 10-M limit of 213 bytes).');
}

function buildCodewords(bytes, version) {
  const spec = VERSION_SPECS_M[version];
  const ecPerBlock = spec[2];
  const g1Blocks = spec[3];
  const g1Data = spec[4];
  const g2Blocks = spec[5];
  const g2Data = spec[6];
  const totalDataCW = g1Blocks * g1Data + g2Blocks * g2Data;

  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >> i) & 1);
    }
  };

  // Mode indicator: Byte = 0100
  pushBits(0b0100, 4);
  // Character count indicator
  pushBits(bytes.length, version <= 9 ? 8 : 16);
  // Data bytes
  for (const b of bytes) {
    pushBits(b, 8);
  }
  // Terminator (up to 4 zero bits)
  const maxBits = totalDataCW * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < termLen; i++) bits.push(0);
  // Pad to byte boundary
  while (bits.length % 8 !== 0) bits.push(0);

  // Convert to bytes
  const dataCW = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let b = 0; b < 8; b++) val = (val << 1) | bits[i + b];
    dataCW.push(val);
  }

  // Pad codewords 0xEC, 0x11 alternating
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (dataCW.length < totalDataCW) {
    dataCW.push(padBytes[padIdx]);
    padIdx ^= 1;
  }

  // Split into blocks and compute Reed-Solomon EC codewords
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (let i = 0; i < g1Blocks; i++) {
    const slice = dataCW.slice(offset, offset + g1Data);
    offset += g1Data;
    dataBlocks.push(slice);
    ecBlocks.push(rsComputeRemainder(slice, ecPerBlock));
  }
  for (let i = 0; i < g2Blocks; i++) {
    const slice = dataCW.slice(offset, offset + g2Data);
    offset += g2Data;
    dataBlocks.push(slice);
    ecBlocks.push(rsComputeRemainder(slice, ecPerBlock));
  }

  // Interleave data codewords, then EC codewords
  const result = [];
  const maxDataLen = Math.max(g1Data, g2Data);
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) result.push(blk[i]);
    }
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const ec of ecBlocks) {
      result.push(ec[i]);
    }
  }
  return result;
}

function createBaseMatrix(version) {
  const size = version * 4 + 17;
  const modules = Array.from({ length: size }, () => new Uint8Array(size));
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

  const setFunc = (r, c, dark) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      modules[r][c] = dark ? 1 : 0;
      isFunc[r][c] = 1;
    }
  };

  // Finder patterns + separators
  const drawFinder = (top, left) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const isCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(r, c, inOuter && (isBorder || isCore));
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const alignCoords = VERSION_SPECS_M[version][7];
  for (let i = 0; i < alignCoords.length; i++) {
    for (let j = 0; j < alignCoords.length; j++) {
      const cr = alignCoords[i];
      const cc = alignCoords[j];
      // Skip corners overlapping finders
      if ((i === 0 && j === 0) ||
          (i === 0 && j === alignCoords.length - 1) ||
          (i === alignCoords.length - 1 && j === 0)) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(cr + dr, cc + dc, dist !== 1);
        }
      }
    }
  }

  // Reserve format info cells (will be populated per mask)
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, size - 1 - i, false);
  }
  for (let i = 0; i < 7; i++) {
    setFunc(size - 1 - i, 8, false);
  }
  // Dark module
  setFunc(size - 8, 8, true);

  // Version info (versions 7..10)
  if (version >= 7) {
    const vBits = computeVersionBits(version);
    for (let i = 0; i < 18; i++) {
      const dark = Boolean((vBits >> i) & 1);
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFunc(a, b, dark);
      setFunc(b, a, dark);
    }
  }

  return { size, modules, isFunc };
}

function placeDataBits(size, modules, isFunc, codewords) {
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // Skip vertical timing column
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let colOffset = 0; colOffset < 2; colOffset++) {
        const c = right - colOffset;
        if (isFunc[r][c]) continue;
        let dark = 0;
        if (bitIdx < totalBits) {
          const byte = codewords[bitIdx >> 3];
          dark = (byte >> (7 - (bitIdx & 7))) & 1;
          bitIdx++;
        }
        modules[r][c] = dark;
      }
    }
    upward = !upward;
  }
}

function applyMaskAndFormat(size, baseModules, isFunc, mask) {
  const mat = baseModules.map((row) => new Uint8Array(row));
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isFunc[r][c]) continue;
      let invert = false;
      switch (mask) {
        case 0: invert = (r + c) % 2 === 0; break;
        case 1: invert = r % 2 === 0; break;
        case 2: invert = c % 3 === 0; break;
        case 3: invert = (r + c) % 3 === 0; break;
        case 4: invert = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0; break;
        case 5: invert = ((r * c) % 2 + (r * c) % 3) === 0; break;
        case 6: invert = (((r * c) % 2 + (r * c) % 3) % 2) === 0; break;
        case 7: invert = (((r + c) % 2 + (r * c) % 3) % 2) === 0; break;
      }
      if (invert) mat[r][c] ^= 1;
    }
  }

  // Write format bits (MSB at bit 14 -> LSB at bit 0)
  const fmt = computeFormatBits(mask);
  const bit = (i) => (fmt >> i) & 1;

  // Around top-left finder
  const topLeftCoords = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  for (let i = 0; i < 15; i++) {
    const [r, c] = topLeftCoords[i];
    mat[r][c] = bit(14 - i);
  }

  // Bottom-left and top-right strips
  for (let i = 0; i < 7; i++) {
    mat[size - 1 - i][8] = bit(14 - i);
  }
  for (let i = 0; i < 8; i++) {
    mat[8][size - 8 + i] = bit(7 - i);
  }

  return mat;
}

function evaluatePenalty(mat, size) {
  let penalty = 0;

  // Rule 1: runs of 5+ same color in rows and columns
  for (let r = 0; r < size; r++) {
    let runColor = mat[r][0];
    let runLen = 1;
    for (let c = 1; c < size; c++) {
      if (mat[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = mat[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }

  for (let c = 0; c < size; c++) {
    let runColor = mat[0][c];
    let runLen = 1;
    for (let r = 1; r < size; r++) {
      if (mat[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = mat[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }

  // Rule 2: 2x2 blocks of same color
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = mat[r][c];
      if (v === mat[r][c + 1] && v === mat[r + 1][c] && v === mat[r + 1][c + 1]) {
        penalty += 3;
      }
    }
  }

  // Rule 3: finder-like patterns
  const matchFinder = (arr, start) => {
    const p1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
    const p2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
    let m1 = true;
    let m2 = true;
    for (let i = 0; i < 11; i++) {
      if (arr[start + i] !== p1[i]) m1 = false;
      if (arr[start + i] !== p2[i]) m2 = false;
    }
    return m1 || m2;
  };

  for (let r = 0; r < size; r++) {
    for (let c = 0; c <= size - 11; c++) {
      if (matchFinder(mat[r], c)) penalty += 40;
    }
  }
  const colBuf = new Uint8Array(size);
  for (let c = 0; c < size; c++) {
    for (let r = 0; r < size; r++) colBuf[r] = mat[r][c];
    for (let r = 0; r <= size - 11; r++) {
      if (matchFinder(colBuf, r)) penalty += 40;
    }
  }

  // Rule 4: dark module balance
  let darkCount = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) darkCount += mat[r][c];
  }
  const percent = (darkCount * 100) / (size * size);
  const k = Math.floor(Math.abs(percent - 50) / 5);
  penalty += k * 10;

  return penalty;
}

/**
 * Generates a QR code matrix for the given string.
 * @param {string} text
 * @returns {{ version: number, size: number, mask: number, modules: Uint8Array[] }}
 */
export function generateQRCode(text) {
  const bytes = utf8Bytes(String(text));
  const version = selectVersion(bytes.length);
  const codewords = buildCodewords(bytes, version);
  const { size, modules, isFunc } = createBaseMatrix(version);
  placeDataBits(size, modules, isFunc, codewords);

  let bestMask = 0;
  let bestScore = Infinity;
  let bestMatrix = null;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = applyMaskAndFormat(size, modules, isFunc, mask);
    const score = evaluatePenalty(candidate, size);
    if (score < bestScore) {
      bestScore = score;
      bestMask = mask;
      bestMatrix = candidate;
    }
  }

  return {
    version,
    size,
    mask: bestMask,
    modules: bestMatrix,
  };
}

/**
 * Renders a QR code crisply onto an HTML5 Canvas element.
 */
export function renderQRCodeToCanvas(canvas, text, options = {}) {
  const {
    pixelSize = 240,
    quietZone = 4,
    darkColor = '#102A43',
    lightColor = '#FFFFFF',
  } = options;

  const qr = generateQRCode(text);
  const totalModules = qr.size + quietZone * 2;
  const scale = Math.max(2, Math.floor(pixelSize / totalModules));
  const actualSize = totalModules * scale;

  canvas.width = actualSize;
  canvas.height = actualSize;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = lightColor;
  ctx.fillRect(0, 0, actualSize, actualSize);

  ctx.fillStyle = darkColor;
  for (let r = 0; r < qr.size; r++) {
    for (let c = 0; c < qr.size; c++) {
      if (qr.modules[r][c]) {
        ctx.fillRect((c + quietZone) * scale, (r + quietZone) * scale, scale, scale);
      }
    }
  }
  return qr;
}
