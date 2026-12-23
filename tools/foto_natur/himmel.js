// Wolkenhimmel fuer die Ultra-Grafik, gerechnet (keine fremden Dateien): Volumenwolken nach Schneider (2015) und Hillaire (2016),
// Licht aus der Sonnenrichtung des Spiels. Laeuft in WebGL2 im kopflosen Browser (himmel.py).
// Rundbild: u = Richtung atan(x, z) / 2 pi, v = Wurzel(Hoehe / 90 Grad), unten = Horizont. Ausgabe: r Wurzel Sonnenanteil, g Durchsicht, b Himmelsanteil.
'use strict';
const cv = document.createElement('canvas'); cv.width = cv.height = 64;
const gl = cv.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
gl.getExtension('EXT_color_buffer_float');
function prog(fs) {
  const p = gl.createProgram(), vs = 'out vec2 uv; void main(){ vec2 a = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); uv = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }';
  for (const [t, q] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(t); gl.shaderSource(s, '#version 300 es\nprecision highp float; precision highp sampler2D; precision highp sampler3D; precision highp int;\n' + q); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}
const U = (p, n) => gl.getUniformLocation(p, n);
const RAUSCH = 'uvec3 pcg(uvec3 v){ v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }'
  + 'vec3 h33(vec3 p){ uvec3 q = pcg(uvec3(ivec3(p) + 4096)); return vec3(q) * (1.0 / 4294967295.0); }'
  + 'float worley(vec3 u, float f){ u *= f; vec3 i = floor(u), g = fract(u); float m = 9.0; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 o = vec3(x, y, z); vec3 d = o + h33(mod(i + o, f)) - g; m = min(m, dot(d, d)); } return 1.0 - sqrt(m); }'
  + 'float perlin(vec3 u, float f){ u *= f; vec3 i = floor(u), g = fract(u), w = g * g * g * (g * (g * 6.0 - 15.0) + 10.0); float r[8]; for (int k = 0; k < 8; k++) { vec3 o = vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1); r[k] = dot(h33(mod(i + o, f) + 77.0) * 2.0 - 1.0, g - o); }'
  + ' return mix(mix(mix(r[0], r[1], w.x), mix(r[2], r[3], w.x), w.y), mix(mix(r[4], r[5], w.x), mix(r[6], r[7], w.x), w.y), w.z); }'
  + 'float wfbm(vec3 u, float f){ return worley(u, f) * 0.625 + worley(u, f * 2.0) * 0.25 + worley(u, f * 4.0) * 0.125; }'
  + 'float pfbm(vec3 u, float f, int n){ float a = 1.0, s = 0.0, g = 0.0; for (int i = 0; i < n; i++) { s += a * perlin(u, f); g += a; f *= 2.0; a *= 0.55; } return s / g; }'
  + 'float um(float x, float a, float b, float c, float d){ return c + (x - a) / (b - a) * (d - c); }';
function tex3(N, fs) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, t); gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA8, N, N, N);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.REPEAT);
  const p = prog(RAUSCH + 'in vec2 uv; uniform float z; out vec4 o; void main(){ vec3 u = vec3(uv, z);' + fs + ' }'), fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, N, N); gl.useProgram(p);
  for (let i = 0; i < N; i++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, i); gl.uniform1f(U(p, 'z'), (i + 0.5) / N); gl.drawArrays(gl.TRIANGLES, 0, 3); if (i % 8 === 0) gl.finish(); }
  gl.deleteFramebuffer(fb);
  return t;
}
const HIMMEL = RAUSCH + 'in vec2 uv; uniform sampler3D form; uniform sampler3D fein; uniform vec4 fenster; uniform float deck; uniform float dicke; uniform float saat; uniform float cirrus; uniform float dichte; uniform float hoch; out vec4 o;'
  + 'const vec3 S = vec3(0.350995, 0.902557, 0.250710); const float RE = 6371.0, H0 = 1.15;'
  // Einheiten: Kilometer. Wetter: wo Wolken stehen (deck) und wie hoch sie werden.
  // wetter: x = wie weit innen in einer Wolke (0 Rand, 1 Mitte, negativ frei), y = wie hoch sie quillt. Zellen von 2 bis 4 km, in Gruppen.
  + 'vec2 wetter(vec2 p){ vec2 q = p / 48.0 + 0.5; float a = pfbm(vec3(q, 0.37 + saat), 5.0, 4) * 1.6; vec2 v = vec2(pfbm(vec3(q, 0.11 + saat), 40.0, 3), pfbm(vec3(q, 0.83 + saat), 40.0, 3)) * 0.012;'
  + ' float b = worley(vec3(q + v, 0.61 + saat), 13.0), c = worley(vec3(q + v, 0.17 + saat), 27.0); float w = max((b - 0.60) * 2.4, (c - 0.68) * 2.0) + a + (deck - 0.5) * 2.4; return vec2(w, clamp(0.30 + 0.75 * w, 0.22, 1.0)); }'
  + 'float hoehe(vec3 p){ return length(p + vec3(0.0, RE, 0.0)) - RE; }'
  + 'float dichteBei(vec3 p, bool grob){ float h = (hoehe(p) - H0) / dicke; if (h < 0.0 || h > 1.0) return 0.0; vec2 w = wetter(p.xz); if (w.x < -0.55) return 0.0; float t = h / (w.y * hoch);'
  + ' vec4 n = textureLod(form, p / 4.3 + saat, 0.0); float b = (n.g * 0.55 + n.b * 0.30 + n.a * 0.15 - 0.5) * 2.2 + (n.r - 0.75) * 1.2; float s = min(w.x, 0.75) * 1.25 + 0.16 - pow(max(t, 0.0), 1.35) * 0.95 + b * mix(0.42, 0.80, min(t, 1.0));'
  + ' if (s < -0.30) return 0.0; if (!grob) { vec4 f = textureLod(fein, p / 0.62 + n.rgb * 0.06, 0.0), f2 = textureLod(fein, p / 0.17 + 0.37, 0.0); float e = f.r * 0.55 + f.g * 0.30 + f.b * 0.15 - 0.5, e2 = f2.r * 0.6 + f2.g * 0.4 - 0.5; s += (e * 0.75 + e2 * 0.26) * mix(-0.35, 1.0, smoothstep(0.02, 0.20, h)); }'
  + ' return clamp(s * 3.2, 0.0, 1.0) * smoothstep(0.0, 0.05, h) * smoothstep(0.0, 0.03, 1.0 - h); }'
  + 'float hg(float c, float g){ return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5) * 0.0795775; }'
  + 'float zufall(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }'
  + 'void main(){ vec2 q = fenster.xy + uv * fenster.zw; float e = q.y * q.y * 1.5707963, a = q.x * 6.2831853; vec3 r = vec3(sin(a) * cos(e), sin(e), cos(a) * cos(e));'
  // Weg durch die Schicht (Erdkruemmung)
  + ' float b0 = RE * r.y, t0 = -b0 + sqrt(b0 * b0 + (2.0 * RE + H0) * H0), h1 = H0 + dicke, t1 = -b0 + sqrt(b0 * b0 + (2.0 * RE + h1) * h1); t1 = min(t1, t0 + 24.0);'
  + ' float n = mix(420.0, 220.0, smoothstep(0.1, 0.7, r.y)), dt = (t1 - t0) / n, t = t0 + dt * zufall(gl_FragCoord.xy), T = 1.0; float so = 0.0, hi = 0.0; float c = dot(r, S);'
  + ' for (float i = 0.0; i < n; i++, t += dt) { vec3 p = r * t; float d = dichteBei(p, false); if (d > 0.002) { float h = clamp((hoehe(p) - H0) / dicke, 0.0, 1.0), sg = d * dichte;'
  + '   float od = 0.0, s0 = 0.0, ls = 0.022; for (int j = 0; j < 9; j++) { vec3 z = p + S * (s0 + ls * 0.5); od += dichteBei(z, j > 5) * ls; s0 += ls; ls *= 1.55; } od *= dichte;'
  // Mehrfachstreuung in vier Stufen (jede schwaecher gedaempft und runder gestreut)
  + '   float l = 0.0, ka = 1.0, kb = 1.0, kc = 1.0; for (int m = 0; m < 5; m++) { l += kb * exp(-od * ka) * mix(hg(c, 0.62 * kc), hg(c, -0.22 * kc), 0.32); ka *= 0.42; kb *= 0.62; kc *= 0.5; } float pu = 1.0 - 0.55 * exp(-d * 9.0);'
  + '   float am = mix(0.34, 1.0, pow(h, 0.65)) * (0.55 + 0.45 * exp(-d * 3.0)); float dT = exp(-sg * dt); so += T * (1.0 - dT) * l * pu; hi += T * (1.0 - dT) * am; T *= dT; if (T < 0.004) { T = 0.0; break; } } }'
  // Schleierwolken in 9 km Hoehe
  + ' float tc = -b0 + sqrt(b0 * b0 + (2.0 * RE + 9.0) * 9.0); vec2 z = (r * tc).xz; vec2 zz = vec2(z.x * 0.8 + z.y * 0.6, z.y * 0.8 - z.x * 0.6); float w1 = pfbm(vec3(zz * vec2(0.010, 0.026) + 0.5 + 0.03 * pfbm(vec3(zz * 0.02, 0.3), 8.0, 4), 0.71 + saat), 6.0, 7) * 0.5 + 0.5, w2 = pfbm(vec3(zz * vec2(0.004, 0.006), 0.23 + saat), 6.0, 4) * 0.5 + 0.5;'
  + ' float ci = cirrus * smoothstep(0.50, 0.80, w1) * smoothstep(0.42, 0.62, w2) * 0.55; so += T * ci * (hg(c, 0.7) * 0.5 + 0.055) * 1.6; hi += T * ci * 0.5; T *= 1.0 - ci;'
  + ' o = vec4(sqrt(clamp(so * 3.2, 0.0, 1.0)), T, clamp(hi, 0.0, 1.0), 1.0); }';
let FORM3 = null, FEIN3 = null;
window.rechne = async (W, H, o) => {
  const t0 = performance.now();
  if (!FORM3) {
    FORM3 = tex3(128, 'float p = mix(1.0, pfbm(u, 4.0, 7) * 0.5 + 0.5, 0.5); p = abs(p * 2.0 - 1.0); float w = wfbm(u, 4.0); o = vec4(um(p, 0.0, 1.0, w, 1.0), wfbm(u, 4.0), wfbm(u, 8.0), wfbm(u, 16.0));');
    FEIN3 = tex3(64, 'o = vec4(wfbm(u, 2.0), wfbm(u, 4.0), wfbm(u, 8.0), 1.0);');
  }
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, W, H);
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  const p = prog(HIMMEL); gl.useProgram(p); gl.viewport(0, 0, W, H);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, FORM3); gl.uniform1i(U(p, 'form'), 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, FEIN3); gl.uniform1i(U(p, 'fein'), 1);
  gl.uniform4f(U(p, 'fenster'), 0, 0, 1, 1);
  for (const k of ['deck', 'dicke', 'saat', 'cirrus', 'dichte', 'hoch']) gl.uniform1f(U(p, k), o[k]);
  gl.enable(gl.SCISSOR_TEST); const K = o.kachel || 64, px = new Uint8Array(4);
  for (let y = 0; y < H; y += K) for (let x = 0; x < W; x += K) { gl.scissor(x, y, K, K); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
  gl.disable(gl.SCISSOR_TEST);
  const a = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, a);
  let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode.apply(null, a.subarray(i, i + 32768));
  return { d: btoa(s), ms: Math.round(performance.now() - t0), err: gl.getError() };
};
