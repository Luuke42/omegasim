  // =========================================================================
  // OMEGA-FIRMWARE: MCUboot BLE SMP OTA-Updater + CBOR + Header-Pruefung
  // =========================================================================
  //
  // Kabellose Firmware-Updates (OTA) direkt aus OmegaSim fuer nRF52832-Autos
  // mit offener Omega-Firmware + MCUboot (prj_ota.conf). Laeuft sowohl im
  // Browser (Web Bluetooth in Chrome/Edge) als auch in der Android-App ueber
  // die Bruecke in 05-app-bruecke.js.
  //
  // Keine externen Bibliotheken: eigener CBOR-Codec (RFC 8949 inkl. indefinite
  // Maps/Arrays fuer Zephyr zcbor), 8-Byte-SMP-Framing mit Benachrichtigungs-
  // Reassembly, MCUboot-Header-Parser (Magic 0x96f3b83d) und SHA-256 mit
  // reinem JS-Rueckfall fuer file://.
(() => {
  'use strict';

  const SMP_SERVICE = '8d53dc1d-1db7-4cd3-868b-8a527460aa84';
  const SMP_CHAR    = 'da2e7828-fbce-4e01-ae9e-261174997c48';
  const NUS_SERVICE = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';

  const OP_READ      = 0;
  const OP_READ_RSP  = 1;
  const OP_WRITE     = 2;
  const OP_WRITE_RSP = 3;

  const GRP_OS  = 0;
  const GRP_IMG = 1;

  const ID_OS_ECHO    = 0;
  const ID_OS_RESET   = 5;
  const ID_IMG_STATE  = 0;
  const ID_IMG_UPLOAD = 1;

  const MCUBOOT_MAGIC = 0x96f3b83d;
  const GITHUB_RELEASES_API = 'https://api.github.com/repos/Luuke42/omegasim/releases?per_page=10';
  const GITHUB_FIRMWARE_URL = 'https://github.com/Luuke42/omegasim/tree/main/firmware';

  const tr = (de) => (typeof t === 'function' ? t(de) : de);

  function toU8(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    throw new TypeError('Erwartet Uint8Array oder ArrayBuffer');
  }

  function hexOf(u8, maxBytes) {
    const b = toU8(u8);
    const n = maxBytes ? Math.min(b.length, maxBytes) : b.length;
    let s = '';
    for (let i = 0; i < n; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16);
    return s;
  }

  function formatBytes(n) {
    if (n >= 1024) return (n / 1024).toFixed(1) + ' KB (' + n + ' B)';
    return n + ' B';
  }

  // ---- UTF-8 Helfer (TextEncoder/TextDecoder mit JS-Rueckfall) ----
  const utf8Enc = typeof TextEncoder === 'function' ? new TextEncoder() : null;
  const utf8Dec = typeof TextDecoder === 'function' ? new TextDecoder('utf-8') : null;

  function strToUtf8(str) {
    if (utf8Enc) return utf8Enc.encode(str);
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        const lo = str.charCodeAt(++i);
        c = 0x10000 + (((c & 0x3ff) << 10) | (lo & 0x3ff));
      }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return new Uint8Array(out);
  }

  function utf8ToStr(u8) {
    if (utf8Dec) return utf8Dec.decode(u8);
    let s = '', i = 0;
    while (i < u8.length) {
      const b0 = u8[i++];
      if (b0 < 0x80) { s += String.fromCharCode(b0); continue; }
      if ((b0 & 0xe0) === 0xc0 && i < u8.length) {
        s += String.fromCharCode(((b0 & 0x1f) << 6) | (u8[i++] & 0x3f));
      } else if ((b0 & 0xf0) === 0xe0 && i + 1 < u8.length) {
        s += String.fromCharCode(((b0 & 0x0f) << 12) | ((u8[i++] & 0x3f) << 6) | (u8[i++] & 0x3f));
      } else if ((b0 & 0xf8) === 0xf0 && i + 2 < u8.length) {
        const cp = (((b0 & 0x07) << 18) | ((u8[i++] & 0x3f) << 12) | ((u8[i++] & 0x3f) << 6) | (u8[i++] & 0x3f)) - 0x10000;
        s += String.fromCharCode(0xd800 | (cp >> 10), 0xdc00 | (cp & 0x3ff));
      }
    }
    return s;
  }

  // ---- Minimaler, spezifikationskonformer CBOR-Codec (RFC 8949) ----
  function cborEncode(value) {
    const out = [];

    function pushHead(major, n) {
      const m = major << 5;
      if (n < 24) {
        out.push(m | n);
      } else if (n <= 0xff) {
        out.push(m | 24, n);
      } else if (n <= 0xffff) {
        out.push(m | 25, (n >>> 8) & 0xff, n & 0xff);
      } else if (n <= 0xffffffff) {
        out.push(m | 26, (n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff);
      } else {
        const hi = Math.floor(n / 0x100000000);
        const lo = n >>> 0;
        out.push(
          m | 27,
          (hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff,
          (lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff
        );
      }
    }

    function encodeItem(v) {
      if (v === null) { out.push(0xf6); return; }
      if (v === undefined) { out.push(0xf7); return; }
      if (v === false) { out.push(0xf4); return; }
      if (v === true) { out.push(0xf5); return; }

      if (typeof v === 'number') {
        if (Number.isInteger(v) && Number.isSafeInteger(v)) {
          if (v >= 0) pushHead(0, v);
          else pushHead(1, -1 - v);
          return;
        }
        const buf = new ArrayBuffer(8);
        new DataView(buf).setFloat64(0, v, false);
        const b = new Uint8Array(buf);
        out.push(0xfb, b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7]);
        return;
      }

      if (typeof v === 'string') {
        const bytes = strToUtf8(v);
        pushHead(3, bytes.length);
        for (let i = 0; i < bytes.length; i++) out.push(bytes[i]);
        return;
      }

      if (v instanceof Uint8Array || v instanceof ArrayBuffer || ArrayBuffer.isView(v)) {
        const bytes = toU8(v);
        pushHead(2, bytes.length);
        for (let i = 0; i < bytes.length; i++) out.push(bytes[i]);
        return;
      }

      if (Array.isArray(v)) {
        pushHead(4, v.length);
        for (let i = 0; i < v.length; i++) encodeItem(v[i]);
        return;
      }

      if (typeof v === 'object') {
        const keys = Object.keys(v).filter((k) => v[k] !== undefined);
        pushHead(5, keys.length);
        for (let i = 0; i < keys.length; i++) {
          encodeItem(keys[i]);
          encodeItem(v[keys[i]]);
        }
        return;
      }

      throw new TypeError('Nicht unterstuetzter CBOR-Typ: ' + typeof v);
    }

    encodeItem(value);
    return new Uint8Array(out);
  }

  function decodeFloat16(u16) {
    const sign = (u16 & 0x8000) ? -1 : 1;
    const exp  = (u16 >>> 10) & 0x1f;
    const frac = u16 & 0x03ff;
    if (exp === 0) return sign * Math.pow(2, -14) * (frac / 1024);
    if (exp === 31) return frac ? NaN : sign * Infinity;
    return sign * Math.pow(2, exp - 15) * (1 + frac / 1024);
  }

  function cborDecode(input) {
    const b = toU8(input);
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let pos = 0;

    function need(n) {
      if (pos + n > b.length) throw new Error('CBOR unerwartet abgeschnitten');
    }

    function readLen(ai) {
      if (ai < 24) return ai;
      if (ai === 24) { need(1); return b[pos++]; }
      if (ai === 25) { need(2); const v = dv.getUint16(pos, false); pos += 2; return v; }
      if (ai === 26) { need(4); const v = dv.getUint32(pos, false); pos += 4; return v; }
      if (ai === 27) {
        need(8);
        const hi = dv.getUint32(pos, false);
        const lo = dv.getUint32(pos + 4, false);
        pos += 8;
        return hi * 0x100000000 + lo;
      }
      throw new Error('Ungueltige CBOR-Laengeninfo: ' + ai);
    }

    function decodeItem() {
      need(1);
      const ib = b[pos++];
      const major = ib >>> 5;
      const ai = ib & 0x1f;

      if (major === 0) return readLen(ai);
      if (major === 1) return -1 - readLen(ai);

      if (major === 2) {
        if (ai === 31) {
          const chunks = [];
          let total = 0;
          while (true) {
            need(1);
            if (b[pos] === 0xff) { pos++; break; }
            const part = decodeItem();
            if (!(part instanceof Uint8Array)) throw new Error('CBOR Byte-Chunk ungueltig');
            chunks.push(part);
            total += part.length;
          }
          const merged = new Uint8Array(total);
          let off = 0;
          for (let i = 0; i < chunks.length; i++) { merged.set(chunks[i], off); off += chunks[i].length; }
          return merged;
        }
        const len = readLen(ai);
        need(len);
        const slice = b.slice(pos, pos + len);
        pos += len;
        return slice;
      }

      if (major === 3) {
        if (ai === 31) {
          let s = '';
          while (true) {
            need(1);
            if (b[pos] === 0xff) { pos++; break; }
            const part = decodeItem();
            if (typeof part !== 'string') throw new Error('CBOR Text-Chunk ungueltig');
            s += part;
          }
          return s;
        }
        const len = readLen(ai);
        need(len);
        const str = utf8ToStr(b.subarray(pos, pos + len));
        pos += len;
        return str;
      }

      if (major === 4) {
        const arr = [];
        if (ai === 31) {
          while (true) {
            need(1);
            if (b[pos] === 0xff) { pos++; break; }
            arr.push(decodeItem());
          }
          return arr;
        }
        const len = readLen(ai);
        for (let i = 0; i < len; i++) arr.push(decodeItem());
        return arr;
      }

      if (major === 5) {
        const obj = Object.create(null);
        if (ai === 31) {
          while (true) {
            need(1);
            if (b[pos] === 0xff) { pos++; break; }
            const k = decodeItem();
            obj[String(k)] = decodeItem();
          }
          return obj;
        }
        const len = readLen(ai);
        for (let i = 0; i < len; i++) {
          const k = decodeItem();
          obj[String(k)] = decodeItem();
        }
        return obj;
      }

      if (major === 6) {
        readLen(ai);
        return decodeItem();
      }

      if (major === 7) {
        if (ai === 20) return false;
        if (ai === 21) return true;
        if (ai === 22) return null;
        if (ai === 23) return undefined;
        if (ai === 24) { need(1); return b[pos++]; }
        if (ai === 25) { need(2); const v = decodeFloat16(dv.getUint16(pos, false)); pos += 2; return v; }
        if (ai === 26) { need(4); const v = dv.getFloat32(pos, false); pos += 4; return v; }
        if (ai === 27) { need(8); const v = dv.getFloat64(pos, false); pos += 8; return v; }
        if (ai < 20) return ai;
        throw new Error('Unerwarteter CBOR Simple-Wert: ' + ai);
      }

      throw new Error('Unbekannter CBOR-Typ: ' + major);
    }

    return decodeItem();
  }

  // ---- SMP 8-Byte Header + CBOR Framing ----
  function smpFrame(op, group, id, seq, payloadObj) {
    const body = payloadObj instanceof Uint8Array
      ? payloadObj
      : cborEncode(payloadObj === undefined ? {} : payloadObj);
    const frame = new Uint8Array(8 + body.length);
    frame[0] = op & 0x07;
    frame[1] = 0;
    frame[2] = (body.length >>> 8) & 0xff;
    frame[3] = body.length & 0xff;
    frame[4] = (group >>> 8) & 0xff;
    frame[5] = group & 0xff;
    frame[6] = seq & 0xff;
    frame[7] = id & 0xff;
    frame.set(body, 8);
    return frame;
  }

  function smpParse(input) {
    const u8 = toU8(input);
    if (u8.length < 8) throw new Error('SMP-Paket zu kurz (' + u8.length + ' B)');
    const op    = u8[0] & 0x07;
    const ver   = (u8[0] >>> 3) & 0x03;
    const flags = u8[1];
    const len   = (u8[2] << 8) | u8[3];
    const group = (u8[4] << 8) | u8[5];
    const seq   = u8[6];
    const id    = u8[7];
    if (u8.length < 8 + len) {
      throw new Error('SMP-Nutzlast unvollstaendig (' + (u8.length - 8) + '/' + len + ' B)');
    }
    const data = len > 0 ? cborDecode(u8.subarray(8, 8 + len)) : {};
    return { op, ver, flags, len, group, seq, id, data };
  }

  // ---- MCUboot Image Header Parser (0x96f3b83d, Little-Endian) ----
  function parseMcubootHeader(input) {
    let u8;
    try { u8 = toU8(input); } catch (e) { return { valid: false, error: 'Ungueltiger Datenpuffer' }; }
    if (u8.length < 32) {
      return { valid: false, error: 'Datei zu klein fuer MCUboot-Header (< 32 Bytes)' };
    }
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const magic = dv.getUint32(0, true);
    if (magic !== MCUBOOT_MAGIC) {
      return {
        valid: false,
        magic,
        error: 'Kein MCUboot-Image (Magic 0x' + magic.toString(16).padStart(8, '0') + ' statt 0x96f3b83d)',
      };
    }
    const loadAddr       = dv.getUint32(4, true);
    const hdrSize        = dv.getUint16(8, true);
    const protectTlvSize = dv.getUint16(10, true);
    const imgSize        = dv.getUint32(12, true);
    const flags          = dv.getUint32(16, true);
    const major          = u8[20];
    const minor          = u8[21];
    const rev            = dv.getUint16(22, true);
    const build          = dv.getUint32(24, true);

    if (hdrSize < 32) {
      return { valid: false, error: 'Ungueltige Header-Groesse (' + hdrSize + ' B)' };
    }
    if (imgSize === 0) {
      return { valid: false, error: 'Leeres Firmware-Image (img_size = 0)' };
    }
    if (hdrSize + imgSize > u8.length) {
      return {
        valid: false,
        error: 'Datei abgeschnitten (erwartet mindestens ' + (hdrSize + imgSize) + ' B, vorhanden ' + u8.length + ' B)',
      };
    }
    const tlvOff = hdrSize + imgSize;
    let hasTlv = false;
    if (tlvOff + 4 <= u8.length) {
      const tlvMagic = dv.getUint16(tlvOff, true);
      hasTlv = (tlvMagic === 0x6907 || tlvMagic === 0x6908);
    }

    return {
      valid: true,
      magic,
      loadAddr,
      hdrSize,
      protectTlvSize,
      imgSize,
      totalSize: u8.length,
      flags,
      major,
      minor,
      rev,
      build,
      version: major + '.' + minor + '.' + rev + '+' + build,
      hasTlv,
    };
  }

  // ---- SHA-256 (crypto.subtle + reiner JS-Rueckfall fuer file://) ----
  const SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);

  function sha256Fallback(input) {
    const src = toU8(input);
    const len = src.length;
    const totalLen = ((len + 9 + 63) & ~63);
    const msg = new Uint8Array(totalLen);
    msg.set(src, 0);
    msg[len] = 0x80;
    const bitLenHi = Math.floor((len * 8) / 0x100000000);
    const bitLenLo = (len * 8) >>> 0;
    const dv = new DataView(msg.buffer);
    dv.setUint32(totalLen - 8, bitLenHi, false);
    dv.setUint32(totalLen - 4, bitLenLo, false);

    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = new Uint32Array(64);

    for (let off = 0; off < totalLen; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3);
        const s1 = ((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }

    const out = new Uint8Array(32);
    const odv = new DataView(out.buffer);
    odv.setUint32(0, h0, false);  odv.setUint32(4, h1, false);
    odv.setUint32(8, h2, false);  odv.setUint32(12, h3, false);
    odv.setUint32(16, h4, false); odv.setUint32(20, h5, false);
    odv.setUint32(24, h6, false); odv.setUint32(28, h7, false);
    return out;
  }

  async function sha256Bytes(input) {
    const u8 = toU8(input);
    try {
      if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
        const digest = await crypto.subtle.digest('SHA-256', u8);
        return new Uint8Array(digest);
      }
    } catch (e) { /* Rueckfall auf reines JS (z. B. file://) */ }
    return sha256Fallback(u8);
  }

  // Oeffentliche API fuer Selbsttest & Diagnose
  window.OMEGA_FIRMWARE = {
    cborEncode,
    cborDecode,
    smpFrame,
    smpParse,
    parseMcubootHeader,
    sha256Bytes,
    sha256Fallback,
    SMP_SERVICE,
    SMP_CHAR,
    OP_READ,
    OP_READ_RSP,
    OP_WRITE,
    OP_WRITE_RSP,
    GRP_OS,
    GRP_IMG,
    ID_OS_ECHO,
    ID_OS_RESET,
    ID_IMG_STATE,
    ID_IMG_UPLOAD,
  };

  // ---- UI & BLE SMP Steuerung (nur wenn DOM vorhanden) ----
  if (typeof document === 'undefined') return;
  const el = (id) => (typeof $ === 'function' ? $(id) : document.getElementById(id));
  if (!el('sub-opt-firmware')) return;

  let bleDevice = null;
  let bleServer = null;
  let smpChar   = null;
  let rxBuf     = new Uint8Array(0);
  let seqNum    = 0;
  const pending = new Map();

  let slotsState      = null; // null | Array
  let imageBytes      = null;
  let imageHeader     = null;
  let imageSha        = null;
  let imageName       = '';
  let imageError      = '';
  let releaseState    = null; // null | { kind, ... }
  let flashing        = false;
  let abortRequested  = false;
  let writeMtu        = 240;

  function ofwLog(msg, cls) {
    const box = el('ofw-log');
    if (!box) return;
    const line = document.createElement('div');
    if (cls) line.className = 'ofw-l-' + cls;
    const now = new Date();
    const ts = String(now.getHours()).padStart(2, '0') + ':'
      + String(now.getMinutes()).padStart(2, '0') + ':'
      + String(now.getSeconds()).padStart(2, '0');
    line.textContent = '[' + ts + '] ' + msg;
    box.appendChild(line);
    while (box.childElementCount > 120) box.removeChild(box.firstChild);
    box.scrollTop = box.scrollHeight;
  }

  function smpErrCode(data) {
    if (!data || typeof data !== 'object') return 0;
    if (typeof data.rc === 'number' && data.rc !== 0) return data.rc;
    if (data.err && typeof data.err.rc === 'number' && data.err.rc !== 0) return data.err.rc;
    return 0;
  }

  function smpErrText(rc) {
    const namen = {
      1: 'ERR_UNKNOWN',
      2: 'ERR_NOMEM',
      3: 'ERR_INVAL',
      4: 'ERR_TIMEOUT',
      5: 'ERR_NOENT',
      6: 'ERR_BADSTATE',
      7: 'ERR_EMSGSIZE',
      8: 'ERR_NOTSUP',
      9: 'ERR_CORRUPT',
      10: 'ERR_BUSY',
    };
    return namen[rc] ? ('rc=' + rc + ' (' + namen[rc] + ')') : ('rc=' + rc);
  }

  function clearPending(reason) {
    for (const [k, p] of pending.entries()) {
      clearTimeout(p.timer);
      p.reject(new Error(reason));
      pending.delete(k);
    }
    rxBuf = new Uint8Array(0);
  }

  function renderDeviceStatus() {
    const badge = el('ofw-geraet-status');
    const verbunden = !!(bleDevice && bleDevice.gatt && bleDevice.gatt.connected && smpChar);
    if (badge) {
      badge.classList.toggle('verbunden', verbunden);
      badge.classList.toggle('fehler', false);
      badge.textContent = verbunden
        ? tr('Verbunden') + ': ' + (bleDevice.name || bleDevice.id)
        : tr('Nicht verbunden');
    }
    const bConn = el('ofw-verbinden');
    const bDisc = el('ofw-trennen');
    const bRead = el('ofw-status-lesen');
    const bFile = el('ofw-datei-btn');
    const bFlash = el('ofw-flashen');
    const bAbort = el('ofw-abbrechen');
    const bConf = el('ofw-bestaetigen');

    if (bConn) bConn.disabled = flashing || verbunden;
    if (bDisc) bDisc.disabled = flashing || !verbunden;
    if (bRead) bRead.disabled = flashing || !verbunden;
    if (bFile) bFile.disabled = flashing;
    if (bFlash) bFlash.disabled = flashing || !verbunden || !(imageBytes && imageHeader && imageHeader.valid);
    if (bAbort) bAbort.disabled = !flashing;
    if (bConf) bConf.disabled = flashing || !verbunden;
  }

  function renderSlots() {
    const box = el('ofw-slot-info');
    if (!box) return;
    const verbunden = !!(bleDevice && bleDevice.gatt && bleDevice.gatt.connected && smpChar);
    if (!verbunden) {
      box.textContent = tr('Noch kein Fahrzeug verbunden.');
      return;
    }
    if (!slotsState) {
      box.textContent = tr('Verbunden. Tippe auf „Status auslesen“, um die MCUboot-Slots anzuzeigen.');
      return;
    }
    if (!slotsState.length) {
      box.textContent = tr('Keine MCUboot-Image-Slots gemeldet.');
      return;
    }
    box.innerHTML = '';
    for (const im of slotsState) {
      const row = document.createElement('div');
      row.className = 'ofw-slot-zeile';
      const slotNr = typeof im.slot === 'number' ? im.slot : 0;
      const ver = im.version ? String(im.version) : '-';
      const shaShort = im.hash instanceof Uint8Array ? hexOf(im.hash, 6) : '-';

      const bSlot = document.createElement('b');
      bSlot.textContent = 'Slot ' + slotNr + ': v' + ver;
      row.appendChild(bSlot);

      const flags = [];
      if (im.active) flags.push([tr('aktiv'), 'aktiv']);
      if (im.confirmed) flags.push([tr('bestätigt'), 'aktiv']);
      if (im.pending) flags.push([tr('vorgemerkt'), 'pending']);
      if (im.permanent) flags.push([tr('dauerhaft'), 'aktiv']);
      if (im.bootable === false) flags.push([tr('nicht startbar'), '']);
      for (const [label, cls] of flags) {
        const tag = document.createElement('span');
        tag.className = 'ofw-slot-tag' + (cls ? ' ' + cls : '');
        tag.textContent = label;
        row.appendChild(tag);
      }

      const hashSpan = document.createElement('span');
      hashSpan.className = 'muted';
      hashSpan.textContent = 'SHA: ' + shaShort;
      row.appendChild(hashSpan);
      box.appendChild(row);
    }
  }

  function renderFileInfo() {
    const box = el('ofw-datei-info');
    if (!box) return;
    box.classList.remove('ok', 'fehler');
    if (imageError) {
      box.classList.add('fehler');
      box.textContent = tr('Ungültiges Firmware-Image') + ': ' + imageError;
      return;
    }
    if (!imageBytes || !imageHeader || !imageHeader.valid) {
      box.textContent = tr('Keine Firmware-Datei gewählt.');
      return;
    }
    box.classList.add('ok');
    const shaStr = imageSha ? hexOf(imageSha, 8) + '...' : '-';
    const tlvTxt = imageHeader.hasTlv ? tr('signiert (TLV vorhanden)') : tr('ohne TLV-Anhang');
    box.textContent = imageName + ' | v' + imageHeader.version
      + ' | ' + formatBytes(imageHeader.totalSize)
      + ' | ' + tlvTxt
      + ' | SHA-256: ' + shaStr;
  }

  function renderReleaseInfo() {
    const box = el('ofw-release-info');
    if (!box) return;
    if (!releaseState) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = '';

    if (releaseState.kind === 'loading') {
      box.textContent = tr('Prüfe GitHub-Releases ...');
      return;
    }
    if (releaseState.kind === 'error') {
      box.textContent = tr('Release-Prüfung fehlgeschlagen') + ': ' + releaseState.message;
      return;
    }
    if (releaseState.kind === 'source-only') {
      const p = document.createElement('div');
      p.textContent = tr('Aktuell ist noch keine vorgefertigte .signed.bin-Firmware in den GitHub-Releases veröffentlicht. Der aktuelle Quellcode (v0.2.0) liegt im Ordner firmware/ auf GitHub und kann wie unten beschrieben mit west build gebaut werden.');
      box.appendChild(p);
      const a = document.createElement('a');
      a.className = 'ofw-link-btn';
      a.style.marginTop = '8px';
      a.href = GITHUB_FIRMWARE_URL;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = tr('Firmware-Quellcode auf GitHub (firmware/)');
      box.appendChild(a);
      return;
    }
    if (releaseState.kind === 'found') {
      const p = document.createElement('div');
      p.textContent = tr('Firmware-Release gefunden') + ': ' + releaseState.tag
        + ' | ' + releaseState.name + ' (' + formatBytes(releaseState.size) + ')';
      box.appendChild(p);
      const row = document.createElement('div');
      row.className = 'ofw-btn-row';
      row.style.marginTop = '8px';

      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'primary';
      loadBtn.textContent = tr('Direkt laden und prüfen');
      loadBtn.addEventListener('click', () => loadReleaseAsset(releaseState));
      row.appendChild(loadBtn);

      const dl = document.createElement('a');
      dl.className = 'ofw-link-btn';
      dl.href = releaseState.url;
      dl.target = '_blank';
      dl.rel = 'noopener noreferrer';
      dl.textContent = tr('Datei herunterladen');
      row.appendChild(dl);
      box.appendChild(row);
    }
  }

  function setProgress(pct, text) {
    const wrap = el('ofw-prog-wrap');
    const bar = el('ofw-balken');
    const lbl = el('ofw-fortschritt');
    if (wrap) wrap.hidden = false;
    if (bar) bar.style.width = Math.max(0, Math.min(100, pct)).toFixed(1) + '%';
    if (lbl) lbl.textContent = text;
  }

  // ---- BLE Benachrichtigungen (Reassembly ueber mehrere ATT-Pakete) ----
  function onSmpNotify(ev) {
    const dv = ev && ev.target && ev.target.value;
    if (!dv || !dv.byteLength) return;
    const chunk = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);

    const next = new Uint8Array(rxBuf.length + chunk.length);
    next.set(rxBuf, 0);
    next.set(chunk, rxBuf.length);
    rxBuf = next;

    while (rxBuf.length >= 8) {
      const payloadLen = (rxBuf[2] << 8) | rxBuf[3];
      const totalLen = 8 + payloadLen;
      if (totalLen > 4096) {
        ofwLog(tr('Ungültige SMP-Antwortlänge, Empfangspuffer zurückgesetzt.'), 'warn');
        rxBuf = new Uint8Array(0);
        return;
      }
      if (rxBuf.length < totalLen) return;
      const frame = rxBuf.slice(0, totalLen);
      rxBuf = rxBuf.slice(totalLen);
      let parsed;
      try {
        parsed = smpParse(frame);
      } catch (e) {
        ofwLog(tr('SMP-Antwort konnte nicht dekodiert werden') + ': ' + e.message, 'warn');
        continue;
      }
      const wait = pending.get(parsed.seq);
      if (wait) {
        clearTimeout(wait.timer);
        pending.delete(parsed.seq);
        wait.resolve(parsed);
      }
    }
  }

  async function writeSmpSlice(slice) {
    // In der Android-App (05-app-bruecke.js) vermeidet _befehlSchreiben die
    // "neuester gewinnt"-Warteschlange von OmegaBle fuer zuverlaessige OTA-Pakete.
    if (typeof smpChar._befehlSchreiben === 'function') {
      return smpChar._befehlSchreiben(slice);
    }
    if (typeof smpChar.writeValueWithoutResponse === 'function') {
      return smpChar.writeValueWithoutResponse(slice);
    }
    if (typeof smpChar.writeValueWithResponse === 'function') {
      return smpChar.writeValueWithResponse(slice);
    }
    return smpChar.writeValue(slice);
  }

  async function writeSmpFrame(frame) {
    if (frame.length <= writeMtu) {
      try {
        await writeSmpSlice(frame);
        return;
      } catch (e) {
        if (writeMtu <= 20) throw e;
        // Rueckfall auf BLE-4.0-Standard-MTU (20 B Nutzlast) mit Fragmentierung
        writeMtu = 20;
        ofwLog(tr('Wechsle auf kompatible 20-Byte-BLE-Paketgröße.'), 'warn');
      }
    }
    for (let i = 0; i < frame.length; i += writeMtu) {
      const slice = frame.subarray(i, Math.min(i + writeMtu, frame.length));
      await writeSmpSlice(slice);
    }
  }

  function sendSmp(op, group, id, payloadObj, timeoutMs) {
    if (!smpChar || !bleDevice || !bleDevice.gatt || !bleDevice.gatt.connected) {
      return Promise.reject(new Error(tr('Kein Fahrzeug verbunden.')));
    }
    const seq = (seqNum++) & 0xff;
    const frame = smpFrame(op, group, id, seq, payloadObj);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(seq);
        rxBuf = new Uint8Array(0);
        reject(new Error(tr('Zeitüberschreitung beim Warten auf SMP-Antwort')));
      }, timeoutMs || 8000);
      pending.set(seq, { resolve, reject, timer });
      writeSmpFrame(frame).catch((err) => {
        clearTimeout(timer);
        pending.delete(seq);
        reject(err);
      });
    });
  }

  function onSmpDisconnected() {
    clearPending(tr('Bluetooth-Verbindung getrennt.'));
    smpChar = null;
    bleServer = null;
    slotsState = null;
    if (flashing) abortRequested = true;
    ofwLog(tr('Verbindung zum Fahrzeug getrennt.'), 'warn');
    renderDeviceStatus();
    renderSlots();
  }

  let connecting = false;

  async function connectSmp() {
    if (connecting || flashing) return;
    if (typeof bluetoothLageGenau === 'function') {
      const lage = await bluetoothLageGenau();
      if (lage !== 'ok') {
        const msg = typeof bluetoothLageText === 'function' ? bluetoothLageText(lage) : tr('Web Bluetooth ist hier nicht verfügbar.');
        ofwLog(msg, 'err');
        return;
      }
    } else if (!navigator.bluetooth) {
      ofwLog(tr('Web Bluetooth ist hier nicht verfügbar.'), 'err');
      return;
    }

    connecting = true;
    const btnConn = el('ofw-verbinden');
    if (btnConn) btnConn.disabled = true;
    try {
      ofwLog(tr('Suche Fahrzeug mit MCUboot BLE SMP ...'));
      const dev = await navigator.bluetooth.requestDevice({
        filters: [
          { namePrefix: 'HYBRID' },
          { namePrefix: 'OMEGA' },
          { services: [SMP_SERVICE] },
        ],
        optionalServices: [SMP_SERVICE, NUS_SERVICE],
      });
      if (bleDevice && bleDevice !== dev) {
        try { bleDevice.removeEventListener('gattserverdisconnected', onSmpDisconnected); } catch (e) { /* egal */ }
      }
      bleDevice = dev;
      bleDevice.addEventListener('gattserverdisconnected', onSmpDisconnected);
      ofwLog(tr('Verbinde mit') + ' ' + (dev.name || dev.id) + ' ...');
      bleServer = await dev.gatt.connect();

      let svc;
      try {
        svc = await bleServer.getPrimaryService(SMP_SERVICE);
      } catch (e) {
        try { dev.gatt.disconnect(); } catch (_) { /* egal */ }
        smpChar = null;
        bleServer = null;
        ofwLog(tr('MCUboot-SMP-Dienst auf diesem Fahrzeug nicht gefunden. Vermutlich läuft noch die Original-Firmware oder ein Build ohne prj_ota.conf (siehe Installationsanleitung unten).'), 'err');
        renderDeviceStatus();
        renderSlots();
        return;
      }
      const ch = await svc.getCharacteristic(SMP_CHAR);
      ch.addEventListener('characteristicvaluechanged', onSmpNotify);
      await ch.startNotifications();
      smpChar = ch;
      writeMtu = 240;
      rxBuf = new Uint8Array(0);
      ofwLog(tr('MCUboot BLE SMP bereit.'), 'ok');
      renderDeviceStatus();
      await readSlots();
    } catch (e) {
      smpChar = null;
      if (bleDevice && bleDevice.gatt && bleDevice.gatt.connected) {
        try { bleDevice.gatt.disconnect(); } catch (_) { /* egal */ }
      }
      bleServer = null;
      if (e && e.name === 'NotFoundError') {
        ofwLog(tr('Geräteauswahl abgebrochen.'));
      } else {
        ofwLog(tr('Verbindungsfehler') + ': ' + ((e && e.message) || e), 'err');
      }
      renderDeviceStatus();
      renderSlots();
    } finally {
      connecting = false;
      renderDeviceStatus();
    }
  }

  function disconnectSmp() {
    if (bleDevice && bleDevice.gatt && bleDevice.gatt.connected) {
      try { bleDevice.gatt.disconnect(); } catch (e) { /* egal */ }
    } else {
      onSmpDisconnected();
    }
  }

  async function readSlots() {
    try {
      const rsp = await sendSmp(OP_READ, GRP_IMG, ID_IMG_STATE, {}, 8000);
      const rc = smpErrCode(rsp.data);
      if (rc) throw new Error(smpErrText(rc));
      slotsState = Array.isArray(rsp.data && rsp.data.images) ? rsp.data.images : [];
      renderSlots();
      ofwLog(tr('Image-Slots ausgelesen') + ': ' + slotsState.length, 'ok');
      return slotsState;
    } catch (e) {
      ofwLog(tr('Status konnte nicht gelesen werden') + ': ' + ((e && e.message) || e), 'err');
      return null;
    }
  }

  async function loadImageBuffer(buf, name) {
    const u8 = new Uint8Array(buf);
    if (u8.length > 524288) {
      imageBytes = null; imageHeader = null; imageSha = null; imageName = name || '';
      imageError = tr('Datei zu groß (max. 512 KB für nRF52832).');
      renderFileInfo(); renderDeviceStatus();
      ofwLog(tr('Ungültiges Firmware-Image') + ': ' + imageError, 'err');
      return false;
    }
    const hdr = parseMcubootHeader(u8);
    if (!hdr.valid || !hdr.hasTlv) {
      imageBytes = null;
      imageHeader = null;
      imageSha = null;
      imageName = name || '';
      imageError = !hdr.valid ? hdr.error : tr('Signatur-TLV fehlt (bitte .signed.bin wählen).');
      renderFileInfo();
      renderDeviceStatus();
      ofwLog(tr('Ungültiges Firmware-Image') + ': ' + imageError, 'err');
      return false;
    }
    const sha = await sha256Bytes(u8);
    imageBytes = u8;
    imageHeader = hdr;
    imageSha = sha;
    imageName = name || 'firmware.signed.bin';
    imageError = '';
    renderFileInfo();
    renderDeviceStatus();
    ofwLog(tr('Firmware geprüft') + ': ' + imageName + ' (v' + hdr.version + ', ' + formatBytes(u8.length) + ')', 'ok');
    return true;
  }

  async function flashFirmware() {
    if (flashing || !smpChar || !imageBytes || !imageHeader || !imageHeader.valid || !imageSha) return;
    flashing = true;
    abortRequested = false;
    renderDeviceStatus();
    setProgress(0, '0 %');

    const total = imageBytes.length;
    const t0 = performance.now();
    let off = 0;
    let chunkSize = writeMtu <= 20 ? 64 : 128;
    let sameOffCount = 0;

    ofwLog(tr('Starte Bluetooth-Übertragung') + ': ' + imageName + ' (' + formatBytes(total) + ') ...');

    try {
      while (off < total) {
        if (abortRequested) throw new Error(tr('Übertragung abgebrochen.'));
        const end = Math.min(off + chunkSize, total);
        const slice = imageBytes.subarray(off, end);
        const req = off === 0
          ? { image: 0, len: total, off: 0, sha: imageSha, data: slice }
          : { off, data: slice };

        const rsp = await sendSmp(OP_WRITE, GRP_IMG, ID_IMG_UPLOAD, req, 12000);
        const rc = smpErrCode(rsp.data);
        if (rc === 2 && chunkSize > 48) {
          // ERR_NOMEM -> kleinere Blockgroesse versuchen
          chunkSize = Math.max(48, chunkSize >> 1);
          ofwLog(tr('Verkleinere Paketblock auf') + ' ' + chunkSize + ' B ...', 'warn');
          continue;
        }
        if (rc) throw new Error(tr('Gerät meldet Fehler beim Upload') + ': ' + smpErrText(rc));

        const hasOff = rsp.data && typeof rsp.data.off === 'number';
        const nextOff = hasOff ? rsp.data.off : end;
        if (!Number.isInteger(nextOff) || nextOff < 0 || nextOff > total) {
          throw new Error(tr('Ungültiger Geräte-Offset') + ': ' + nextOff);
        }
        if (nextOff <= off) {
          sameOffCount++;
          if (sameOffCount >= 5) throw new Error(tr('Upload kommt nicht voran (Offset unverändert).'));
          if (nextOff < off) off = nextOff;
        } else {
          sameOffCount = 0;
          off = nextOff;
        }

        const pct = (off / total) * 100;
        const dtSec = Math.max(0.05, (performance.now() - t0) / 1000);
        const kbps = (off / 1024) / dtSec;
        const remSec = kbps > 0 ? ((total - off) / 1024) / kbps : 0;
        setProgress(
          pct,
          pct.toFixed(1) + ' % (' + Math.round(off / 1024) + '/' + Math.round(total / 1024) + ' KB, '
          + kbps.toFixed(1) + ' KB/s, ~' + Math.ceil(remSec) + ' s)'
        );
      }

      ofwLog(tr('Upload vollständig. Markiere Slot 1 für sicheren Teststart ...'), 'ok');
      const slots = await readSlots();
      const target = (slots || []).find((im) => im.slot === 1)
        || (slots || []).find((im) => !im.active && im.hash instanceof Uint8Array);
      if (!target || !(target.hash instanceof Uint8Array)) {
        throw new Error(tr('Hochgeladenes Image wurde in Slot 1 nicht gefunden.'));
      }

      const testRsp = await sendSmp(OP_WRITE, GRP_IMG, ID_IMG_STATE, { confirm: false, hash: target.hash }, 8000);
      const testRc = smpErrCode(testRsp.data);
      if (testRc) throw new Error(tr('Test-Markierung fehlgeschlagen') + ': ' + smpErrText(testRc));
      if (Array.isArray(testRsp.data && testRsp.data.images)) {
        slotsState = testRsp.data.images;
        renderSlots();
      }

      ofwLog(tr('Test-Flag gesetzt. Starte Fahrzeug neu (MCUboot tauscht die Slots) ...'), 'ok');
      try {
        await sendSmp(OP_WRITE, GRP_OS, ID_OS_RESET, {}, 4000);
      } catch (e) {
        // Ein sofortiger Reboot kann die Antwort abschneiden - das ist normal.
      }
      setProgress(100, tr('Abgeschlossen: Fahrzeug startet neu'));
      ofwLog(tr('Fertig! Bitte 10 bis 20 Sekunden warten, bis das Fahrzeug neu gestartet ist. Danach neu verbinden, testen und auf „Aktive Firmware dauerhaft bestätigen“ tippen.'), 'ok');
    } catch (e) {
      ofwLog(tr('Flash abgebrochen oder fehlgeschlagen') + ': ' + ((e && e.message) || e), 'err');
    } finally {
      flashing = false;
      abortRequested = false;
      renderDeviceStatus();
    }
  }

  async function confirmActiveImage() {
    if (flashing || !smpChar) return;
    try {
      const slots = await readSlots();
      const active = (slots || []).find((im) => im.active) || (slots || [])[0];
      if (!active) throw new Error(tr('Kein aktives Firmware-Image gefunden.'));
      if (active.confirmed) {
        ofwLog(tr('Aktive Firmware ist bereits dauerhaft bestätigt.'), 'ok');
        return;
      }
      const payload = active.hash instanceof Uint8Array
        ? { confirm: true, hash: active.hash }
        : { confirm: true };
      const rsp = await sendSmp(OP_WRITE, GRP_IMG, ID_IMG_STATE, payload, 8000);
      const rc = smpErrCode(rsp.data);
      if (rc) throw new Error(smpErrText(rc));
      if (Array.isArray(rsp.data && rsp.data.images)) {
        slotsState = rsp.data.images;
        renderSlots();
      } else {
        await readSlots();
      }
      ofwLog(tr('Aktive Firmware dauerhaft bestätigt. MCUboot behält diese Version bei künftigen Neustarts.'), 'ok');
    } catch (e) {
      ofwLog(tr('Bestätigung fehlgeschlagen') + ': ' + ((e && e.message) || e), 'err');
    }
  }

  const GITHUB_DL_RE = /^https:\/\/github\.com\/Luuke42\/omegasim\/releases\/download\//i;

  async function checkGithubRelease() {
    releaseState = { kind: 'loading' };
    renderReleaseInfo();
    try {
      const resp = await fetch(GITHUB_RELEASES_API, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
      });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const list = await resp.json();
      const releases = Array.isArray(list) ? list : [];
      let found = null;
      for (const rel of releases) {
        const assets = Array.isArray(rel && rel.assets) ? rel.assets : [];
        const asset = assets.find((a) => a && typeof a.name === 'string'
          && typeof a.browser_download_url === 'string' && GITHUB_DL_RE.test(a.browser_download_url)
          && (/\.signed\.bin$/i.test(a.name) || /omega.*firmware.*\.bin$/i.test(a.name)));
        if (asset) {
          found = {
            kind: 'found',
            tag: rel.tag_name || rel.name || 'latest',
            name: asset.name,
            size: asset.size || 0,
            url: asset.browser_download_url,
          };
          break;
        }
      }
      releaseState = found || { kind: 'source-only' };
      renderReleaseInfo();
    } catch (e) {
      releaseState = { kind: 'error', message: (e && e.message) || String(e) };
      renderReleaseInfo();
    }
  }

  async function loadReleaseAsset(rel) {
    if (!rel || !rel.url || !GITHUB_DL_RE.test(rel.url)) return;
    ofwLog(tr('Lade Firmware-Datei') + ': ' + rel.name + ' ...');
    try {
      const resp = await fetch(rel.url, { cache: 'no-store' });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const buf = await resp.arrayBuffer();
      await loadImageBuffer(buf, rel.name);
    } catch (e) {
      ofwLog(tr('Direkter Browser-Download blockiert oder fehlgeschlagen. Bitte über „Datei herunterladen“ sichern und lokal als .bin auswählen.'), 'warn');
    }
  }

  // ---- Ereignisse verdrahten ----
  const bConn = el('ofw-verbinden');
  const bDisc = el('ofw-trennen');
  const bRead = el('ofw-status-lesen');
  const bRel  = el('ofw-release-pruefen');
  const bFile = el('ofw-datei-btn');
  const inpFile = el('ofw-datei');
  const bFlash = el('ofw-flashen');
  const bAbort = el('ofw-abbrechen');
  const bConf  = el('ofw-bestaetigen');

  if (bConn) bConn.addEventListener('click', connectSmp);
  if (bDisc) bDisc.addEventListener('click', disconnectSmp);
  if (bRead) bRead.addEventListener('click', readSlots);
  if (bRel)  bRel.addEventListener('click', checkGithubRelease);
  if (bFile && inpFile) {
    bFile.addEventListener('click', () => { inpFile.value = ''; inpFile.click(); });
    inpFile.addEventListener('change', async () => {
      const file = inpFile.files && inpFile.files[0];
      if (!file) return;
      try {
        const buf = await file.arrayBuffer();
        await loadImageBuffer(buf, file.name);
      } catch (e) {
        ofwLog(tr('Datei konnte nicht gelesen werden') + ': ' + ((e && e.message) || e), 'err');
      }
    });
  }
  if (bFlash) bFlash.addEventListener('click', flashFirmware);
  if (bAbort) bAbort.addEventListener('click', () => {
    if (!flashing) return;
    abortRequested = true;
    ofwLog(tr('Abbruch angefordert ...'), 'warn');
  });
  if (bConf) bConf.addEventListener('click', confirmActiveImage);

  renderDeviceStatus();
  renderSlots();
  renderFileInfo();

  if (typeof i18nOnLangChange === 'function') {
    i18nOnLangChange(() => {
      renderDeviceStatus();
      renderSlots();
      renderFileInfo();
      renderReleaseInfo();
    });
  }
})();
