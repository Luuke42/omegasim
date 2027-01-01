  // ==================================================================================================
  // VOLUMETRISCHER STAUB, RAUCH, SCHNEE & GISCHT (1-Draw-Call-Stapel, 4x2-Billow-Atlas)
  // ==================================================================================================
  // Ersetzt die alten facettierten Ikosaeder (Performance/Quality) UND die Einzel-Draw-Calls in Ultra
  // durch EINEN dynamischen Vertex-Puffer und genau EINEN gl.drawArrays()-Aufruf fuer alle aktiven
  // Partikel (WebGL 1, WebGL 2, HDR, Performance, Quality, Ultra, VR & AR).
  //
  // 4x2-Atlas (512x256, einmal pro Sitzung prozedural gebacken, mit Mipmaps):
  //   - Zellen 0..3: Dichte volumetrische Staub-/Rauch-Quellwolken (Worley-Loben + 4-Oktaven-FBM)
  //   - Zellen 4..5: Zarte geschert-verwirbelte Schleppfahnen / Regengischt / Schneeschleier
  //   - Zellen 6..7: Scharfe Kies-/Erd-/Schnee-Spritzer-Cluster (ballistische Koerner + Feindunst)
  // Kanal-Kodierung (RGBA):
  //   R = sonnenzugewandter Highlight-Lobus (oben-links Relief + Selbstschatten)
  //   G = Gegenlicht-Mie-Streuung / transluzente Randdicke
  //   B = Kern-Dichte / interne Falten-Umgebungsverdeckung (Crevice AO)
  //   A = organische FBM-Silhouetten-Dichte (fuer altersabhaengige Wisp-Erosion)
  const VF_VOL_MAX = 220;
  const VF_VOL_STRIDE = 10;              // pos(3) + uv(2) + col(3) + meta(2) = 10 Floats = 40 Byte
  const VF_VOL_VERTS_JE_P = 6;
  const VF_VOL_FLOATS_JE_P = VF_VOL_VERTS_JE_P * VF_VOL_STRIDE;   // 60 Floats je Partikel
  const VF_VOL_ATLAS_W = 512, VF_VOL_ATLAS_H = 256;
  const VF_VOL_SONNE_DEF = [0.350880, 0.902262, 0.250628];
  const VF_VOL_ECKEN = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];

  let vfVolAtlasCache = null;

  // ---- Prozeduraler 512x256 4x2 Volumetric Billow Atlas (einmal pro Sitzung gebacken & gecacht) ----
  function vfVolAtlasDaten() {
    if (vfVolAtlasCache) return vfVolAtlasCache;
    const W = VF_VOL_ATLAS_W, H = VF_VOL_ATLAS_H, CW = 128, CH = 128;
    const out = new Uint8Array(W * H * 4);

    // Deterministische Permutationstabelle fuer schnelles, richtungsfreies 2D-Rauschen.
    const perm = new Uint8Array(512);
    const val = new Float32Array(256);
    let saat = 48271;
    const rnd = () => { saat = (saat * 16807) % 2147483647; return (saat - 1) / 2147483646; };
    for (let i = 0; i < 256; i++) { perm[i] = i; val[i] = rnd(); }
    for (let i = 255; i > 0; i--) {
      const j = (rnd() * (i + 1)) | 0;
      const tmp = perm[i]; perm[i] = perm[j]; perm[j] = tmp;
    }
    for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];

    const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
    const smoothstep = (e0, e1, x) => {
      const t = (x - e0) / (e1 - e0);
      const c = t < 0 ? 0 : t > 1 ? 1 : t;
      return c * c * (3 - 2 * c);
    };
    const vNoise = (x, y) => {
      const xS = x + 4096, yS = y + 4096;
      const xi = xS | 0, yi = yS | 0;
      const fx = xS - xi, fy = yS - yi;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const X = xi & 255, Y = yi & 255;
      const p0 = perm[X], p1 = perm[X + 1];
      const n00 = val[perm[p0 + Y]], n10 = val[perm[p1 + Y]];
      const n01 = val[perm[p0 + Y + 1]], n11 = val[perm[p1 + Y + 1]];
      const a = n00 + (n10 - n00) * ux;
      return a + ((n01 + (n11 - n01) * ux) - a) * uy;
    };
    // 4-Oktaven-FBM mit Oktav-Drehung gegen Achsengitter (vollstaendig allokationsfrei).
    const fbm4 = (x, y) => {
      let s = 0, a = 0.5, px = x, py = y;
      for (let o = 0; o < 4; o++) {
        s += a * vNoise(px, py);
        const nx = (px * 0.8 - py * 0.6) * 2.04 + 13.7;
        const ny = (px * 0.6 + py * 0.8) * 2.04 + 7.3;
        px = nx; py = ny; a *= 0.5;
      }
      return s * 1.066667;
    };
    const fbm3 = (x, y) => {
      let s = 0, a = 0.5, px = x, py = y;
      for (let o = 0; o < 3; o++) {
        s += a * vNoise(px, py);
        const nx = (px * 0.8 - py * 0.6) * 2.04 + 13.7;
        const ny = (px * 0.6 + py * 0.8) * 2.04 + 7.3;
        px = nx; py = ny; a *= 0.5;
      }
      return s * 1.142857;
    };
    const fbm2 = (x, y) => (vNoise(x, y) * 0.67 + vNoise((x * 0.8 - y * 0.6) * 2.05 + 5.1, (x * 0.6 + y * 0.8) * 2.05 + 9.4) * 0.33);

    // Wiederverwendbare Zellen-Puffer fuer O(1)-Selbstschatten und Relief-Ableitung.
    const hBuf = new Float32Array(CW * CH);
    const cBuf = new Float32Array(CW * CH);
    const dBuf = new Float32Array(CW * CH);
    const rBuf = new Float32Array(CW * CH);
    for (let iy = 0; iy < CH; iy++) {
      const ny = (iy + 0.5) / 64 - 1, rowOff = iy * CW;
      for (let ix = 0; ix < CW; ix++) {
        const nx = (ix + 0.5) / 64 - 1;
        rBuf[rowOff + ix] = Math.sqrt(nx * nx + ny * ny);
      }
    }

    const setPx = (gx, gy, r, g, b, a) => {
      const idx = (gy * W + gx) * 4;
      out[idx]     = (clamp01(r) * 255 + 0.5) | 0;
      out[idx + 1] = (clamp01(g) * 255 + 0.5) | 0;
      out[idx + 2] = (clamp01(b) * 255 + 0.5) | 0;
      out[idx + 3] = (clamp01(a) * 255 + 0.5) | 0;
    };

    // ---- Zellen 0..3: Dichte volumetrische Staub-/Rauch-Quellwolken (Worley-Loben + 4-Oktaven-FBM) ----
    const puffs = new Float32Array(18 * 4);
    for (let cell = 0; cell < 4; cell++) {
      const cx0 = cell * CW, cy0 = 0;
      saat = 1901 + cell * 4093;
      let pi = 0;
      // 4 Kern-Loben (leicht exzentrisch fuer lebendige Silhouetten)
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2 + rnd() * 1.1;
        const dist = 0.06 + rnd() * 0.22;
        const r = 0.30 + rnd() * 0.13;
        puffs[pi++] = Math.cos(ang) * dist; puffs[pi++] = Math.sin(ang) * dist;
        puffs[pi++] = 1 / (r * r); puffs[pi++] = 0.80 + rnd() * 0.22;
      }
      // 8 mittlere Blumenkohl-Loben
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + (rnd() - 0.5) * 0.58;
        const dist = 0.24 + rnd() * 0.25;
        const r = 0.20 + rnd() * 0.12;
        puffs[pi++] = Math.cos(ang) * dist; puffs[pi++] = Math.sin(ang) * dist;
        puffs[pi++] = 1 / (r * r); puffs[pi++] = 0.56 + rnd() * 0.28;
      }
      // 6 aeussere zerfranste Rand-Loben
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + rnd() * 0.9;
        const dist = 0.42 + rnd() * 0.19;
        const r = 0.14 + rnd() * 0.09;
        puffs[pi++] = Math.cos(ang) * dist; puffs[pi++] = Math.sin(ang) * dist;
        puffs[pi++] = 1 / (r * r); puffs[pi++] = 0.34 + rnd() * 0.24;
      }
      const nP = pi;
      const sxOff = 11.3 + cell * 19.7, syOff = 27.1 + cell * 13.3;

      // Pass 1: Hoehenfeld, Loben-Falten und Detail-FBM einmal berechnen
      for (let iy = 0; iy < CH; iy++) {
        const ny = (iy + 0.5) / 64 - 1;
        const rowOff = iy * CW;
        for (let ix = 0; ix < CW; ix++) {
          const kIdx = rowOff + ix;
          const rDist = rBuf[kIdx];
          if (rDist >= 0.94) {
            hBuf[kIdx] = 0; cBuf[kIdx] = 0; dBuf[kIdx] = 0.5;
            continue;
          }
          const nx = (ix + 0.5) / 64 - 1;
          const w1 = fbm2(nx * 2.2 + sxOff, ny * 2.2 + syOff) - 0.5;
          const w2 = fbm2(nx * 2.2 + sxOff + 9.4, ny * 2.2 + syOff + 4.8) - 0.5;
          const wx = nx + w1 * 0.19, wy = ny + w2 * 0.19;
          let m1 = 0, m2 = 0;
          for (let k = 0; k < nP; k += 4) {
            const dx = wx - puffs[k], dy = wy - puffs[k + 1];
            const d2 = (dx * dx + dy * dy) * puffs[k + 2];
            if (d2 < 1.0) {
              const hv = Math.sqrt(1.0 - d2) * puffs[k + 3];
              if (hv > m1) { m2 = m1; m1 = hv; }
              else if (hv > m2) m2 = hv;
            }
          }
          const smK = 0.22;
          const diff = Math.abs(m1 - m2);
          const hSm = diff < smK ? (smK - diff) / smK : 0;
          const dome = m1 + hSm * hSm * smK * 0.25 + m2 * 0.08;
          const fMid = fbm4(wx * 3.1 + sxOff, wy * 3.1 + syOff);
          const fFine = fbm3(nx * 6.8 - sxOff * 0.5, ny * 6.8 + syOff * 1.2);
          const env = smoothstep(0.90, 0.44, rDist + (fMid - 0.5) * 0.28);
          // Tiefere FBM-Kanaele ermoeglichen realistisches Aufreissen in Wisp-Fetzen beim Altern!
          const turb = 0.50 + 0.72 * fMid + (fFine - 0.5) * 0.34;
          hBuf[kIdx] = Math.max(0, dome * turb * env);
          cBuf[kIdx] = m1 > 0.08 ? clamp01((m2 / (m1 + 0.01)) * (1.0 - diff * 2.1)) : 0;
          dBuf[kIdx] = fFine;
        }
      }

      // Pass 2: O(1)-Sonnen-Relief (R), Gegenlicht-Rim (G), Falten-AO (B), Wisp-Dichte (A)
      for (let iy = 0; iy < CH; iy++) {
        const ny = (iy + 0.5) / 64 - 1;
        const rowOff = iy * CW;
        const yUL = iy > 3 ? iy - 3 : 0;
        const yFar = iy > 9 ? iy - 9 : 0;
        for (let ix = 0; ix < CW; ix++) {
          const kIdx = rowOff + ix;
          const h0 = hBuf[kIdx], crev = cBuf[kIdx], det = dBuf[kIdx], rDist = rBuf[kIdx];
          const xUL = ix > 3 ? ix - 3 : 0;
          const xFar = ix > 9 ? ix - 9 : 0;
          const hUL = hBuf[yUL * CW + xUL];
          const hFar = hBuf[yFar * CW + xFar];
          const sunSlope = h0 - hUL;
          const selfShad = hFar > h0 ? hFar - h0 : 0;
          const rCh = clamp01(0.46 + sunSlope * 2.6 - selfShad * 0.65 + (0.48 - ny * 0.34) * 0.24 + (det - 0.5) * 0.16);
          // Kraeftiger Mie-Rim in duennen Aussenfetzen & Kamm-Raendern, gedaempft im dichten Kern
          const rim = smoothstep(0.01, 0.22, h0) * (0.20 + 0.80 * Math.exp(-h0 * 2.05));
          const gCh = clamp01(0.14 + rim * (0.88 + 0.34 * det));
          const bCh = clamp01(0.30 + 0.50 * (1.0 - crev * 0.74) + 0.24 * smoothstep(0.08, 0.85, h0) - 0.18 * (ny > 0 ? ny : 0));
          const edgeClip = smoothstep(0.91, 0.81, rDist);
          const aCh = rDist >= 0.91 ? 0 : clamp01(Math.pow(Math.min(1, h0 * 1.06), 0.92) * edgeClip);
          setPx(cx0 + ix, cy0 + iy, rCh, gCh, bCh, aCh);
        }
      }
    }

    // ---- Zellen 4..5: Geschert-zarte Schleppfahnen / Regengischt / Nebelschleier ----
    const wisps = new Float32Array(11 * 5);
    for (let cell = 0; cell < 2; cell++) {
      const cx0 = cell * CW, cy0 = CH;
      saat = 9311 + cell * 5179;
      let wi = 0;
      for (let i = 0; i < 11; i++) {
        const ang = (i / 11) * Math.PI * 2 + rnd() * 0.8;
        const dist = 0.08 + rnd() * 0.45;
        const rx = 0.25 + rnd() * 0.20, ry = 0.15 + rnd() * 0.14;
        wisps[wi++] = Math.cos(ang) * dist * 1.12; wisps[wi++] = Math.sin(ang) * dist * 0.85;
        wisps[wi++] = 1 / (rx * rx); wisps[wi++] = 1 / (ry * ry);
        wisps[wi++] = 0.44 + rnd() * 0.42;
      }
      const nW = wi;
      const sxOff = 61.7 + cell * 23.1, syOff = 41.9 + cell * 17.3;
      const shSgn = cell ? -1 : 1;

      for (let iy = 0; iy < CH; iy++) {
        const ny = (iy + 0.5) / 64 - 1;
        const rowOff = iy * CW;
        for (let ix = 0; ix < CW; ix++) {
          const kIdx = rowOff + ix;
          const rDist = rBuf[kIdx];
          if (rDist >= 0.94) {
            hBuf[kIdx] = 0; dBuf[kIdx] = 0.5;
            continue;
          }
          const nx = (ix + 0.5) / 64 - 1;
          const shX = nx * 0.90 + ny * 0.24 * shSgn;
          const shY = ny * 1.08 - nx * 0.14 * shSgn;
          const w1 = fbm2(shX * 2.5 + sxOff, shY * 2.5 + syOff) - 0.5;
          const w2 = fbm2(shX * 2.5 + sxOff + 7.2, shY * 2.5 + syOff + 11.1) - 0.5;
          const wx = shX + w1 * 0.24, wy = shY + w2 * 0.20;
          let dSum = 0;
          for (let k = 0; k < nW; k += 5) {
            const dx = wx - wisps[k], dy = wy - wisps[k + 1];
            const d2 = dx * dx * wisps[k + 2] + dy * dy * wisps[k + 3];
            if (d2 < 1.0) {
              const vv = (1.0 - d2) * wisps[k + 4];
              if (vv > dSum) dSum = vv;
            }
          }
          const fFil = fbm4(wx * 3.8 + sxOff, wy * 4.4 + syOff);
          const ridge = 1.0 - Math.abs(fFil * 2.0 - 1.0);
          const env = smoothstep(0.90, 0.36, rDist + (fFil - 0.5) * 0.26);
          hBuf[kIdx] = Math.max(0, (dSum * (0.48 + 0.62 * ridge) + ridge * ridge * 0.28) * env);
          dBuf[kIdx] = ridge;
        }
      }

      for (let iy = 0; iy < CH; iy++) {
        const ny = (iy + 0.5) / 64 - 1;
        const rowOff = iy * CW;
        const yUL = iy > 3 ? iy - 3 : 0;
        for (let ix = 0; ix < CW; ix++) {
          const kIdx = rowOff + ix;
          const h0 = hBuf[kIdx], ridge = dBuf[kIdx], rDist = rBuf[kIdx];
          const xUL = ix > 3 ? ix - 3 : 0;
          const sunSlope = h0 - hBuf[yUL * CW + xUL];
          const rCh = clamp01(0.52 + sunSlope * 2.3 + (0.5 - ny * 0.30) * 0.24 + (ridge - 0.5) * 0.16);
          const gCh = clamp01(0.45 + smoothstep(0.01, 0.28, h0) * (0.54 + 0.28 * ridge));
          const bCh = clamp01(0.48 + 0.34 * smoothstep(0.08, 0.72, h0) - 0.12 * (ny > 0 ? ny : 0));
          const edgeClip = smoothstep(0.91, 0.80, rDist);
          const aCh = rDist >= 0.91 ? 0 : clamp01(Math.pow(Math.min(1, h0 * 1.06), 0.90) * 0.90 * edgeClip);
          setPx(cx0 + ix, cy0 + iy, rCh, gCh, bCh, aCh);
        }
      }
    }

    // ---- Zellen 6..7: Scharfe Kies-/Matsch-/Schnee-Spritzer-Cluster + feiner Dunst ----
    const grains = new Float32Array(34 * 9);
    for (let cell = 0; cell < 2; cell++) {
      const cx0 = (2 + cell) * CW, cy0 = CH;
      saat = 17209 + cell * 6317;
      let gi = 0;
      for (let i = 0; i < 34; i++) {
        const ang = rnd() * Math.PI * 2;
        const rad = Math.sqrt(rnd()) * 0.78;
        const gr = (i < 7 ? 0.044 + rnd() * 0.028 : i < 22 ? 0.022 + rnd() * 0.024 : 0.012 + rnd() * 0.014);
        const rot = rnd() * Math.PI * 2;
        const asp = 0.70 + rnd() * 0.62;
        const p2 = rnd() * Math.PI * 2, p3 = rnd() * Math.PI * 2;
        const shade = 0.70 + rnd() * 0.34;
        grains[gi++] = Math.cos(ang) * rad; grains[gi++] = Math.sin(ang) * rad; grains[gi++] = gr;
        grains[gi++] = Math.cos(rot); grains[gi++] = Math.sin(rot); grains[gi++] = asp;
        grains[gi++] = p2; grains[gi++] = p3; grains[gi++] = shade;
      }
      const nG = gi;
      const sxOff = 103.5 + cell * 29.3, syOff = 88.2 + cell * 19.1;

      for (let iy = 0; iy < CH; iy++) {
        const ny = (iy + 0.5) / 64 - 1, rowOff = iy * CW;
        for (let ix = 0; ix < CW; ix++) {
          const rDist = rBuf[rowOff + ix];
          if (rDist >= 0.91) {
            setPx(cx0 + ix, cy0 + iy, 0.54, 0.60, 0.58, 0);
            continue;
          }
          const nx = (ix + 0.5) / 64 - 1;
          let gAlpha = 0, gSun = 0.5, gCore = 0.45;
          for (let k = 0; k < nG; k += 9) {
            const dx = nx - grains[k], dy = ny - grains[k + 1], gr = grains[k + 2];
            const lim = gr * 1.9;
            if (dx > lim || dx < -lim || dy > lim || dy < -lim) continue;
            const cs = grains[k + 3], sn = grains[k + 4], asp = grains[k + 5];
            const lx = (dx * cs + dy * sn) / gr;
            const ly = (-dx * sn + dy * cs) / (gr * asp);
            const d2 = lx * lx + ly * ly;
            if (d2 < 1.8225) {
              const d = Math.sqrt(d2);
              const theta = Math.atan2(ly, lx);
              const shape = 1.0 + 0.18 * Math.cos(2 * theta + grains[k + 6]) + 0.14 * Math.sin(3 * theta + grains[k + 7]);
              const dn = d / shape;
              if (dn < 1.08) {
                const cov = smoothstep(1.08, 0.72, dn);
                if (cov > gAlpha) {
                  gAlpha = cov;
                  const sh = grains[k + 8];
                  gSun = clamp01((0.58 - (dx / gr) * 0.32 - (dy / gr) * 0.38) * sh);
                  gCore = clamp01((0.35 + 0.50 * Math.sqrt(Math.max(0, 1.0 - Math.min(1, dn * dn)))) * sh);
                }
              }
            }
          }
          const fHaze = fbm2(nx * 4.2 + sxOff, ny * 4.2 + syOff);
          const haze = smoothstep(0.86, 0.16, rDist) * smoothstep(0.32, 0.84, fHaze) * 0.32;
          const aCh = clamp01(Math.max(gAlpha * 0.96, haze));
          const rCh = gAlpha > 0.1 ? gSun : clamp01(0.55 - ny * 0.18 + (fHaze - 0.5) * 0.15);
          const gCh = gAlpha > 0.1 ? clamp01(0.45 + 0.45 * (1.0 - gAlpha * 0.45)) : clamp01(0.62 + 0.30 * fHaze);
          const bCh = gAlpha > 0.1 ? gCore : 0.62;
          setPx(cx0 + ix, cy0 + iy, rCh, gCh, bCh, aCh);
        }
      }
    }

    vfVolAtlasCache = out;
    return out;
  }

  function vfVolRauchTextur(gl) {
    const data = vfVolAtlasDaten();
    const tx = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, VF_VOL_ATLAS_W, VF_VOL_ATLAS_H, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tx;
  }

  // ---- Volumetrischer Sonnen- + Gegenlicht-Shader (WebGL 1, WebGL 2, HDR, VR-Multiview) ----
  const VF_VOL_VS =
    'attribute vec3 pos; attribute vec2 uv; attribute vec3 col; attribute vec2 meta;'
    + 'uniform mat4 pv;'
    + 'varying vec2 vUv; varying vec3 vCol; varying vec2 vMeta; varying vec3 vWorld;'
    + 'void main(){'
    + ' vUv = uv; vCol = col; vMeta = meta; vWorld = pos;'
    + ' gl_Position = pv * vec4(pos, 1.0);'
    + '}';

  const VF_VOL_FS =
    '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
    + 'uniform sampler2D tx;'
    + 'uniform vec3 sonneDir;'
    + 'uniform vec3 sonneCol;'
    + 'uniform vec3 himmelCol;'
    + 'uniform vec3 camPos;'
    + 'uniform float nass;'
    + 'uniform vec4 uHeckL[2];'
    + 'uniform float uHdrOut;'
    + 'varying vec2 vUv; varying vec3 vCol; varying vec2 vMeta; varying vec3 vWorld;'
    + 'void main(){'
    + ' vec4 t = texture2D(tx, vUv);'
    + ' float eroded = smoothstep(vMeta.y * 0.48, 0.92, t.a);'
    + ' float alpha = eroded * vMeta.x;'
    + ' if (alpha <= 0.002) discard;'
    + ' vec2 cellUv = fract(vUv * vec2(4.0, 2.0));'
    + ' vec2 lp = vec2(cellUv.x * 2.0 - 1.0, 1.0 - cellUv.y * 2.0);'
    + ' vec3 toCam = camPos - vWorld;'
    + ' float dist2 = dot(toCam, toCam);'
    + ' float invD = inversesqrt(dist2 + 0.01);'
    + ' vec3 fwd = toCam * invD;'
    + ' vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), fwd) + vec3(0.005, 0.0, 0.0));'
    + ' vec3 up = cross(fwd, right);'
    + ' float bulge = sqrt(max(0.08, 1.0 - min(0.92, dot(lp, lp))));'
    + ' vec3 pseudoN = normalize('
    + '  right * (lp.x * 0.72 + (t.r - 0.50) * 0.52) +'
    + '  up    * (lp.y * 0.78 + (t.r - 0.44) * 0.68) +'
    + '  fwd   * (0.42 + bulge * 0.48 + t.b * 0.30));'
    + ' float wetK = clamp(nass, 0.0, 1.0);'
    + ' float sunVis = 1.0 - 0.58 * wetK;'
    + ' float ndl = dot(pseudoN, sonneDir);'
    + ' float sunWrap = clamp((ndl + 0.48) / 1.48, 0.0, 1.0);'
    + ' float puffSun = clamp(sunWrap * (0.56 + 0.68 * t.r) * (0.64 + 0.36 * t.b), 0.0, 1.15);'
    + ' float creviceAo = 0.54 + 0.46 * t.b;'
    + ' float skyLum = dot(himmelCol, vec3(0.299, 0.587, 0.114));'
    + ' vec3 skyFill = mix(vec3(skyLum), himmelCol, 0.55) * (1.0 + 0.42 * wetK);'
    + ' vec3 shadowTint = skyFill * (0.38 + 0.22 * (lp.y * 0.5 + 0.5)) * creviceAo + sonneCol * (0.14 * creviceAo);'
    + ' vec3 directSun = sonneCol * vec3(1.03, 0.99, 0.93) * (0.94 * sunVis) * puffSun;'
    + ' vec3 lit = vCol * (shadowTint + directSun);'
    + ' vec3 viewDir = -fwd;'
    + ' float sunCos = max(dot(viewDir, sonneDir), 0.0);'
    + ' float mieLobe = pow(sunCos, 2.5) * 0.58 + pow(sunCos, 8.0) * 1.02;'
    + ' float rimThin = t.g * (0.28 + 0.72 * (1.0 - eroded * 0.58));'
    + ' vec3 warmSun = sonneCol * vec3(1.12, 0.97, 0.76);'
    + ' lit += (vCol * 0.48 + vec3(0.52)) * warmSun * rimThin * (mieLobe * 0.96 + sunWrap * 0.16) * sunVis;'
    + ' lit += vCol * warmSun * (pow(sunCos, 2.0) * (0.14 + 0.20 * t.g)) * sunVis;'
    // v2.1.72: Dezentes Rubinrot-Streulicht der Rueck-/Bremslichter nur unmittelbar am Heck (nie ganze Rauchfahne rot faerben!)
    + ' for (int hi = 0; hi < 2; hi++) { float hw = uHeckL[hi].w; if (hw > 0.01) { vec3 hd = vWorld - uHeckL[hi].xyz; float hd2 = dot(hd, hd); float hAtt = hw / (1.0 + hd2 * 0.42) * smoothstep(26.0, 1.6, hd2); lit += vec3(0.65, 0.045, 0.014) * hAtt * (0.28 + 0.55 * t.g); } }'
    + ' float fogF = clamp((dist2 * invD) * 0.00072, 0.0, 0.28);'
    + ' lit = mix(lit, himmelCol * 0.95, fogF);'
    + ' gl_FragColor = vec4(clamp(lit, 0.0, uHdrOut > 0.5 ? 2.4 : 1.18), alpha);'
    + '}';

  function vfVolRauchLink(gl) {
    try {
      const p = gl.createProgram();
      const vs = vfShader(gl, gl.VERTEX_SHADER, VF_VOL_VS);
      const fs = vfShader(gl, gl.FRAGMENT_SHADER, VF_VOL_FS);
      gl.attachShader(p, vs);
      gl.attachShader(p, fs);
      gl.linkProgram(p);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
      if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
      const u = (n) => gl.getUniformLocation(p, n);
      return {
        p,
        aPos: gl.getAttribLocation(p, 'pos'),
        aUv: gl.getAttribLocation(p, 'uv'),
        aCol: gl.getAttribLocation(p, 'col'),
        aMeta: gl.getAttribLocation(p, 'meta'),
        pv: u('pv'),
        tx: u('tx'),
        sonneDir: u('sonneDir'),
        sonneCol: u('sonneCol'),
        himmelCol: u('himmelCol'),
        camPos: u('camPos'),
        nass: u('nass'),
        uHeckL: u('uHeckL'),
        uHdrOut: u('uHdrOut'),
      };
    } catch (e) {
      return null;
    }
  }

  function vfVolRauchProg(gl) {
    const base = vfVolRauchLink(gl);
    if (!base) return null;
    const verts = new Float32Array(VF_VOL_MAX * VF_VOL_FLOATS_JE_P);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, verts.byteLength, gl.DYNAMIC_DRAW);
    return {
      gl,
      ultra: !!(typeof VF !== 'undefined' && VF && VF.ultra),
      base,
      mv: null,
      vbo,
      tex: vfVolRauchTextur(gl),
      verts,
      order: new Int32Array(VF_VOL_MAX),
      dist2: new Float32Array(VF_VOL_MAX),
      f16: new Float32Array(16),
    };
  }

  // ---- Aerodynamische Fahnen-Physik & ballistischer Kies-/Schnee-Flug ----
  function vfVolRauchPhysik(p, dt) {
    if (!p || !(dt > 0)) return;
    const h = dt > 0.1 ? 0.1 : dt;
    const u = p.leben > 0 ? Math.max(0, Math.min(1, (p.t || 0) / p.leben)) : 0;

    if (p.kies) {
      // Ballistische Kies-/Erd-/Schnee-Spritzer: Schwerkraft -14 u/s^2, geringer Luftwiderstand, sanfter Abpraller
      p.steig = (p.steig || 0) - 14.0 * h;
      const dragK = Math.exp(-0.75 * h);
      p.vx = (p.vx || 0) * dragK;
      p.vz = (p.vz || 0) * dragK;
      p.x += p.vx * h;
      p.y += p.steig * h;
      p.z += p.vz * h;
      const gY = (p.boden !== undefined ? p.boden : 0) + 0.08;
      if (p.y < gY) {
        p.y = gY;
        if (p.steig < -1.5) {
          p.steig = -p.steig * 0.24;
          p.vx *= 0.55;
          p.vz *= 0.55;
        } else {
          p.steig = 0;
          p.vx *= 0.40;
          p.vz *= 0.40;
        }
      }
      return;
    }

    const isMist = !!(p.gischt || p.wispy || p.typ === 'gischt');
    const isSnow = p.typ === 'schnee' || !!(p.staub && p.farbe && p.farbe[2] >= p.farbe[0] && p.farbe[2] > 0.78);
    const isSmoke = !p.staub && !isMist;

    // Exponentieller Luftwiderstand: Wolken bremsen realistisch in die stehende Luft ab
    const dragRate = isMist ? 2.4 : (isSnow ? 2.1 : 1.8);
    const drag = Math.exp(-dragRate * h);
    let vx = (p.vx || 0) * drag;
    let vz = (p.vz || 0) * drag;

    // Sanfter Doppelwirbel-Auswaertsdrall + thermischer Wirbel-Curl statt starrer Geraden
    const swDir = p.swirl ? (p.swirl > 0 ? 1 : -1) : ((p.dreh || 0) > 3.14159 ? 1 : -1);
    const swirlK = swDir * (isSmoke ? 0.52 : 0.72) * (1.0 - 0.55 * u) * h;
    const ph = (p.dreh || 0) * 2.1 + (p.t || 0) * 3.4;
    const curlAmp = (isSmoke ? 0.85 : (isMist ? 0.65 : 1.15)) * (0.40 + 0.60 * u) * h;
    const vxN = vx - vz * swirlK + Math.cos(ph) * curlAmp;
    const vzN = vz + vx * swirlK + Math.sin(ph) * curlAmp;
    p.vx = vxN;
    p.vz = vzN;

    // Vertikales Auftriebs-/Absinkprofil je Werkstoff
    let st = p.steig || 0;
    if (isSmoke) {
      // Reifenrauch: heiss, expandiert und steigt traege auf
      st += (0.95 - st) * Math.min(1, 1.3 * h);
    } else if (isSnow) {
      // Schnee-/Eispulver: schiesst kurz auf und setzt sich schnell wieder ab
      st = st * Math.exp(-2.2 * h) - 1.45 * h;
    } else if (isMist) {
      // Regengischt: feiner Schleier, sinkt sanft ab
      st = st * Math.exp(-2.0 * h) - 0.65 * h;
    } else {
      // Trockener Schotter-/Erd-/Sandstaub: kraftvoller Ausstoss mit langsam verweilender Wirbelfahne
      st = st * Math.exp(-1.5 * h) + (0.38 - 0.65 * u) * h;
    }
    p.steig = st;

    p.x += vxN * h;
    p.y += st * h;
    p.z += vzN * h;

    if (p.boden !== undefined && p.y < p.boden + 0.12) {
      p.y = p.boden + 0.12;
      if (p.steig < 0) p.steig *= -0.15;
    }
  }

  // ---- Ballistische Kies-/Erd-/Matsch-/Schnee-Spritzer-Subpartikel ----
  // Aufrufbar als vfVolStaubKiesSpawn(P, { x, y, z, vx, vz, boden, farbe, n, maxCap, wucht, art })
  // ODER positionell: vfVolStaubKiesSpawn(P, x, y, z, vx, vz, boden, farbe, n, maxCap, art).
  function vfVolStaubKiesSpawn(P, a1, y, z, vx, vz, boden, farbe, n, maxCap, art) {
    if (!P) return 0;
    let x = a1, wucht = 0.65;
    if (typeof a1 === 'object' && a1 !== null) {
      x = a1.x || 0; y = a1.y || 0.25; z = a1.z || 0;
      vx = a1.vx || 0; vz = a1.vz || 0;
      boden = a1.boden; farbe = a1.farbe;
      n = a1.n; maxCap = a1.maxCap; art = a1.art;
      if (a1.wucht !== undefined) wucht = a1.wucht;
    }
    const cnt = Math.max(1, Math.min(6, Math.round(n || 1)));
    const cap = maxCap || VF_VOL_MAX;
    const isSnow = art === 'schnee' || art === 'eis' || !!(farbe && farbe[2] >= farbe[0] && farbe[2] > 0.78);
    const baseC = farbe || [0.58, 0.48, 0.36];
    let spawned = 0;
    for (let i = 0; i < cnt; i++) {
      if (P.length >= cap) P.shift();
      const shade = isSnow ? (0.94 + Math.random() * 0.06) : (0.58 + Math.random() * 0.30);
      const col = isSnow
        ? [Math.min(1, baseC[0] * shade + 0.04), Math.min(1, baseC[1] * shade + 0.04), Math.min(1, baseC[2] * shade + 0.04)]
        : [Math.min(1, baseC[0] * shade * 1.04), Math.min(1, baseC[1] * shade * 0.96), Math.min(1, baseC[2] * shade * 0.88)];
      const spr = 1.6 + 2.4 * wucht;
      P.push({
        x: x + (Math.random() - 0.5) * 0.45,
        y: (y !== undefined ? y : (boden !== undefined ? boden + 0.22 : 0.25)),
        z: z + (Math.random() - 0.5) * 0.45,
        boden,
        t: 0,
        leben: 0.35 + Math.random() * 0.30,
        steig: 2.6 + Math.random() * 3.4 + 2.6 * wucht,
        vx: (vx || 0) * (1.15 + Math.random() * 0.55) + (Math.random() - 0.5) * spr,
        vz: (vz || 0) * (1.15 + Math.random() * 0.55) + (Math.random() - 0.5) * spr,
        s0: 0.28 + Math.random() * 0.22,
        s1: 0.62 + Math.random() * 0.42,
        a0: 0.68 + Math.random() * 0.24,
        dreh: Math.random() * 6.283185,
        spin: (Math.random() < 0.5 ? -1 : 1) * (4.5 + Math.random() * 5.0),
        farbe: col,
        staub: true,
        kies: true,
        typ: art || (isSnow ? 'schnee' : 'kies'),
        zelle: 6 + (Math.random() < 0.5 ? 0 : 1),
      });
      spawned++;
    }
    return spawned;
  }

  // ---- In-place Shell/Insertion-Sort (null Speicher-Allokationen pro Bild) ----
  function vfVolSortDesc(order, dist2, n, full) {
    if (n <= 1) return;
    if (full && n > 18) {
      let gap = 1;
      while (gap < n) gap = gap * 3 + 1;
      while (gap > 1) {
        gap = (gap / 3) | 0;
        for (let i = gap; i < n; i++) {
          const oi = order[i], di = dist2[oi];
          let j = i;
          while (j >= gap && dist2[order[j - gap]] < di) {
            order[j] = order[j - gap];
            j -= gap;
          }
          order[j] = oi;
        }
      }
      return;
    }
    for (let i = 1; i < n; i++) {
      const oi = order[i], di = dist2[oi];
      let j = i - 1;
      while (j >= 0 && dist2[order[j]] < di) {
        order[j + 1] = order[j];
        j--;
      }
      order[j + 1] = oi;
    }
  }

  // ---- Einzel-Draw-Call-Stapelzeichner fuer VF.rauch und Regengischt (VF.fx) ----
  function vfVolRauchListeMalen(gl, pv, blick, auge, liste, filterArt) {
    if (!gl || !liste || !liste.length || !pv || !blick) return false;
    const isUltra = !!(typeof VF !== 'undefined' && VF && VF.ultra);
    if (!VF.volRauch || VF.volRauch.gl !== gl || VF.volRauch.ultra !== isUltra) {
      VF.volRauch = vfVolRauchProg(gl);
    }
    const P = VF.volRauch;
    if (!P) return false;

    // VR-Multiview (OVR_multiview2): einmalig MV-Programm bauen, falls noetig.
    let prog = P.base;
    if (gl.__mvPass) {
      if (!P.mv && typeof vfVrMvBuild === 'function') {
        P.mv = vfVrMvBuild(gl, () => vfVolRauchLink(gl));
      }
      if (P.mv) prog = P.mv;
    }
    if (!prog || !prog.p) return false;

    const a = auge || [0, 0, 0];
    const ax = a[0] || 0, ay = a[1] || 0, az = a[2] || 0;

    // Alle 3 Bilder Distanzen voll neu berechnen & sortieren; dazwischen gecachte Distanzen + neue Partikel.
    let fullSort = true;
    if (!filterArt) {
      VF.rauchTakt = ((VF.rauchTakt || 0) + 1) % 3;
      fullSort = (VF.rauchTakt === 0);
    }

    const total = liste.length;
    const startIdx = (!filterArt && total > VF_VOL_MAX) ? total - VF_VOL_MAX : 0;
    const order = P.order, dist2 = P.dist2;
    let nAct = 0;
    if (filterArt) {
      for (let i = 0; i < total && nAct < VF_VOL_MAX; i++) {
        const p = liste[i];
        if (!p || p.art !== filterArt) continue;
        const dx = p.x - ax, dy = p.y - ay, dz = p.z - az;
        p._volD2 = dx * dx + dy * dy + dz * dz;
        order[nAct] = i;
        dist2[nAct] = p._volD2;
        nAct++;
      }
      if (!nAct) return false;
      for (let i = 1; i < nAct; i++) {
        const oi = order[i], di = dist2[i];
        let j = i - 1;
        while (j >= 0 && dist2[j] < di) {
          order[j + 1] = order[j];
          dist2[j + 1] = dist2[j];
          j--;
        }
        order[j + 1] = oi;
        dist2[j + 1] = di;
      }
    } else {
      for (let i = startIdx; i < total && nAct < VF_VOL_MAX; i++) {
        const p = liste[i];
        if (!p) continue;
        if (fullSort || p._volD2 === undefined) {
          const dx = p.x - ax, dy = p.y - ay, dz = p.z - az;
          p._volD2 = dx * dx + dy * dy + dz * dz;
        }
        dist2[nAct] = p._volD2;
        order[nAct] = nAct;
        nAct++;
      }
      if (!nAct) return false;
      vfVolSortDesc(order, dist2, nAct, fullSort);
    }

    // Normierte Kamera-Achsen (robust fuer Desktop, VR, Spiegel & skalierte AR-Matrizen).
    let rx = blick[0], ry = blick[4], rz = blick[8];
    const rl = Math.hypot(rx, ry, rz) || 1;
    rx /= rl; ry /= rl; rz /= rl;
    let ux = blick[1], uy = blick[5], uz = blick[9];
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;

    const hatCkVis = typeof vfRauchCockpitSicht === 'function';
    const hatRallyeVis = typeof vfRallyeStaubSicht === 'function';
    const rallyeNassAsph = !!(typeof VF !== 'undefined' && VF && VF.rallye && (VF.rallye.regen || 0) >= 0.22
      && VF.rallye.lastMix && VF.rallye.lastMix.id === 'asphalt' && !VF.abseits);
    const duInset = 1.5 / VF_VOL_ATLAS_W;
    const dvInset = 1.5 / VF_VOL_ATLAS_H;

    const V = P.verts;
    let nDraw = 0;

    for (let k = 0; k < nAct; k++) {
      const p = liste[filterArt ? order[k] : (startIdx + order[k])];
      if (!p || !(p.leben > 0)) continue;
      const u = Math.max(0, Math.min(1, p.t / p.leben));
      const isGischt = filterArt === 'gischt' || p.art === 'gischt' || !!p.gischt;
      const isKies = !!p.kies;
      const isMist = isGischt || !!p.wispy || p.typ === 'gischt' || (rallyeNassAsph && !!p.staub && !isKies);
      const isSnow = p.typ === 'schnee' || !!(p.staub && p.farbe && p.farbe[2] >= p.farbe[0] && p.farbe[2] > 0.78);

      const s = isGischt
        ? (p.gr || 1.8) * (1.0 + u * 1.55)
        : (p.s0 + (p.s1 - p.s0) * Math.sqrt(u)) * (isKies ? 1.0 : 1.22);
      if (!(s > 0.01)) continue;

      const ckVis = hatCkVis ? vfRauchCockpitSicht(p, s, a) : 1;
      if (ckVis <= 0.002) continue;
      const rVis = (!isGischt && hatRallyeVis) ? vfRallyeStaubSicht(p, a) : 1;
      if (rVis <= 0.002) continue;

      const fadeIn = isKies ? Math.min(1, u * 12) : Math.min(1, u * 6.5);
      const tailFade = u > 0.80 ? (1.0 - u) * 5.0 : 1.0;
      let alf;
      if (isGischt) {
        alf = Math.min(0.48, (p.a0 || 0.38)) * (1.0 - u * 0.80) * fadeIn * tailFade * ckVis;
      } else if (isKies) {
        alf = Math.min(0.88, p.a0 || 0.72) * (1.0 - u * u) * fadeIn * rVis * ckVis;
      } else if (isMist) {
        alf = Math.min(0.40, (p.a0 || 0.30) * 0.86) * (1.0 - u * 0.80) * fadeIn * tailFade * rVis * ckVis;
      } else {
        alf = Math.min(0.56, (p.a0 || 0.38) * 0.96) * (1.0 - u * 0.76) * fadeIn * tailFade * rVis * ckVis;
      }
      if (alf <= 0.002) continue;

      // Zellenwahl im 4x2-Atlas (zeitlich stabil pro Partikel ueber p.dreh & p.spin)
      let cell;
      if (p.zelle !== undefined) {
        cell = p.zelle & 7;
      } else {
        const hSeed = Math.abs(Math.floor((p.dreh || 0) * 13.7 + (p.spin || 0) * 3.1));
        if (isKies) cell = 6 + (hSeed & 1);
        else if (isMist) cell = 4 + (hSeed & 1);
        else if (isSnow) cell = (hSeed & 1) ? (4 + ((hSeed >> 1) & 1)) : (hSeed & 3);
        else if (p.staub && (hSeed & 3) === 3) cell = 4 + ((hSeed >> 2) & 1);
        else cell = hSeed & 3;
      }
      const colIdx = cell & 3, rowIdx = (cell >> 2) & 1;
      const u0 = colIdx * 0.25 + duInset, u1 = (colIdx + 1) * 0.25 - duInset;
      const v0 = rowIdx * 0.5 + dvInset, v1 = (rowIdx + 1) * 0.5 - dvInset;

      // Werkstoff-Farbprofil
      let cr, cg, cb;
      if (isGischt) {
        cr = 0.84; cg = 0.88; cb = 0.93;
      } else if (p.farbe) {
        const lift = isKies ? 0.94 : (1.06 - 0.10 * u);
        cr = Math.min(1, p.farbe[0] * lift);
        cg = Math.min(1, p.farbe[1] * lift);
        cb = Math.min(1, p.farbe[2] * lift);
      } else {
        // Reifenrauch: heller kuehl-blaeulicher Kern, kuehlt beim Aufsteigen leicht ab
        cr = 0.88 - 0.08 * u;
        cg = 0.90 - 0.08 * u;
        cb = 0.95 - 0.06 * u;
      }

      // Altersgetriebene Wisp-Erosion (Kies bleibt waehrend des Flugs scharf)
      const erode = isKies ? (u * 0.28) : (isMist ? (0.06 + u * 0.88) : (u * 0.94));

      // Sanfte Roll-Drehung fuer Wolken (haelt Sonnen-Oberseite stabil oben), volle 360-Grad-Drehung fuer Kies
      const ang = isKies
        ? ((p.dreh || 0) + u * (p.spin || 5.0))
        : (Math.sin((p.dreh || 0) * 1.7) * 0.36 + u * Math.max(-1.4, Math.min(1.4, p.spin || 1.0)) * 0.45);
      const cs = Math.cos(ang), sn = Math.sin(ang);

      // Leicht aerodynamisch gestreckte Proportionen
      const sx = s * (isMist ? 1.18 : (isKies ? 1.0 : 1.08));
      const sy = s * (isMist ? 0.92 : (isKies ? 1.0 : 0.96));

      // Weicher Bodenkontakt: Wolkenfuß schmiegt sich weich an Schotter/Asphalt ohne harte Schnittkante
      const vfObj = typeof VF !== 'undefined' ? VF : null;
      const hasGround = p.boden !== undefined || (isGischt && !(vfObj && vfObj.hoehe))
        || (!!p.staub && !(vfObj && (vfObj.hubschrauber || vfObj.hoehe)) && p.y < 3.2);
      const gY = p.boden !== undefined ? p.boden : 0;
      const cy = hasGround ? Math.max(p.y, gY + sy * (isKies ? 0.16 : 0.34)) : p.y;
      const px = p.x, pz = p.z;

      let o = nDraw * VF_VOL_FLOATS_JE_P;
      for (let v = 0; v < 6; v++) {
        const ex = VF_VOL_ECKEN[v][0], ey = VF_VOL_ECKEN[v][1];
        const lx = (cs * ex - sn * ey) * sx;
        const ly = (sn * ex + cs * ey) * sy;
        const wx = px + rx * lx + ux * ly;
        const wyRaw = cy + ry * lx + uy * ly;
        const wz = pz + rz * lx + uz * ly;

        let wy = wyRaw;
        let gFade = 1.0;
        if (hasGround) {
          const floorY = gY + 0.03;
          if (wy < floorY) wy = floorY + (wy - floorY) * 0.06;
          const hRel = (wyRaw - (gY - sy * 0.22)) / (sy * 0.68 + 0.001);
          gFade = hRel < 0.24 ? 0.24 : (hRel > 1.0 ? 1.0 : hRel);
        }

        V[o]     = wx;
        V[o + 1] = wy;
        V[o + 2] = wz;
        V[o + 3] = ex < 0 ? u0 : u1;
        V[o + 4] = ey > 0 ? v0 : v1;
        V[o + 5] = cr;
        V[o + 6] = cg;
        V[o + 7] = cb;
        V[o + 8] = alf * gFade;
        V[o + 9] = erode;
        o += VF_VOL_STRIDE;
      }
      nDraw++;
    }

    if (!nDraw) return true;

    // Tageszeit, Sonnenrichtung, Himmelslicht und Naesse setzen
    const tz = typeof vfTz === 'function' ? vfTz() : null;
    const sCol = (tz && tz.sonne) ? tz.sonne : [1, 1, 1];
    let hCol;
    if (tz && tz.himmel) {
      hCol = tz.himmel;
    } else if (tz && tz.horizont && tz.zenit) {
      hCol = [
        tz.horizont[0] * 0.58 + tz.zenit[0] * 0.42,
        tz.horizont[1] * 0.58 + tz.zenit[1] * 0.42,
        tz.horizont[2] * 0.58 + tz.zenit[2] * 0.42,
      ];
    } else {
      hCol = [0.46, 0.60, 0.80];
    }
    const sDirRaw = (typeof vfSonne === 'function' ? vfSonne() : null) || (tz && tz.sonneDir) || VF_VOL_SONNE_DEF;
    const sLen = Math.hypot(sDirRaw[0], sDirRaw[1], sDirRaw[2]) || 1;
    const regenBase = typeof vfRegenStaerke === 'function' ? vfRegenStaerke() : 0;
    const regenRallye = (typeof VF !== 'undefined' && VF && VF.rallye && VF.rallye.regen) ? VF.rallye.regen : 0;
    const nassVal = Math.max(regenBase, regenRallye, (tz && tz.bedeckt) ? 0.45 : 0);

    gl.useProgram(prog.p);
    for (let i = 0; i < 16; i++) P.f16[i] = pv[i];
    if (prog.pv) gl.uniformMatrix4fv(prog.pv, false, P.f16);
    if (prog.sonneDir) gl.uniform3f(prog.sonneDir, sDirRaw[0] / sLen, sDirRaw[1] / sLen, sDirRaw[2] / sLen);
    if (prog.sonneCol) gl.uniform3f(prog.sonneCol, sCol[0], sCol[1], sCol[2]);
    if (prog.himmelCol) gl.uniform3f(prog.himmelCol, hCol[0], hCol[1], hCol[2]);
    if (prog.camPos) gl.uniform3f(prog.camPos, ax, ay, az);
    if (prog.nass) gl.uniform1f(prog.nass, nassVal);
    if (prog.uHdrOut) gl.uniform1f(prog.uHdrOut, (typeof VF !== 'undefined' && VF && VF.hdrZiel) ? 1 : 0);
    if (prog.uHeckL) {
      const hArr = P.heckArr || (P.heckArr = new Float32Array(8));
      hArr.fill(0);
      if (typeof vfUltraAutos === 'function' && (nassVal > 0.15 || filterArt === 'gischt')) {
        const autos = vfUltraAutos();
        const L = (typeof VF_AUTO !== 'undefined' && VF_AUTO) ? VF_AUTO.L : 8.5;
        const nlHeck = typeof vfNachtLicht === 'function' ? vfNachtLicht() : 0;
        const nassClamp = Math.max(0, Math.min(1, nassVal));
        const cand = [];
        for (let ci = 0; ci < autos.length; ci++) {
          const c = autos[ci];
          const dx = c.x - ax, dz = c.y - az, d2 = dx * dx + dz * dz;
          if (d2 > 180 * 180) continue;
          cand.push({ c, d2 });
        }
        cand.sort((x, y) => x.d2 - y.d2);
        for (let hi = 0; hi < 2 && hi < cand.length; hi++) {
          const c = cand[hi].c, w = c.h * Math.PI / 180, fx = Math.sin(w), fz = -Math.cos(w);
          const hz = (VF.hoehe && typeof vfHz === 'function') ? vfHz(c.x, c.y, c.h).z : (VF.gel && typeof vfGelH === 'function' ? vfGelH(c.x, c.y) : 0);
          // v2.1.72: Tagsueber bleibt Gischt silbrig-kuehl; nur beim Bremsen oder nachts/Daemmerung zarter roter Schein direkt hinter den Ruecklichtern.
          const intW = (c.bremst ? (0.22 + 0.42 * nlHeck) : (0.015 + 0.14 * nlHeck)) * nassClamp;
          hArr[hi * 4] = c.x - fx * L * 0.56;
          hArr[hi * 4 + 1] = hz + 1.15;
          hArr[hi * 4 + 2] = c.y - fz * L * 0.56;
          hArr[hi * 4 + 3] = intW;
        }
      }
      gl.uniform4fv(prog.uHeckL, hArr);
    }

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, P.tex);
    if (prog.tx) gl.uniform1i(prog.tx, 0);

    const floatCount = nDraw * VF_VOL_FLOATS_JE_P;
    gl.bindBuffer(gl.ARRAY_BUFFER, P.vbo);
    if (typeof vfGlIst2 === 'function' && vfGlIst2(gl)) {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, V, 0, floatCount);
    } else {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, V.subarray(0, floatCount));
    }

    const cull = gl.isEnabled(gl.CULL_FACE);
    if (cull) gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);

    const bindAttribs = () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, P.vbo);
      if (prog.aPos >= 0) { gl.enableVertexAttribArray(prog.aPos); gl.vertexAttribPointer(prog.aPos, 3, gl.FLOAT, false, 40, 0); }
      if (prog.aUv >= 0)  { gl.enableVertexAttribArray(prog.aUv);  gl.vertexAttribPointer(prog.aUv, 2, gl.FLOAT, false, 40, 12); }
      if (prog.aCol >= 0) { gl.enableVertexAttribArray(prog.aCol); gl.vertexAttribPointer(prog.aCol, 3, gl.FLOAT, false, 40, 20); }
      if (prog.aMeta >= 0){ gl.enableVertexAttribArray(prog.aMeta);gl.vertexAttribPointer(prog.aMeta, 2, gl.FLOAT, false, 40, 32); }
    };

    if (typeof vfGl2VaoHolen === 'function' && vfGl2VaoHolen(gl, P, vfGl2ProgId(prog.p), bindAttribs)) {
      gl.drawArrays(gl.TRIANGLES, 0, nDraw * VF_VOL_VERTS_JE_P);
      vfGl2VaoEnde(gl);
    } else {
      bindAttribs();
      gl.drawArrays(gl.TRIANGLES, 0, nDraw * VF_VOL_VERTS_JE_P);
      if (prog.aPos >= 0) gl.disableVertexAttribArray(prog.aPos);
      if (prog.aUv >= 0) gl.disableVertexAttribArray(prog.aUv);
      if (prog.aCol >= 0) gl.disableVertexAttribArray(prog.aCol);
      if (prog.aMeta >= 0) gl.disableVertexAttribArray(prog.aMeta);
    }

    gl.depthMask(true);
    gl.disable(gl.BLEND);
    if (cull) gl.enable(gl.CULL_FACE);
    return true;
  }

  function vfVolRauchMalen(gl, pv, blick, auge) {
    if (!VF || !VF.rauch || !VF.rauch.length) return false;
    return vfVolRauchListeMalen(gl, pv, blick, auge, VF.rauch, null);
  }
