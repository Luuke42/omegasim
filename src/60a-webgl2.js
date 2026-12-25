  // =========================================================================
  // WebGL 2 Kern, GLSL ES 3.00, UBO, VAO & Hardware-Schatten (v2.0.40)
  // =========================================================================
  // Bevorzugt WebGL 2 fuer alle 3D-Kontexte (Virtuell, AR, VR) mit sauberem
  // WebGL-1-Rueckfall (automatisch oder ueber localStorage omegasim-vf-webgl1=1).
  // Stellt kompatible Erweiterungs-Adapter, GLSL-300-es-Uebersetzung, einen
  // gemeinsamen Licht-/Dunst-UBO (VfLichtUbo, Binding 0), Hardware-Schattenkarten
  // (DEPTH_COMPONENT24 + sampler2DShadow) sowie VAO-Caching ohne Zustandslecks bereit.
  const VF_WEBGL1_STORE = 'omegasim-vf-webgl1';
  const VF_GL2_UBO_BINDING = 0;

  function vfWebgl1Erzwungen() {
    if (typeof VF !== 'undefined' && VF && VF.webgl1Erzwingen) return true;
    try { return localStorage.getItem(VF_WEBGL1_STORE) === '1'; } catch (e) { return false; }
  }
  function vfGlIst2(gl) { return !!(gl && gl.__gl2); }
  function vfGl2HwSchatten(gl) { return !!(gl && gl.__gl2 && !gl.__gl2KeinHwSchatten); }
  function vfGl2UboAktiv(gl) { return !!(gl && gl.__gl2 && gl.__lichtUbo); }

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

    // Globaler Licht-/Dunst-/HDR-Uniform-Buffer (std140, 5 x vec4 = 80 Byte, Binding 0).
    try {
      const buf = gl.createBuffer();
      const d = new Float32Array(20);
      gl.bindBuffer(gl.UNIFORM_BUFFER, buf);
      gl.bufferData(gl.UNIFORM_BUFFER, d.byteLength, gl.DYNAMIC_DRAW);
      gl.bindBufferBase(gl.UNIFORM_BUFFER, VF_GL2_UBO_BINDING, buf);
      gl.bindBuffer(gl.UNIFORM_BUFFER, null);
      gl.__lichtUbo = { buf, d, last: new Array(20).fill(NaN), hdrBuf: new Float32Array(1), dirty: true };
    } catch (e) {
      gl.__lichtUbo = null;
    }

    // 1x1 DEPTH_COMPONENT24-Ersatztextur fuer unbenutzte sampler2DShadow-Einheiten (ANGLE D3D11).
    gl.__gl2LeerSchatten = vfGl2LeerSchattenBauen(gl);
    gl.__gl2Stats = { uboUploads: 0, vaoCreated: 0, shaders300: 0 };
    return gl;
  }

  function vfGlHolen(cv, opts) {
    let gl = null;
    if (!vfWebgl1Erzwungen()) {
      try { gl = cv.getContext('webgl2', opts); } catch (e) { gl = null; }
    }
    if (gl) return vfGl2Init(gl);
    try { gl = cv.getContext('webgl', opts); } catch (e) { gl = null; }
    if (!gl) { try { gl = cv.getContext('experimental-webgl', opts); } catch (e) { gl = null; } }
    return gl;
  }

  // ---- Globaler Licht- & Dunst-UBO (VfLichtUbo, std140) ----
  function vfGl2LichtUboGlsl(gl) {
    if (!vfGl2UboAktiv(gl)) return '';
    return '\nlayout(std140) uniform VfLichtUbo {\n'
      + '  highp vec4 uSonF_;\n'
      + '  highp vec4 uHimF_;\n'
      + '  highp vec4 uHorF_;\n'
      + '  highp vec4 uZenF_;\n'
      + '  highp vec4 uDunF_;\n'
      + '};\n'
      + '#define sonF (uSonF_.xyz)\n'
      + '#define dunstK (uSonF_.w)\n'
      + '#define himF (uHimF_.xyz)\n'
      + '#define hdrAus_ (uHimF_.w)\n'
      + '#define horF (uHorF_.xyz)\n'
      + '#define zenF (uZenF_.xyz)\n'
      + '#define dunF (uDunF_.xyz)\n';
  }
  function vfGl2UboBind(gl, prog) {
    if (!vfGl2UboAktiv(gl) || !prog) return;
    const idx = gl.getUniformBlockIndex(prog, 'VfLichtUbo');
    if (idx !== gl.INVALID_INDEX && idx !== 0xffffffff) {
      gl.uniformBlockBinding(prog, idx, VF_GL2_UBO_BINDING);
    }
  }
  function vfGl2UboSetLicht(gl, L, dunstK) {
    const U = gl && gl.__lichtUbo;
    if (!U || !L) return;
    const d = U.d, p = U.last;
    const dk = dunstK || 0;
    const s = L.s, h = L.h, hz = L.hz, z = L.z, du = L.d;
    if (!U.dirty
      && p[0] === s[0] && p[1] === s[1] && p[2] === s[2] && p[3] === dk
      && p[4] === h[0] && p[5] === h[1] && p[6] === h[2]
      && p[8] === hz[0] && p[9] === hz[1] && p[10] === hz[2]
      && p[12] === z[0] && p[13] === z[1] && p[14] === z[2]
      && p[16] === du[0] && p[17] === du[1] && p[18] === du[2]) return;
    p[0] = d[0] = s[0]; p[1] = d[1] = s[1]; p[2] = d[2] = s[2]; p[3] = d[3] = dk;
    p[4] = d[4] = h[0]; p[5] = d[5] = h[1]; p[6] = d[6] = h[2];
    p[8] = d[8] = hz[0]; p[9] = d[9] = hz[1]; p[10] = d[10] = hz[2];
    p[12] = d[12] = z[0]; p[13] = d[13] = z[1]; p[14] = d[14] = z[2];
    p[16] = d[16] = du[0]; p[17] = d[17] = du[1]; p[18] = d[18] = du[2];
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
