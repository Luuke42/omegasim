  // =========================================================================
  // WebGL 2 Kern, GLSL ES 3.00, UBO, VAO, MSAA, Hardware-Schatten & VR-Multiview (v2.0.42)
  // =========================================================================
  // Bevorzugt WebGL 2 fuer alle 3D-Kontexte (Virtuell, AR, VR) mit sauberem
  // WebGL-1-Rueckfall (automatisch oder ueber localStorage omegasim-vf-webgl1=1).
  // Stellt kompatible Erweiterungs-Adapter, GLSL-300-es-Uebersetzung, gemeinsame
  // Uniform-Buffer (VfLichtUbo Binding 0, VfVrMvUbo Binding 1), Hardware-Schattenkarten
  // (DEPTH_COMPONENT24 + sampler2DShadow), MSAA-Aufloesung, VR-Multiview (OVR_multiview2
  // / OCULUS_multiview) sowie VAO-Caching ohne Zustandslecks bereit.
  const VF_WEBGL1_STORE = 'omegasim-vf-webgl1';
  const VF_GL2_UBO_BINDING = 0;
  const VF_GL2_MV_UBO_BINDING = 1;
  let vfGl2ProgSeq = 0;

  function vfWebgl1Erzwungen() {
    if (typeof VF !== 'undefined' && VF && VF.webgl1Erzwingen) return true;
    try { return localStorage.getItem(VF_WEBGL1_STORE) === '1'; } catch (e) { return false; }
  }
  function vfGlIst2(gl) { return !!(gl && gl.__gl2); }
  function vfGl2HwSchatten(gl) { return !!(gl && gl.__gl2 && !gl.__gl2KeinHwSchatten); }
  function vfGl2UboAktiv(gl) { return !!(gl && gl.__gl2 && gl.__lichtUbo); }
  function vfGl2ProgId(p) { return p ? (p.__gl2Id || (p.__gl2Id = ++vfGl2ProgSeq)) : 0; }

  // Ermittelt die hoechste gemeinsame MSAA-Stufe (<= maxWanted) fuer Farb- und Tiefenpuffer.
  function vfGl2MsaaSamples(gl, colorFmt, maxWanted) {
    if (!vfGlIst2(gl) || typeof gl.getInternalformatParameter !== 'function') return 0;
    try {
      const lim = Math.max(0, maxWanted || 4);
      const maxDev = gl.getParameter(gl.MAX_SAMPLES) || 0;
      const cap = Math.min(lim, maxDev);
      if (cap < 2) return 0;
      const cList = gl.getInternalformatParameter(gl.RENDERBUFFER, colorFmt, gl.SAMPLES);
      const dList = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, gl.SAMPLES);
      if (!cList || !cList.length || !dList || !dList.length) return 0;
      const dSet = new Set(Array.from(dList));
      let best = 0;
      for (let i = 0; i < cList.length; i++) {
        const s = cList[i] | 0;
        if (s >= 2 && s <= cap && s > best && dSet.has(s)) best = s;
      }
      return best;
    } catch (e) {
      return 0;
    }
  }

  // Prueft OVR_multiview2 / OCULUS_multiview fuer VR-Single-Pass-Stereo.
  function vfGl2MvExt(gl) {
    if (!vfGlIst2(gl)) return null;
    if (typeof VF !== 'undefined' && VF && VF.vrKeinMultiview) return null;
    try {
      const oculus = gl.getExtension('OCULUS_multiview') || null;
      const ext = gl.getExtension('OVR_multiview2') || oculus;
      if (!ext || typeof ext.framebufferTextureMultiviewOVR !== 'function') return null;
      const maxViews = ext.MAX_VIEWS_OVR ? (gl.getParameter(ext.MAX_VIEWS_OVR) || 2) : 2;
      if (maxViews < 2) return null;
      return { ext, oculus, maxViews };
    } catch (e) {
      return null;
    }
  }

  function vfGl2LeerSchattenBauen(gl) {
    try {
      const altTex = gl.getParameter(gl.TEXTURE_BINDING_2D);
      const altFb = gl.getParameter(gl.FRAMEBUFFER_BINDING);
      const altVp = gl.getParameter(gl.VIEWPORT);
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, 1, 1, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
        gl.viewport(0, 0, 1, 1);
        gl.clearDepth(1);
        gl.clear(gl.DEPTH_BUFFER_BIT);
      } else {
        gl.__gl2KeinHwSchatten = true;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, altFb || null);
      if (altVp) gl.viewport(altVp[0], altVp[1], altVp[2], altVp[3]);
      gl.deleteFramebuffer(fb);
      gl.bindTexture(gl.TEXTURE_2D, altTex || null);
      if (gl.__gl2KeinHwSchatten) { gl.deleteTexture(tex); return null; }
      return tex;
    } catch (e) {
      gl.__gl2KeinHwSchatten = true;
      return null;
    }
  }
  function vfGl2LeerSchatten(gl) { return vfGl2HwSchatten(gl) ? (gl.__gl2LeerSchatten || null) : null; }

  function vfGl2Init(gl) {
    if (!gl || gl.__gl2Init) return gl;
    const ist2 = (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext)
      || (typeof gl.createVertexArray === 'function' && typeof gl.bindBufferBase === 'function');
    gl.__gl2Init = true;
    gl.__gl2 = !!ist2;
    if (!ist2) return gl;

    // WebGL-1-Erweiterungen transparent auf WebGL-2-Kernfunktionen abbilden.
    const origExt = gl.getExtension.bind(gl);
    const instShim = {
      vertexAttribDivisorANGLE: (i, d) => gl.vertexAttribDivisor(i, d),
      drawArraysInstancedANGLE: (m, f, c, p) => gl.drawArraysInstanced(m, f, c, p),
      drawElementsInstancedANGLE: (m, c, t, o, p) => gl.drawElementsInstanced(m, c, t, o, p),
    };
    const hfShim = { HALF_FLOAT_OES: gl.HALF_FLOAT };
    const depthShim = { UNSIGNED_INT_24_8_WEBGL: gl.UNSIGNED_INT_24_8 };
    const derivShim = { FRAGMENT_SHADER_DERIVATIVE_HINT_OES: gl.FRAGMENT_SHADER_DERIVATIVE_HINT };
    const emptyShim = {};
    let timerShim = undefined;

    gl.getExtension = (name) => {
      if (name === 'ANGLE_instanced_arrays') return instShim;
      if (name === 'OES_element_index_uint') return emptyShim;
      if (name === 'WEBGL_depth_texture' || name === 'WEBKIT_WEBGL_depth_texture') return depthShim;
      if (name === 'OES_texture_half_float') return hfShim;
      if (name === 'OES_texture_half_float_linear') return emptyShim;
      if (name === 'EXT_color_buffer_half_float') return origExt('EXT_color_buffer_float') || origExt('EXT_color_buffer_half_float');
      if (name === 'EXT_shader_texture_lod') return emptyShim;
      if (name === 'OES_standard_derivatives') return derivShim;
      if (name === 'EXT_disjoint_timer_query') {
        if (timerShim === undefined) {
          const q2 = origExt('EXT_disjoint_timer_query_webgl2');
          timerShim = q2 ? {
            TIME_ELAPSED_EXT: q2.TIME_ELAPSED_EXT,
            GPU_DISJOINT_EXT: q2.GPU_DISJOINT_EXT,
            QUERY_RESULT_EXT: gl.QUERY_RESULT,
            QUERY_RESULT_AVAILABLE_EXT: gl.QUERY_RESULT_AVAILABLE,
            createQueryEXT: () => gl.createQuery(),
            deleteQueryEXT: (q) => gl.deleteQuery(q),
            beginQueryEXT: (target, q) => gl.beginQuery(target, q),
            endQueryEXT: (target) => gl.endQuery(target),
            getQueryObjectEXT: (q, pname) => gl.getQueryParameter(q, pname),
          } : null;
        }
        return timerShim;
      }
      return origExt(name);
    };

    // Globaler Licht-/Dunst-/Wetter-/HDR-Uniform-Buffer (std140, 7 x vec4 = 112 Byte, Binding 0).
    try {
      const buf = gl.createBuffer();
      const d = new Float32Array(28);
      gl.bindBuffer(gl.UNIFORM_BUFFER, buf);
      gl.bufferData(gl.UNIFORM_BUFFER, d.byteLength, gl.DYNAMIC_DRAW);
      gl.bindBufferBase(gl.UNIFORM_BUFFER, VF_GL2_UBO_BINDING, buf);
      gl.bindBuffer(gl.UNIFORM_BUFFER, null);
      gl.__lichtUbo = { buf, d, last: new Array(28).fill(NaN), hdrBuf: new Float32Array(1), dirty: true };
    } catch (e) {
      gl.__lichtUbo = null;
    }

    // 1x1 DEPTH_COMPONENT24-Ersatztextur fuer unbenutzte sampler2DShadow-Einheiten (ANGLE D3D11).
    gl.__gl2LeerSchatten = vfGl2LeerSchattenBauen(gl);
    gl.__gl2Stats = { uboUploads: 0, vaoCreated: 0, shaders300: 0, shadersMv: 0, msaaResolves: 0, mvFrames: 0 };
    return gl;
  }

  // v2.1.50 (Leistung): sicherer WebGL-Zustandscache fuer WebGL 2 und WebGL 1 (elidiert doppelte State-/Textur-/Programmwechsel
  // und beantwortet gl.isEnabled() in O(1) ohne synchronen Treiberzugriff; setzt sich bei Context-Loss/Delete sauber zurueck).
  function vfGlStateCache(gl) {
    if (!gl || gl.__glState) return gl;
    const origUse = gl.useProgram.bind(gl);
    const origEn = gl.enable.bind(gl);
    const origDis = gl.disable.bind(gl);
    const origIsEn = gl.isEnabled.bind(gl);
    const origAct = gl.activeTexture.bind(gl);
    const origBindTex = gl.bindTexture.bind(gl);
    const origDelTex = gl.deleteTexture.bind(gl);
    const origDelProg = gl.deleteProgram.bind(gl);
    const origDepthMask = gl.depthMask.bind(gl);
    const origColorMask = gl.colorMask.bind(gl);
    const origCull = gl.cullFace.bind(gl);
    const origDepthFunc = gl.depthFunc.bind(gl);
    const origBlendFunc = gl.blendFunc.bind(gl);
    const origBlendSep = gl.blendFuncSeparate.bind(gl);
    const origBindVao = typeof gl.bindVertexArray === 'function' ? gl.bindVertexArray.bind(gl) : null;
    const origDelVao = typeof gl.deleteVertexArray === 'function' ? gl.deleteVertexArray.bind(gl) : null;

    const T0 = gl.TEXTURE0, T2D = gl.TEXTURE_2D, TCUBE = gl.TEXTURE_CUBE_MAP;
    const C_BLEND = gl.BLEND, C_DEPTH = gl.DEPTH_TEST, C_CULL = gl.CULL_FACE;
    const C_SCISSOR = gl.SCISSOR_TEST, C_POLY = gl.POLYGON_OFFSET_FILL, C_A2C = gl.SAMPLE_ALPHA_TO_COVERAGE;
    const caps = Object.create(null);
    const tex2d = new Array(16);
    const texCube = new Array(16);
    const st = {
      prog: undefined, unit: -1, dm: undefined, df: undefined, cf: undefined,
      cm0: undefined, cm1: undefined, cm2: undefined, cm3: undefined,
      bsr: undefined, bdr: undefined, bsa: undefined, bda: undefined,
      vao: undefined,
    };
    const reset = () => {
      st.prog = undefined; st.unit = -1; st.dm = undefined; st.df = undefined; st.cf = undefined;
      st.cm0 = st.cm1 = st.cm2 = st.cm3 = undefined;
      st.bsr = st.bdr = st.bsa = st.bda = undefined;
      st.vao = undefined;
      caps[C_BLEND] = false; caps[C_DEPTH] = false; caps[C_CULL] = false;
      caps[C_SCISSOR] = false; caps[C_POLY] = false; caps[C_A2C] = false;
      for (let i = 0; i < 16; i++) { tex2d[i] = undefined; texCube[i] = undefined; }
      gl.__progSwitchSeq = ((gl.__progSwitchSeq || 0) + 1) | 0;
    };
    reset();
    // Initialen Zustand der 6 Flags einmalig uebernehmen, falls bereits vor dem Cache geaendert.
    try {
      caps[C_BLEND] = origIsEn(C_BLEND); caps[C_DEPTH] = origIsEn(C_DEPTH); caps[C_CULL] = origIsEn(C_CULL);
      caps[C_SCISSOR] = origIsEn(C_SCISSOR); caps[C_POLY] = origIsEn(C_POLY); caps[C_A2C] = origIsEn(C_A2C);
    } catch (e) { /* egal */ }

    gl.useProgram = (p) => {
      if (st.prog === p) return;
      st.prog = p;
      gl.__progSwitchSeq = ((gl.__progSwitchSeq || 0) + 1) | 0;
      origUse(p);
    };
    gl.enable = (c) => {
      if (c === C_BLEND || c === C_DEPTH || c === C_CULL || c === C_SCISSOR || c === C_POLY || c === C_A2C) {
        if (caps[c] === true) return;
        caps[c] = true;
      }
      origEn(c);
    };
    gl.disable = (c) => {
      if (c === C_BLEND || c === C_DEPTH || c === C_CULL || c === C_SCISSOR || c === C_POLY || c === C_A2C) {
        if (caps[c] === false) return;
        caps[c] = false;
      }
      origDis(c);
    };
    gl.isEnabled = (c) => {
      if (c === C_BLEND || c === C_DEPTH || c === C_CULL || c === C_SCISSOR || c === C_POLY || c === C_A2C) return !!caps[c];
      return origIsEn(c);
    };
    gl.activeTexture = (u) => {
      const idx = u - T0;
      if (idx >= 0 && idx < 16) {
        if (st.unit === idx) return;
        st.unit = idx;
      } else {
        st.unit = -1;
      }
      origAct(u);
    };
    gl.bindTexture = (t, tx) => {
      const u = st.unit < 0 ? 0 : st.unit;
      if (u >= 0 && u < 16) {
        if (t === T2D) {
          if (tex2d[u] === tx) return;
          tex2d[u] = tx;
        } else if (t === TCUBE) {
          if (texCube[u] === tx) return;
          texCube[u] = tx;
        }
      }
      origBindTex(t, tx);
    };
    gl.deleteTexture = (tx) => {
      if (tx) {
        for (let i = 0; i < 16; i++) {
          if (tex2d[i] === tx) tex2d[i] = undefined;
          if (texCube[i] === tx) texCube[i] = undefined;
        }
      }
      origDelTex(tx);
    };
    gl.deleteProgram = (p) => {
      if (p && st.prog === p) { st.prog = undefined; gl.__progSwitchSeq = ((gl.__progSwitchSeq || 0) + 1) | 0; }
      origDelProg(p);
    };
    gl.depthMask = (m) => { const b = !!m; if (st.dm === b) return; st.dm = b; origDepthMask(b); };
    gl.colorMask = (r, g, b, a) => {
      const b0 = !!r, b1 = !!g, b2 = !!b, b3 = !!a;
      if (st.cm0 === b0 && st.cm1 === b1 && st.cm2 === b2 && st.cm3 === b3) return;
      st.cm0 = b0; st.cm1 = b1; st.cm2 = b2; st.cm3 = b3;
      origColorMask(b0, b1, b2, b3);
    };
    gl.cullFace = (m) => { if (st.cf === m) return; st.cf = m; origCull(m); };
    gl.depthFunc = (f) => { if (st.df === f) return; st.df = f; origDepthFunc(f); };
    gl.blendFunc = (s, d) => {
      if (st.bsr === s && st.bdr === d && st.bsa === s && st.bda === d) return;
      st.bsr = s; st.bdr = d; st.bsa = s; st.bda = d;
      origBlendFunc(s, d);
    };
    gl.blendFuncSeparate = (sr, dr, sa, da) => {
      if (st.bsr === sr && st.bdr === dr && st.bsa === sa && st.bda === da) return;
      st.bsr = sr; st.bdr = dr; st.bsa = sa; st.bda = da;
      origBlendSep(sr, dr, sa, da);
    };
    if (origBindVao) {
      gl.bindVertexArray = (v) => {
        const nv = v || null;
        if (st.vao === nv) return;
        st.vao = nv;
        origBindVao(nv);
      };
      gl.deleteVertexArray = (v) => {
        if (v && st.vao === v) st.vao = undefined;
        origDelVao(v);
      };
    }
    gl.__glState = st;
    gl.__glStateReset = reset;
    if (gl.canvas && typeof gl.canvas.addEventListener === 'function') {
      gl.canvas.addEventListener('webglcontextrestored', reset);
    }
    return gl;
  }

  function vfGlHolen(cv, opts) {
    let gl = null;
    if (!vfWebgl1Erzwungen()) {
      try { gl = cv.getContext('webgl2', opts); } catch (e) { gl = null; }
    }
    if (gl) return vfGlStateCache(vfGl2Init(gl));
    try { gl = cv.getContext('webgl', opts); } catch (e) { gl = null; }
    if (!gl) { try { gl = cv.getContext('experimental-webgl', opts); } catch (e) { gl = null; } }
    return gl ? vfGlStateCache(gl) : gl;
  }

  // ---- Globaler Licht-, Dunst- & Wetter-UBO (VfLichtUbo, std140, 7 x vec4) ----
  function vfGl2LichtUboGlsl(gl) {
    if (!vfGl2UboAktiv(gl)) return '';
    return '\nlayout(std140) uniform VfLichtUbo {\n'
      + '  highp vec4 uSonF_;\n'
      + '  highp vec4 uHimF_;\n'
      + '  highp vec4 uHorF_;\n'
      + '  highp vec4 uZenF_;\n'
      + '  highp vec4 uDunF_;\n'
      + '  highp vec4 uSonD_;\n'
      + '  highp vec4 uWett_;\n'
      + '};\n'
      + '#define sonF (uSonF_.xyz)\n'
      + '#define dunstK (uSonF_.w)\n'
      + '#define himF (uHimF_.xyz)\n'
      + '#define hdrAus_ (uHimF_.w)\n'
      + '#define horF (uHorF_.xyz)\n'
      + '#define uZeitG (uHorF_.w)\n'
      + '#define zenF (uZenF_.xyz)\n'
      + '#define uNassG (uZenF_.w)\n'
      + '#define dunF (uDunF_.xyz)\n'
      + '#define uWolkeG (uDunF_.w)\n'
      + '#define SONNE (uSonD_.xyz)\n'
      + '#define uNebelH (uSonD_.w)\n'
      + '#define uBlitz (uWett_.x)\n'
      + '#define uWind (uWett_.y)\n'
      + '#define uBodenH (uWett_.z)\n'
      + '#define uCine (uWett_.w)\n';
  }
  function vfGl2UboBind(gl, prog) {
    if (!vfGlIst2(gl) || !prog) return;
    if (gl.__lichtUbo) {
      const idx = gl.getUniformBlockIndex(prog, 'VfLichtUbo');
      if (idx !== gl.INVALID_INDEX && idx !== 0xffffffff) {
        gl.uniformBlockBinding(prog, idx, VF_GL2_UBO_BINDING);
      }
    }
    if (gl.__mvUbo) {
      const idxMv = gl.getUniformBlockIndex(prog, 'VfVrMvUbo');
      if (idxMv !== gl.INVALID_INDEX && idxMv !== 0xffffffff) {
        gl.uniformBlockBinding(prog, idxMv, VF_GL2_MV_UBO_BINDING);
      }
    }
  }

  // ---- VR-Multiview-UBO (VfVrMvUbo, std140, Binding 1, 104 Floats = 416 Byte) ----
  const VF_GL2_MV_UBO_GLSL = 'layout(std140) uniform VfVrMvUbo {\n'
    + '  highp mat4 uMvPv_[2];\n'
    + '  highp mat4 uMvHud_[2];\n'
    + '  highp vec4 uMvAuge_[2];\n'
    + '  highp vec4 uMvFwd_[2];\n'
    + '  highp vec4 uMvRight_[2];\n'
    + '  highp vec4 uMvUp_[2];\n'
    + '  highp vec4 uMvHalb_[2];\n'
    + '};\n';

  function vfGl2MvUboInit(gl) {
    if (!vfGlIst2(gl)) return null;
    if (gl.__mvUbo) return gl.__mvUbo;
    try {
      const buf = gl.createBuffer();
      const d = new Float32Array(104);
      gl.bindBuffer(gl.UNIFORM_BUFFER, buf);
      gl.bufferData(gl.UNIFORM_BUFFER, d.byteLength, gl.DYNAMIC_DRAW);
      gl.bindBufferBase(gl.UNIFORM_BUFFER, VF_GL2_MV_UBO_BINDING, buf);
      gl.bindBuffer(gl.UNIFORM_BUFFER, null);
      gl.__mvUbo = { buf, d };
      return gl.__mvUbo;
    } catch (e) {
      gl.__mvUbo = null;
      return null;
    }
  }
  function vfGl2MvUboSet(gl, pv0, pv1, hud0, hud1, aug0, aug1, fwd0, fwd1, right0, right1, up0, up1, halb0, halb1) {
    const U = gl && gl.__mvUbo;
    if (!U) return;
    const d = U.d;
    for (let i = 0; i < 16; i++) {
      d[i] = pv0[i]; d[16 + i] = pv1[i];
      d[32 + i] = hud0[i]; d[48 + i] = hud1[i];
    }
    d[64] = aug0[0]; d[65] = aug0[1]; d[66] = aug0[2]; d[67] = 1;
    d[68] = aug1[0]; d[69] = aug1[1]; d[70] = aug1[2]; d[71] = 1;
    d[72] = fwd0[0]; d[73] = fwd0[1]; d[74] = fwd0[2]; d[75] = 0;
    d[76] = fwd1[0]; d[77] = fwd1[1]; d[78] = fwd1[2]; d[79] = 0;
    d[80] = right0[0]; d[81] = right0[1]; d[82] = right0[2]; d[83] = 0;
    d[84] = right1[0]; d[85] = right1[1]; d[86] = right1[2]; d[87] = 0;
    d[88] = up0[0]; d[89] = up0[1]; d[90] = up0[2]; d[91] = 0;
    d[92] = up1[0]; d[93] = up1[1]; d[94] = up1[2]; d[95] = 0;
    d[96] = halb0[0]; d[97] = halb0[1]; d[98] = 0; d[99] = 0;
    d[100] = halb1[0]; d[101] = halb1[1]; d[102] = 0; d[103] = 0;
    gl.bindBuffer(gl.UNIFORM_BUFFER, U.buf);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, d);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    if (gl.__gl2Stats) gl.__gl2Stats.uboUploads++;
  }
  function vfGl2MvUboWeg(gl) {
    if (!gl || !gl.__mvUbo) return;
    try { if (!gl.isContextLost() && gl.__mvUbo.buf) gl.deleteBuffer(gl.__mvUbo.buf); } catch (e) { /* egal */ }
    gl.__mvUbo = null;
  }
  function vfGl2UboSetLicht(gl, L, dunstK, ext) {
    const U = gl && gl.__lichtUbo;
    if (!U || !L) return;
    const d = U.d, p = U.last;
    const dk = dunstK || 0;
    const s = L.s, h = L.h, hz = L.hz, z = L.z, du = L.d;
    const sd = (ext && ext.sd) || [0.350880, 0.902262, 0.250628];
    const zt = ext ? ext.zeit : 0, ns = ext ? ext.nass : 0, wk = ext ? ext.wolke : 0, nh = ext ? ext.nebelH : 0;
    const bl = ext ? ext.blitz : 0, wn = ext ? ext.wind : 1, bh = ext ? ext.bodenH : 2, cn = ext ? ext.cine : 0;
    if (!U.dirty
      && p[0] === s[0] && p[1] === s[1] && p[2] === s[2] && p[3] === dk
      && p[4] === h[0] && p[5] === h[1] && p[6] === h[2]
      && p[8] === hz[0] && p[9] === hz[1] && p[10] === hz[2] && p[11] === zt
      && p[12] === z[0] && p[13] === z[1] && p[14] === z[2] && p[15] === ns
      && p[16] === du[0] && p[17] === du[1] && p[18] === du[2] && p[19] === wk
      && p[20] === sd[0] && p[21] === sd[1] && p[22] === sd[2] && p[23] === nh
      && p[24] === bl && p[25] === wn && p[26] === bh && p[27] === cn) return;
    p[0] = d[0] = s[0]; p[1] = d[1] = s[1]; p[2] = d[2] = s[2]; p[3] = d[3] = dk;
    p[4] = d[4] = h[0]; p[5] = d[5] = h[1]; p[6] = d[6] = h[2];
    p[8] = d[8] = hz[0]; p[9] = d[9] = hz[1]; p[10] = d[10] = hz[2]; p[11] = d[11] = zt;
    p[12] = d[12] = z[0]; p[13] = d[13] = z[1]; p[14] = d[14] = z[2]; p[15] = d[15] = ns;
    p[16] = d[16] = du[0]; p[17] = d[17] = du[1]; p[18] = d[18] = du[2]; p[19] = d[19] = wk;
    p[20] = d[20] = sd[0]; p[21] = d[21] = sd[1]; p[22] = d[22] = sd[2]; p[23] = d[23] = nh;
    p[24] = d[24] = bl; p[25] = d[25] = wn; p[26] = d[26] = bh; p[27] = d[27] = cn;
    U.dirty = false;
    gl.bindBuffer(gl.UNIFORM_BUFFER, U.buf);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, d);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    if (gl.__gl2Stats) gl.__gl2Stats.uboUploads++;
  }
  function vfGl2UboSetHdr(gl, an) {
    const U = gl && gl.__lichtUbo;
    if (!U) return;
    const v = an ? 1 : 0;
    if (!U.dirty && U.last[7] === v) return;
    U.last[7] = U.d[7] = v;
    if (U.dirty) return;
    U.hdrBuf[0] = v;
    gl.bindBuffer(gl.UNIFORM_BUFFER, U.buf);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 28, U.hdrBuf);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    if (gl.__gl2Stats) gl.__gl2Stats.uboUploads++;
  }

  // ---- GLSL ES 1.00 -> #version 300 es ----
  function vfGlsl300(gl, typ, src) {
    if (!vfGlIst2(gl)) return src;
    let s = String(src);
    if (/^\s*#version\s+300\s+es\b/.test(s)) return s.replace(/^\s+/, '');
    s = s.replace(/\/\*ROH\*\//g, '');
    s = s.replace(/^[ \t]*#extension\s+GL_(?:OES_standard_derivatives|EXT_shader_texture_lod)\s*:\s*\w+[^\n]*/gm, '');
    s = s.replace(/#ifdef\s+GL_OES_standard_derivatives\b/g, '#if 1');
    s = s.replace(/#ifdef\s+GL_EXT_shader_texture_lod\b/g, '#if 1');
    if (typ === gl.VERTEX_SHADER) {
      s = s.replace(/\battribute\s+/g, 'in ').replace(/\bvarying\s+/g, 'out ');
    } else {
      s = s.replace(/\bvarying\s+/g, 'in ');
    }
    s = s.replace(/\btexture2DLodEXT\s*\(/g, 'textureLod(')
      .replace(/\btextureCubeLodEXT\s*\(/g, 'textureLod(')
      .replace(/\btexture2DProj\s*\(/g, 'textureProj(')
      .replace(/\btexture2D\s*\(/g, 'texture(')
      .replace(/\btextureCube\s*\(/g, 'texture(');
    let kopf = '#version 300 es\n';
    if (gl.__mvCompile && typ === gl.VERTEX_SHADER) {
      kopf += '#extension GL_OVR_multiview2 : require\nlayout(num_views = 2) in;\n';
      let brauchtUbo = false;
      const matExpr = gl.__mvHud ? 'uMvHud_[gl_ViewID_OVR]' : 'uMvPv_[gl_ViewID_OVR]';
      if (/\buniform\s+mat4\s+m\s*;/.test(s)) {
        s = s.replace(/\buniform\s+mat4\s+m\s*;/, '\n#define m (' + matExpr + ')\n');
        brauchtUbo = true;
      }
      if (!gl.__mvHud && /\buniform\s+mat4\s+pv\s*;/.test(s)) {
        s = s.replace(/\buniform\s+mat4\s+pv\s*;/, '\n#define pv (uMvPv_[gl_ViewID_OVR])\n');
        brauchtUbo = true;
      }
      if (/\buniform\s+vec3\s+auge\s*;/.test(s)) {
        s = s.replace(/\buniform\s+vec3\s+auge\s*;/, '\n#define auge (uMvAuge_[gl_ViewID_OVR].xyz)\n');
        brauchtUbo = true;
      }
      if (/\buniform\s+vec3\s+aug\s*;/.test(s)) {
        s = s.replace(/\buniform\s+vec3\s+aug\s*;/, '\n#define aug (uMvAuge_[gl_ViewID_OVR].xyz)\n');
        brauchtUbo = true;
      }
      if (/\buniform\s+vec3\s+right\s*;/.test(s) && /\buniform\s+vec3\s+up\s*;/.test(s)
          && /\buniform\s+vec3\s+fwd\s*;/.test(s) && /\buniform\s+vec2\s+halb\s*;/.test(s)) {
        s = s.replace(/\buniform\s+vec3\s+right\s*;/, '\n#define right (uMvRight_[gl_ViewID_OVR].xyz)\n')
          .replace(/\buniform\s+vec3\s+up\s*;/, '\n#define up (uMvUp_[gl_ViewID_OVR].xyz)\n')
          .replace(/\buniform\s+vec3\s+fwd\s*;/, '\n#define fwd (uMvFwd_[gl_ViewID_OVR].xyz)\n')
          .replace(/\buniform\s+vec2\s+halb\s*;/, '\n#define halb (uMvHalb_[gl_ViewID_OVR].xy)\n');
        brauchtUbo = true;
      }
      if (brauchtUbo) kopf += VF_GL2_MV_UBO_GLSL;
      if (gl.__gl2Stats) gl.__gl2Stats.shadersMv++;
    }
    if (typ === gl.FRAGMENT_SHADER && /\bgl_FragColor\b/.test(s)) {
      s = s.replace(/\bgl_FragColor\b/g, 'vfFragOut_');
      kopf += 'layout(location = 0) out highp vec4 vfFragOut_;\n';
    }
    if (gl.__gl2Stats) gl.__gl2Stats.shaders300++;
    return kopf + s;
  }

  // ---- VAO-Cache ohne Zustandslecks (immer mit vfGl2VaoEnde abschliessen!) ----
  function vfGl2VaoHolen(gl, owner, key, setupFn) {
    if (!vfGlIst2(gl) || !owner) return null;
    let map = owner.__vaos;
    if (!map || owner.__vaosGl !== gl) { map = owner.__vaos = new Map(); owner.__vaosGl = gl; }
    let vao = map.get(key);
    if (vao) { gl.bindVertexArray(vao); return vao; }
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    setupFn();
    map.set(key, vao);
    if (gl.__gl2Stats) gl.__gl2Stats.vaoCreated++;
    return vao;
  }
  function vfGl2VaoEnde(gl) {
    if (vfGlIst2(gl)) gl.bindVertexArray(null);
  }
  function vfGl2VaoWeg(gl, owner) {
    if (!vfGlIst2(gl) || !owner || !owner.__vaos) return;
    if (owner.__vaosGl === gl && !gl.isContextLost()) {
      owner.__vaos.forEach((vao) => gl.deleteVertexArray(vao));
    }
    owner.__vaos = null;
  }
