// Client-side Snowboard Kids N64 asset decoder (Huffman/LZ, F3DEX, CI4/CI8/RGBA16, skeletal animations)
// Decodes original N64 3D geometry & textures in-browser from the authenticated user's cached ROM.

function u16be(buf, off) {
  return ((buf[off] << 8) | buf[off + 1]) >>> 0;
}

function s16be(buf, off) {
  const v = (buf[off] << 8) | buf[off + 1];
  return v >= 0x8000 ? v - 0x10000 : v;
}

function u32be(buf, off) {
  return (((buf[off] << 24) | (buf[off + 1] << 16) | (buf[off + 2] << 8) | buf[off + 3]) >>> 0);
}

/**
 * Ensures ROM bytes are canonical big-endian .z64 (0x80371240), swapping .v64/.n64 pairs if needed.
 * @param {ArrayBuffer|Uint8Array} rawInput
 * @returns {Uint8Array}
 */
export function ensureZ64Bytes(rawInput) {
  const src = rawInput instanceof Uint8Array ? rawInput : new Uint8Array(rawInput);
  if (src.byteLength < 64) {
    throw new Error('ROM demasiado pequeña o incompleta');
  }
  const m0 = src[0], m1 = src[1], m2 = src[2], m3 = src[3];
  if (m0 === 0x80 && m1 === 0x37 && m2 === 0x12 && m3 === 0x40) {
    return src;
  }
  const out = new Uint8Array(src.byteLength);
  if (m0 === 0x37 && m1 === 0x80 && m2 === 0x40 && m3 === 0x12) {
    // .v64 / byte-swapped
    for (let i = 0; i + 1 < src.byteLength; i += 2) {
      out[i] = src[i + 1];
      out[i + 1] = src[i];
    }
    return out;
  }
  if (m0 === 0x40 && m1 === 0x12 && m2 === 0x37 && m3 === 0x80) {
    // .n64 little-endian words
    for (let i = 0; i + 3 < src.byteLength; i += 4) {
      out[i] = src[i + 3];
      out[i + 1] = src[i + 2];
      out[i + 2] = src[i + 1];
      out[i + 3] = src[i];
    }
    return out;
  }
  throw new Error('Formato de ROM N64 no reconocido');
}

/**
 * Decompresses Snowboard Kids Huffman (flags=0) or Huffman+LZ (flags=1) asset chunk.
 * Mirrors tools/huffman_asset.py identically.
 * @param {Uint8Array} data
 * @returns {Uint8Array}
 */
export function decompressHuffmanAsset(data) {
  if (data.byteLength < 6) {
    throw new Error('Asset Huffman comprimido demasiado pequeño');
  }
  const outputSize = u32be(data, 0);
  const flags = data[4];
  if (flags !== 0 && flags !== 1) {
    throw new Error(`Flags Huffman no soportados: 0x${flags.toString(16)}`);
  }

  // Build Huffman tree
  const leftArr = [];
  const rightArr = [];
  const weightArr = [];
  const valueArr = [];
  const queue = [];

  function insertQueue(nodeIdx) {
    const w = weightArr[nodeIdx];
    let idx = 0;
    while (idx < queue.length && weightArr[queue[idx]] >= w) {
      idx++;
    }
    queue.splice(idx, 0, nodeIdx);
  }

  let offset = 5;
  while (true) {
    if (offset >= data.length) {
      throw new Error('Tabla Huffman sin terminador');
    }
    const rangeStart = data[offset++];
    if (offset !== 6 && rangeStart === 0) {
      break;
    }
    if (offset >= data.length) {
      throw new Error('Rango Huffman truncado');
    }
    const rangeEnd = data[offset++];
    for (let v = rangeStart; v <= rangeEnd; v++) {
      const nodeIdx = weightArr.length;
      weightArr.push(data[offset++]);
      leftArr.push(-1);
      rightArr.push(-1);
      valueArr.push(v);
      insertQueue(nodeIdx);
    }
  }

  if (queue.length === 0) {
    throw new Error('Tabla de símbolos Huffman vacía');
  }

  while (queue.length >= 2) {
    const right = queue.pop();
    const left = queue.pop();
    const nodeIdx = weightArr.length;
    weightArr.push(weightArr[left] + weightArr[right]);
    leftArr.push(left);
    rightArr.push(right);
    valueArr.push(-1);
    insertQueue(nodeIdx);
  }

  const root = queue[0];
  const bitstreamStart = offset;
  let bitPos = 0;

  function decodeSymbol() {
    let cur = root;
    while (valueArr[cur] < 0) {
      const byteOff = bitstreamStart + (bitPos >>> 3);
      const bit = (data[byteOff] >>> (7 - (bitPos & 7))) & 1;
      bitPos++;
      cur = bit ? rightArr[cur] : leftArr[cur];
    }
    return valueArr[cur];
  }

  const out = new Uint8Array(outputSize);
  let outPos = 0;
  while (outPos < outputSize) {
    const first = decodeSymbol();
    if (flags === 0) {
      out[outPos++] = first;
      continue;
    }
    const second = decodeSymbol();
    if (first === 0) {
      out[outPos++] = second;
      continue;
    }
    const count = first >>> 4;
    const srcOffset = ((first << 8) | second) & 0xfff;
    for (let i = 0; i < count; i++) {
      out[outPos] = out[outPos - srcOffset];
      outPos++;
      if (outPos > outputSize) break;
    }
  }
  return out;
}

export function rgba5551ToRgba32(word, out, dstIdx) {
  out[dstIdx] = Math.round((((word >>> 11) & 31) * 255) / 31);
  out[dstIdx + 1] = Math.round((((word >>> 6) & 31) * 255) / 31);
  out[dstIdx + 2] = Math.round((((word >>> 1) & 31) * 255) / 31);
  out[dstIdx + 3] = word & 1 ? 255 : 0;
}

function isEntryInRanges(idx, ranges) {
  if (!ranges) return false;
  for (let i = 0; i < ranges.length; i++) {
    if (idx >= ranges[i][0] && idx < ranges[i][1]) return true;
  }
  return false;
}

/**
 * Parses an N64 sprite_table bank (headers + palettes + CI4/CI8 pixel data).
 */
export function parseSpriteTable(data, ci8Ranges = []) {
  const entryCount = u32be(data, 4);
  const entryEnd = 8 + entryCount * 8;
  const entries = [];
  let minImgOff = data.length;
  for (let i = 0; i < entryCount; i++) {
    const off = 8 + i * 8;
    const imgOff = u32be(data, off);
    const palIdx = u16be(data, off + 4);
    const width = data[off + 6];
    const height = data[off + 7];
    const format = isEntryInRanges(i, ci8Ranges) ? 'ci8' : 'ci4';
    entries.push({ imgOff, palIdx, width, height, format });
    if (imgOff < minImgOff) minImgOff = imgOff;
  }
  const paletteEnd = minImgOff < data.length ? minImgOff : entryEnd;
  const palettes = [];
  for (let off = entryEnd; off + 31 < paletteEnd; off += 32) {
    const vals = new Uint16Array(16);
    for (let j = 0; j < 16; j++) {
      vals[j] = u16be(data, off + j * 2);
    }
    palettes.push(vals);
  }
  return { data, entries, palettes };
}

/**
 * Decodes one sprite entry to { width, height, rgba: Uint8ClampedArray }.
 */
export function decodeSpriteRgba(table, entryIndex) {
  const e = table.entries[entryIndex];
  if (!e) return null;
  const { width, height, imgOff, palIdx, format } = e;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const src = table.data;

  if (format === 'ci8') {
    const pal = new Uint16Array(256);
    for (let s = 0; s < 16; s++) {
      const slot = table.palettes[palIdx + s];
      if (slot) pal.set(slot, s * 16);
    }
    for (let i = 0; i < width * height; i++) {
      rgba5551ToRgba32(pal[src[imgOff + i]] || 0, rgba, i * 4);
    }
  } else {
    const pal = table.palettes[palIdx] || new Uint16Array(16);
    const total = width * height;
    for (let i = 0; i < total; i += 2) {
      const b = src[imgOff + (i >>> 1)];
      rgba5551ToRgba32(pal[b >>> 4] || 0, rgba, i * 4);
      if (i + 1 < total) {
        rgba5551ToRgba32(pal[b & 15] || 0, rgba, (i + 1) * 4);
      }
    }
  }
  return { width, height, rgba };
}

/**
 * Decodes RACE_ANIMATIONS decompressed bank.
 */
export function decodeRaceAnimations(data, partCount = 12) {
  let first = u16be(data, 0) * 2;
  const offsets = [];
  let pos = 0;
  while (pos < first) {
    const target = u16be(data, pos) * 2;
    if (target < first) first = target;
    offsets.push(target);
    pos += 2;
  }
  const uniqueStarts = Array.from(new Set(offsets)).sort((a, b) => a - b);
  const clipByStart = new Map();
  const stride = 12 + partCount * 4;
  for (let ci = 0; ci < uniqueStarts.length; ci++) {
    const start = uniqueStarts[ci];
    const end = ci + 1 < uniqueStarts.length ? uniqueStarts[ci + 1] : data.length;
    const count = s16be(data, start);
    const frames = [];
    for (let fpos = start + 2; fpos + stride <= end && frames.length < count; fpos += stride) {
      const offset0 = [s16be(data, fpos), s16be(data, fpos + 2), s16be(data, fpos + 4)];
      const offset1 = [s16be(data, fpos + 6), s16be(data, fpos + 8), s16be(data, fpos + 10)];
      const rotations = [];
      for (let j = 0; j < partCount; j++) {
        const a = u16be(data, fpos + 12 + j * 4);
        const b = u16be(data, fpos + 14 + j * 4);
        rotations.push([
          ((a >>> 8) * 16 + (b & 1) * 8) & 0xfff,
          ((a & 255) * 16 + ((b >>> 1) & 1) * 8) & 0xfff,
          ((b >>> 8) * 16 + ((b >>> 2) & 1) * 8) & 0xfff,
        ]);
      }
      frames.push({ offsets: [offset0, offset1], rotations });
    }
    clipByStart.set(start, frames);
  }
  return offsets.map((start) => clipByStart.get(start) || []);
}

/**
 * Decodes F3DEX display lists (and nested G_DL calls) into textured & vertex-colored triangle batches.
 * @param {{ segments: Record<number, Uint8Array>, rootOffsets: number[], fallbackBinding?: object }} opts
 */
export function decodeF3dexDisplayList({ segments, rootOffsets, fallbackBinding = null }) {
  const vCache = Array.from({ length: 32 }, () => ({
    x: 0, y: 0, z: 0, s: 0, t: 0, r: 255, g: 255, b: 255, a: 255,
  }));
  const tiles = Array.from({ length: 8 }, () => ({
    tmem: 0, fmt: 0, siz: 0, line: 0, palette: 0,
    cmt: 0, cms: 0, maskt: 0, masks: 0, shiftt: 0, shifts: 0, uls: 0, ult: 0, lrs: 0, lrt: 0,
  }));
  const loads = new Map(); // tmem -> { addr, byteCount, texelCount }
  const tlut = new Uint16Array(256);

  let tImg = null;
  let texEnabled = false;
  let renderTileIdx = 0;
  let scaleS = 1.0;
  let scaleT = 1.0;
  let combineA = 0xfc127fff;
  let combineB = 0xfffff238;
  let renderModeHi = 0;
  let renderModeLo = 0;
  let primColor = [255, 255, 255, 255];

  const batches = new Map();
  const decodedTextures = new Map();
  const activeDls = new Set();
  let totalTriangles = 0;
  let steps = 0;

  function readSegSlice(addr, len) {
    const seg = (addr >>> 24) & 0xff;
    const off = addr & 0x00ffffff;
    const bank = segments[seg];
    if (!bank || off + len > bank.length) return null;
    return { bank, off };
  }

  function hashPal(arr) {
    let h = 2166136261;
    for (let i = 0; i < arr.length; i++) {
      h ^= arr[i];
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function decodeTextureForDraw() {
    if (!texEnabled && !fallbackBinding) return null;
    // Check if G_SETCOMBINE ignores TEX0 completely (e.g. G_CC_SHADE = 0xFCFFFFFF 0xFFFE793C)
    const isShadeOnly = !texEnabled || (combineA === 0xfcffffff && (combineB === 0xfffe793c || combineB === 0xfffdf6fb));
    if (isShadeOnly && !fallbackBinding) return null;

    const tile = tiles[renderTileIdx] || tiles[0];
    const loadInfo = loads.get(tile.tmem);

    if (fallbackBinding && (!loadInfo || loadInfo.addr === fallbackBinding.addr)) {
      const key = `${fallbackBinding.key}:${fallbackBinding.cms}:${fallbackBinding.cmt}`;
      if (!decodedTextures.has(key)) {
        decodedTextures.set(key, {
          key,
          width: fallbackBinding.width,
          height: fallbackBinding.height,
          rgba: fallbackBinding.rgba,
          cms: fallbackBinding.cms,
          cmt: fallbackBinding.cmt,
          hasTransparent: fallbackBinding.hasTransparent,
        });
      }
      return {
        tex: decodedTextures.get(key),
        tile: {
          shifts: fallbackBinding.shifts ?? 0,
          shiftt: fallbackBinding.shiftt ?? 0,
          uls: fallbackBinding.uls ?? 0,
          ult: fallbackBinding.ult ?? 0,
        },
        w: fallbackBinding.width,
        h: fallbackBinding.height,
      };
    }

    if (!texEnabled || !loadInfo) return null;

    const fmt = tile.fmt;
    const siz = tile.siz;
    const rowBytes = tile.line * 8;
    let width = 0;
    let height = 0;
    if (rowBytes > 0 && loadInfo.byteCount > 0) {
      width = siz === 0 ? rowBytes * 2 : siz === 1 ? rowBytes : siz === 2 ? rowBytes >>> 1 : rowBytes >>> 2;
      height = Math.max(1, Math.floor(loadInfo.byteCount / rowBytes));
    } else if (tile.lrs >= tile.uls && tile.lrt >= tile.ult) {
      width = ((tile.lrs - tile.uls) >>> 2) + 1;
      height = ((tile.lrt - tile.ult) >>> 2) + 1;
    }
    if (width <= 0 || height <= 0) return null;

    const slice = readSegSlice(loadInfo.addr, loadInfo.byteCount);
    if (!slice) return null;
    const { bank, off } = slice;

    if (fmt === 2) {
      // CI4 / CI8
      const isCi4 = siz === 0;
      const colors = isCi4 ? 16 : 256;
      const first = isCi4 ? tile.palette * 16 : 0;
      const pal = tlut.subarray(first, first + colors);
      const palHash = hashPal(pal);
      const key = `${loadInfo.addr.toString(16)}:${width}x${height}:ci${isCi4 ? 4 : 8}:${palHash}:${tile.cms}:${tile.cmt}`;
      if (!decodedTextures.has(key)) {
        const rgba = new Uint8ClampedArray(width * height * 4);
        let hasTransparent = false;
        if (isCi4) {
          const total = width * height;
          for (let i = 0; i < total; i += 2) {
            const b = bank[off + (i >>> 1)];
            rgba5551ToRgba32(pal[b >>> 4] || 0, rgba, i * 4);
            if (rgba[i * 4 + 3] === 0) hasTransparent = true;
            if (i + 1 < total) {
              rgba5551ToRgba32(pal[b & 15] || 0, rgba, (i + 1) * 4);
              if (rgba[(i + 1) * 4 + 3] === 0) hasTransparent = true;
            }
          }
        } else {
          const total = width * height;
          for (let i = 0; i < total; i++) {
            rgba5551ToRgba32(pal[bank[off + i]] || 0, rgba, i * 4);
            if (rgba[i * 4 + 3] === 0) hasTransparent = true;
          }
        }
        decodedTextures.set(key, { key, width, height, rgba, cms: tile.cms, cmt: tile.cmt, hasTransparent });
      }
      return { tex: decodedTextures.get(key), tile, w: width, h: height };
    }

    if (fmt === 0 && siz === 2) {
      // RGBA16
      const key = `${loadInfo.addr.toString(16)}:${width}x${height}:rgba16:${tile.cms}:${tile.cmt}`;
      if (!decodedTextures.has(key)) {
        const rgba = new Uint8ClampedArray(width * height * 4);
        let hasTransparent = false;
        const total = width * height;
        for (let i = 0; i < total; i++) {
          rgba5551ToRgba32(u16be(bank, off + i * 2), rgba, i * 4);
          if (rgba[i * 4 + 3] === 0) hasTransparent = true;
        }
        decodedTextures.set(key, { key, width, height, rgba, cms: tile.cms, cmt: tile.cmt, hasTransparent });
      }
      return { tex: decodedTextures.get(key), tile, w: width, h: height };
    }

    if (fmt === 3 && siz === 1) {
      // IA8 (4-bit intensity, 4-bit alpha)
      const key = `${loadInfo.addr.toString(16)}:${width}x${height}:ia8:${tile.cms}:${tile.cmt}`;
      if (!decodedTextures.has(key)) {
        const rgba = new Uint8ClampedArray(width * height * 4);
        let hasTransparent = false;
        const total = width * height;
        for (let i = 0; i < total; i++) {
          const b = bank[off + i];
          const I = (b >>> 4) * 17;
          const A = (b & 15) * 17;
          rgba[i * 4] = I; rgba[i * 4 + 1] = I; rgba[i * 4 + 2] = I; rgba[i * 4 + 3] = A;
          if (A < 250) hasTransparent = true;
        }
        decodedTextures.set(key, { key, width, height, rgba, cms: tile.cms, cmt: tile.cmt, hasTransparent });
      }
      return { tex: decodedTextures.get(key), tile, w: width, h: height };
    }

    if (fmt === 3 && siz === 0) {
      // IA4 (3-bit intensity + 1-bit alpha)
      const key = `${loadInfo.addr.toString(16)}:${width}x${height}:ia4:${tile.cms}:${tile.cmt}`;
      if (!decodedTextures.has(key)) {
        const rgba = new Uint8ClampedArray(width * height * 4);
        let hasTransparent = false;
        const total = width * height;
        for (let i = 0; i < total; i += 2) {
          const b = bank[off + (i >>> 1)];
          for (let n = 0; n < 2 && i + n < total; n++) {
            const nib = n === 0 ? (b >>> 4) : (b & 15);
            const I = Math.round(((nib >>> 1) * 255) / 7);
            const A = (nib & 1) ? 255 : 0;
            const k = (i + n) * 4;
            rgba[k] = I; rgba[k + 1] = I; rgba[k + 2] = I; rgba[k + 3] = A;
            if (A === 0) hasTransparent = true;
          }
        }
        decodedTextures.set(key, { key, width, height, rgba, cms: tile.cms, cmt: tile.cmt, hasTransparent });
      }
      return { tex: decodedTextures.get(key), tile, w: width, h: height };
    }

    return null;
  }

  function emitTri(i0, i1, i2) {
    const texInfo = decodeTextureForDraw();
    // Detect translucent alpha-blended combine mode (G_CC_MODULATEIA / XLU_SURF)
    const isModulateIA = combineA === 0xfc121824 && combineB === 0xff33ffff;
    const isXluRenderMode = ((renderModeLo & 0x0040) === 0 && (renderModeLo & 0x0030) !== 0 && !isModulateIA && false);
    const translucent = isModulateIA || isXluRenderMode || (primColor[3] < 250 && combineA === 0xfc119623);

    const matKey = texInfo
      ? `${texInfo.tex.key}|a:${translucent ? 1 : 0}|cut:${texInfo.tex.hasTransparent ? 1 : 0}`
      : `UNLIT_VTX|a:${translucent ? 1 : 0}`;

    let batch = batches.get(matKey);
    if (!batch) {
      batch = {
        tex: texInfo ? texInfo.tex : null,
        cutout: !!(texInfo && texInfo.tex.hasTransparent && !translucent),
        translucent,
        positions: [],
        uvs: [],
        colors: [],
      };
      batches.set(matKey, batch);
    }

    const indices = [i0, i1, i2];
    for (let k = 0; k < 3; k++) {
      const v = vCache[indices[k]];
      batch.positions.push(v.x, v.y, v.z);
      if (texInfo) {
        const { tile, w, h } = texInfo;
        const ss = tile.shifts <= 10 ? 1 / (1 << tile.shifts) : 1 << (16 - tile.shifts);
        const st = tile.shiftt <= 10 ? 1 / (1 << tile.shiftt) : 1 << (16 - tile.shiftt);
        const os = tile.uls / 4;
        const ot = tile.ult / 4;
        let u = ((v.s / 32) * scaleS * ss - os) / w;
        let tv = ((v.t / 32) * scaleT * st - ot) / h;
        // Shift -0.5 texel origin to 0 when clamped so edges don't wrap or bleed
        if ((texInfo.tex.cms & 2) && u < 0 && u > -0.05) u = 0;
        if ((texInfo.tex.cmt & 2) && tv < 0 && tv > -0.05) tv = 0;
        batch.uvs.push(u, tv);
      } else {
        batch.uvs.push(0, 0);
      }
      batch.colors.push(v.r / 255, v.g / 255, v.b / 255, v.a / 255);
    }
    totalTriangles++;
  }

  function runDl(addr) {
    if (activeDls.has(addr)) return;
    activeDls.add(addr);
    let pc = addr;
    while (steps < 600000) {
      steps++;
      const cmd = readSegSlice(pc, 8);
      if (!cmd) break;
      const a = u32be(cmd.bank, cmd.off);
      const b = u32be(cmd.bank, cmd.off + 4);
      const op = a >>> 24;

      if (op === 0xb8) {
        break;
      } else if (op === 0x06) {
        runDl(b);
        if ((a >>> 16) & 0xff) break;
      } else if (op === 0x04) {
        const count = (a >>> 10) & 0x3f;
        const first = ((a >>> 16) & 0xff) >>> 1;
        const vSlice = readSegSlice(b, count * 16);
        if (vSlice) {
          for (let i = 0; i < count; i++) {
            const p = vSlice.off + i * 16;
            const vc = vCache[(first + i) & 31];
            vc.x = s16be(vSlice.bank, p);
            vc.y = s16be(vSlice.bank, p + 2);
            vc.z = s16be(vSlice.bank, p + 4);
            vc.s = s16be(vSlice.bank, p + 8);
            vc.t = s16be(vSlice.bank, p + 10);
            vc.r = vSlice.bank[p + 12];
            vc.g = vSlice.bank[p + 13];
            vc.b = vSlice.bank[p + 14];
            vc.a = vSlice.bank[p + 15];
          }
        }
      } else if (op === 0xb2) {
        const idx = (a & 0xffff) >>> 1;
        const field = (a >>> 16) & 0xff;
        const vc = vCache[idx & 31];
        if (field === 0x14) {
          vc.s = (b >= 0x80000000 ? (b >> 16) : (b >>> 16));
          const tl = b & 0xffff;
          vc.t = tl >= 0x8000 ? tl - 0x10000 : tl;
        } else if (field === 0x10) {
          vc.r = (b >>> 24) & 0xff;
          vc.g = (b >>> 16) & 0xff;
          vc.b = (b >>> 8) & 0xff;
          vc.a = b & 0xff;
        }
      } else if (op === 0xbf) {
        emitTri(((b >>> 16) & 0xff) >>> 1, ((b >>> 8) & 0xff) >>> 1, (b & 0xff) >>> 1);
      } else if (op === 0xb1) {
        emitTri(((a >>> 16) & 0xff) >>> 1, ((a >>> 8) & 0xff) >>> 1, (a & 0xff) >>> 1);
        emitTri(((b >>> 16) & 0xff) >>> 1, ((b >>> 8) & 0xff) >>> 1, (b & 0xff) >>> 1);
      } else if (op === 0xb5) {
        const v0 = ((b >>> 24) & 0xff) >>> 1;
        const v1 = ((b >>> 16) & 0xff) >>> 1;
        const v2 = ((b >>> 8) & 0xff) >>> 1;
        const v3 = (b & 0xff) >>> 1;
        emitTri(v0, v1, v2);
        emitTri(v0, v2, v3);
      } else if (op === 0xfd) {
        tImg = { addr: b, fmt: (a >>> 21) & 7, siz: (a >>> 19) & 3 };
      } else if (op === 0xf5) {
        const idx = (b >>> 24) & 7;
        const tile = tiles[idx];
        tile.fmt = (a >>> 21) & 7;
        tile.siz = (a >>> 19) & 3;
        tile.line = (a >>> 9) & 0x1ff;
        tile.tmem = a & 0x1ff;
        tile.palette = (b >>> 20) & 0xf;
        tile.cmt = (b >>> 18) & 3;
        tile.maskt = (b >>> 14) & 0xf;
        tile.shiftt = (b >>> 10) & 0xf;
        tile.cms = (b >>> 8) & 3;
        tile.masks = (b >>> 4) & 0xf;
        tile.shifts = b & 0xf;
      } else if (op === 0xf2) {
        const idx = (b >>> 24) & 7;
        const tile = tiles[idx];
        tile.uls = (a >>> 12) & 0xfff;
        tile.ult = a & 0xfff;
        tile.lrs = (b >>> 12) & 0xfff;
        tile.lrt = b & 0xfff;
      } else if (op === 0xf3 && tImg) {
        const idx = (b >>> 24) & 7;
        const texels = ((b >>> 12) & 0xfff) + 1;
        const byteCount = (texels * (1 << tImg.siz) + 1) >>> 1;
        loads.set(tiles[idx].tmem, { addr: tImg.addr, texels, byteCount });
      } else if (op === 0xf0 && tImg) {
        const idx = (b >>> 24) & 7;
        const count = ((b >>> 14) & 0x3ff) + 1;
        const first = (tiles[idx].tmem - 256) & 0xff;
        const palSlice = readSegSlice(tImg.addr, count * 2);
        if (palSlice) {
          for (let i = 0; i < count && first + i < 256; i++) {
            tlut[first + i] = u16be(palSlice.bank, palSlice.off + i * 2);
          }
        }
      } else if (op === 0xbb) {
        texEnabled = (a & 0xff) !== 0;
        renderTileIdx = (a >>> 8) & 7;
        scaleS = (b >>> 16) / 65536;
        scaleT = (b & 0xffff) / 65536;
      } else if (op === 0xfc) {
        combineA = a;
        combineB = b;
      } else if (op === 0xb9) {
        renderModeLo = b;
      } else if (op === 0xfa) {
        primColor = [(b >>> 24) & 0xff, (b >>> 16) & 0xff, (b >>> 8) & 0xff, b & 0xff];
      }
      pc += 8;
    }
    activeDls.delete(addr);
  }

  for (let i = 0; i < rootOffsets.length; i++) {
    runDl(rootOffsets[i]);
  }

  return {
    batches: Array.from(batches.values()).map((batch) => ({
      tex: batch.tex,
      cutout: batch.cutout,
      translucent: batch.translucent,
      positions: new Float32Array(batch.positions),
      uvs: new Float32Array(batch.uvs),
      colors: new Float32Array(batch.colors),
    })),
    triangleCount: totalTriangles,
  };
}

const ANGLE_TO_RAD = (Math.PI * 2) / 4096;

/**
 * Exact N64 Snowboard Kids 14-part hierarchical skeletal FK (race_player_collision.c + race_motion.c).
 * Returns world positions & column-major 3x3 rotation bases (length 14) in N64 local model units.
 * Multiply resulting offsets by layout.playerModelScale (0.25 * 0.05 = 0.0125) to match WebGL meters.
 */
export function computeCharacterPoseMatrices(partPositions, parentParts, animFrame, leanAngleRad = 0) {
  const rotMats = new Array(14);
  const translations = new Array(14);

  const frameOffsets = animFrame?.offsets || [[0, 0, 0], [0, 0, 0]];
  const frameRots = animFrame?.rotations || [];

  for (let i = 0; i < 14; i++) {
    // Joints 0..11 come from frame.rotations; joints 12..13 reuse pelvis/root rotation (matching model_preview.py)
    const r = i < frameRots.length ? frameRots[i] : (frameRots[0] || [0, 0, 0]);
    const rx = r[0] * ANGLE_TO_RAD;
    const ry = r[1] * ANGLE_TO_RAD;
    const rz = r[2] * ANGLE_TO_RAD + (i > 0 ? leanAngleRad * 0.25 : 0);

    const sx = Math.sin(rx), cx = Math.cos(rx);
    const sy = Math.sin(ry), cy = Math.cos(ry);
    const sz = Math.sin(rz), cz = Math.cos(rz);

    // Exact N64 localAxes order from race_player_collision.c:701-711
    rotMats[i] = [
      cy * cz,
      cy * sz,
      -sy,
      sx * sy * cz + cx * -sz,
      sx * sy * sz + cx * cz,
      sx * cy,
      cx * sy * cz + sx * sz,
      cx * sy * sz - sx * cz,
      cx * cy,
    ];
  }

  for (let k = 0; k < 14; k++) {
    const off = k < frameOffsets.length ? frameOffsets[k] : partPositions[k];
    const parent = parentParts[k];
    if (parent === 255) {
      translations[k] = [off[0], off[1], off[2]];
      continue;
    }
    const pm = rotMats[parent];
    const pt = translations[parent];
    translations[k] = [
      pt[0] + (pm[0] * off[0] + pm[3] * off[1] + pm[6] * off[2]),
      pt[1] + (pm[1] * off[0] + pm[4] * off[1] + pm[7] * off[2]),
      pt[2] + (pm[2] * off[0] + pm[5] * off[1] + pm[8] * off[2]),
    ];
  }

  return { rotMats, translations };
}

/**
 * Manages cached N64 ROM extraction for all courses, characters, boards, props, and sprites.
 */
export class N64AssetLoader {
  constructor(rawRomBuffer, layout) {
    this.rom = ensureZ64Bytes(rawRomBuffer);
    this.layout = layout;
    this._cache = new Map();
  }

  _slice(start, end) {
    return this.rom.subarray(start, end);
  }

  getSpriteTable(kind) {
    const k = `sprite:${kind}`;
    if (!this._cache.has(k)) {
      const meta = this.layout.sprites[kind];
      const dec = decompressHuffmanAsset(this._slice(meta.start, meta.end));
      this._cache.set(k, parseSpriteTable(dec, meta.ci8Ranges || []));
    }
    return this._cache.get(k);
  }

  getEffectSprite(entryIndex) {
    return decodeSpriteRgba(this.getSpriteTable('effect'), entryIndex);
  }

  getItemSprite(entryIndex) {
    return decodeSpriteRgba(this.getSpriteTable('item'), entryIndex);
  }

  getUiSprite(entryIndex) {
    return decodeSpriteRgba(this.getSpriteTable('ui'), entryIndex);
  }

  getSharedRaceBanks() {
    if (!this._cache.has('sharedRace')) {
      const s = this.layout.sharedRace;
      const gfx = this._slice(s.gfxStart, s.gfxEnd);
      const res = decompressHuffmanAsset(this._slice(s.resStart, s.resEnd));
      this._cache.set('sharedRace', { gfx, res });
    }
    return this._cache.get('sharedRace');
  }

  getCourseAssets(courseKey) {
    const ck = `course:${courseKey}`;
    if (this._cache.has(ck)) return this._cache.get(ck);

    const cm = this.layout.courses[courseKey];
    if (!cm) throw new Error(`Pista desconocida en layout: ${courseKey}`);
    const gfx = this._slice(cm.gfxStart, cm.gfxEnd);
    const res = decompressHuffmanAsset(this._slice(cm.resStart, cm.resEnd));
    const segments = { 2: gfx, 3: res };

    const main = decodeF3dexDisplayList({ segments, rootOffsets: [0x02000000 | cm.mainDl] });
    const backdrops = cm.backdropDls.map((dl) =>
      decodeF3dexDisplayList({ segments, rootOffsets: [0x02000000 | dl] }),
    );

    const scrolling = (cm.scrollingDls || []).map((sc) => {
      const spr = this.getEffectSprite(sc.texEntry);
      const fallback = spr
        ? {
            key: `eff:${sc.texEntry}`,
            width: spr.width,
            height: spr.height,
            rgba: spr.rgba,
            cms: 0,
            cmt: 0,
            hasTransparent: false,
            addr: 0x04000000 + sc.texEntry,
          }
        : null;
      return decodeF3dexDisplayList({
        segments,
        rootOffsets: [0x02000000 | sc.off],
        fallbackBinding: fallback,
      });
    });

    const shared = this.getSharedRaceBanks();
    const sceneryMeshes = new Map();
    const neededModels = new Set();
    for (const entry of cm.scenery || []) neededModels.add(entry[0]);
    for (const entry of cm.props || []) neededModels.add(entry[0]);

    for (const modelIdx of neededModels) {
      const obj = this.layout.sharedRace.sceneryObjects[modelIdx];
      if (!obj || obj.source === 'fog_panel') continue;
      const objSegs = obj.source === 'shared' ? { 2: shared.gfx, 3: shared.res } : segments;
      sceneryMeshes.set(
        modelIdx,
        decodeF3dexDisplayList({ segments: objSegs, rootOffsets: [0x02000000 | obj.off] }),
      );
    }

    const bundle = { main, backdrops, scrolling, sceneryMeshes };
    this._cache.set(ck, bundle);
    return bundle;
  }

  getCharacterAssets(charId) {
    const ck = `char:${charId}`;
    if (this._cache.has(ck)) return this._cache.get(ck);
    const meta = this.layout.characters[charId] || this.layout.characters[0];
    const gfx = this._slice(meta.gfxStart, meta.gfxEnd);
    const res = decompressHuffmanAsset(this._slice(meta.resStart, meta.resEnd));
    const animBytes = decompressHuffmanAsset(this._slice(meta.animStart, meta.animEnd));
    const segments = { 2: gfx, 3: res };

    const parts = meta.partDls.map((dlOff) =>
      decodeF3dexDisplayList({ segments, rootOffsets: [0x02000000 | dlOff] }),
    );
    const anims = decodeRaceAnimations(animBytes, 12);
    const resObj = { meta, parts, anims };
    this._cache.set(ck, resObj);
    return resObj;
  }

  getSnowboardMesh(boardId, textureIndex = 0) {
    const bk = `board:${boardId}:${textureIndex}`;
    if (this._cache.has(bk)) return this._cache.get(bk);

    const sb = this.layout.snowboards;
    const modelBytes = this._slice(sb.modelsStart, sb.modelsEnd);
    if (!this._cache.has('sbTexTable')) {
      const dec = decompressHuffmanAsset(this._slice(sb.texturesStart, sb.texturesEnd));
      this._cache.set('sbTexTable', parseSpriteTable(dec));
    }
    const texTable = this._cache.get('sbTexTable');
    const dlOff = sb.dls[boardId] ?? sb.dls[0];

    let fallback = null;
    if (boardId < 9) {
      const clampedTex = ((textureIndex % texTable.entries.length) + texTable.entries.length) % texTable.entries.length;
      const spr = decodeSpriteRgba(texTable, clampedTex);
      if (spr) {
        fallback = {
          key: `sbtex:${clampedTex}`,
          width: spr.width,
          height: spr.height,
          rgba: spr.rgba,
          cms: 2,
          cmt: 2,
          hasTransparent: false,
          addr: 0x04000000 + clampedTex,
        };
      }
    }

    const decoded = decodeF3dexDisplayList({
      segments: { 2: modelBytes, 3: modelBytes },
      rootOffsets: [0x02000000 | dlOff],
      fallbackBinding: fallback,
    });
    this._cache.set(bk, decoded);
    return decoded;
  }
}
