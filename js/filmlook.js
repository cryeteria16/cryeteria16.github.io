// The film itself (26 Dec 2026): how his own roll sees colour, drawn by the graphics chip. Used by js/filmcam.js.
// Measured, not guessed: the lab scans of his Kleve roll against his phone's photos of the same town in the same weeks.
// TONE: what the phone calls n (0-255), the film calls m. CHROMA: how strong each colour is on film next to the phone.
// GREY: which way a plain grey leans on film, from black to white. GRAIN: how rough each brightness is at scan size.
const TONE = [[0, 9], [4, 12], [11, 18], [21, 27], [33, 43], [45, 61], [58, 75], [71, 90], [82, 104], [94, 120], [108, 140], [123, 160], [141, 179], [156, 197], [168, 210], [177, 218], [189, 230], [199, 241], [212, 248], [227, 251], [255, 253]];
const CHROMA = [.85, .76, .72, .65, .42, .4, .4, .48, .49, .56, .63, .78]; // at 15, 45, 75 ... 345 degrees
const GREY = [[-.0032, .0022], [-.0048, .0041], [-.0056, .0028], [-.0076, .003], [-.0076, .0036], [-.0068, .0043], [-.004, .0044], [.0008, .0058], [.006, .0054], [.0048, .0028], [.0016, .0017]];
const GRAIN = [2, 4.9, 6.2, 7.9, 8.9, 8.6, 8.1, 5.8, 4.2, 1.3];
export const LONG = 3000; // the lab's scans are 3000 across
export const FILMS = {
  kleve: { name: 'Kleve', about: 'Your roll, as the lab scanned it' },
  haze: { name: 'Kleve haze', about: 'The end of the roll: soft, lifted blacks', lift: 46, chroma: .86 },
  mono: { name: 'Black and white', about: 'The same grain and tones, no colour', mono: true, grain: 1.15 },
};

const toLin = (v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
const toCode = (v) => (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055);
const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
function tone(v) { // 0-255 in and out
  let i = 1; while (i < TONE.length - 1 && TONE[i][0] < v) i++;
  const [x0, y0] = TONE[i - 1]; const [x1, y1] = TONE[i]; return y0 + (y1 - y0) * (v - x0) / (x1 - x0);
}
/** One colour (0 to 1, as on screen) as this film shows it. */
export function develop(r, g, b, film) {
  const f = FILMS[film] || FILMS.kleve; r = toLin(r); g = toLin(g); b = toLin(b);
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
  const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  const L0 = .2104542553 * l + .793617785 * m - .0040720468 * s;
  let A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s; let B = .0259040371 * l + .7827717662 * m - .808675766 * s;
  let v = tone(toCode(clamp(L0 ** 3)) * 255);
  if (f.lift) v = f.lift + v * (1 - f.lift / 255) * .985;
  if (f.mono) v = clamp(v / 255 + .055 * Math.sin((v / 255 - .5) * 2 * Math.PI)) * 255;
  const L = Math.cbrt(toLin(v / 255));
  if (f.mono) A = B = 0;
  else {
    const h = (((Math.atan2(B, A) * 180 / Math.PI) + 360 - 15) % 360) / 30; const i = Math.floor(h); const t = h - i;
    const c = clamp((Math.hypot(A, B) - .05) / .11); // soft colours are muted, strong ones stay: the red bridge and the yellow sign on his roll
    const k = (CHROMA[i % 12] * (1 - t) + CHROMA[(i + 1) % 12] * t) * (f.chroma || 1) * (1 + .36 * c * c * (3 - 2 * c));
    const p = Math.min(9.999, L * 10); const j = Math.floor(p); const u = p - j; const lean = f.lift ? .8 : 1;
    A = A * k + (GREY[j][0] * (1 - u) + GREY[j + 1][0] * u) * lean; B = B * k + (GREY[j][1] * (1 - u) + GREY[j + 1][1] * u) * lean;
  }
  const l2 = (L + .3963377774 * A + .2158037573 * B) ** 3; const m2 = (L - .1055613458 * A - .0638541728 * B) ** 3; const s2 = (L - .0894841775 * A - 1.291485548 * B) ** 3;
  return [4.0767416621 * l2 - 3.3077115913 * m2 + .2309699292 * s2, -1.2684380046 * l2 + 2.6097574011 * m2 - .3413193965 * s2, -.0041960863 * l2 - .7034186147 * m2 + 1.707614701 * s2].map((x) => clamp(toCode(clamp(x))));
}

const N = 33;
function table(film) {
  const d = new Uint8Array(N * N * N * 4); let i = 0;
  for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) { const c = develop(r / (N - 1), g / (N - 1), b / (N - 1), film); d[i++] = Math.round(c[0] * 255); d[i++] = Math.round(c[1] * 255); d[i++] = Math.round(c[2] * 255); d[i++] = 255; }
  return d;
}
// Grain: noise whose neighbours are a little alike (0.4 at one pixel, almost nothing at two), as in the scans; red and green nearly together
const G = 1024;
function grainMap() {
  const layer = () => {
    const a = new Float32Array(G * G); for (let i = 0; i < a.length; i++) a[i] = Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
    const o = new Float32Array(G * G); const k = .21; const w = 1 / (1 + 2 * k * k);
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) o[y * G + x] = a[y * G + x] + k * (a[y * G + ((x + 1) & (G - 1))] + a[y * G + ((x + G - 1) & (G - 1))]);
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) a[y * G + x] = w * (o[y * G + x] + k * (o[((y + 1) & (G - 1)) * G + x] + o[((y + G - 1) & (G - 1)) * G + x]));
    return a;
  };
  const one = layer(); const two = layer(); const d = new Uint8Array(G * G * 4);
  for (let i = 0; i < one.length; i++) { d[i * 4] = clamp(.5 + one[i] / 8) * 255; d[i * 4 + 1] = clamp(.5 + two[i] / 8) * 255; d[i * 4 + 3] = 255; }
  return d;
}
let grainData = null; const tables = {};

const VERT = `#version 300 es
in vec2 p; out vec2 v; void main() { v = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
const HEAD = `#version 300 es
precision highp float; precision highp sampler3D; in vec2 v; out vec4 o;
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
vec3 code(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
`;
// the bright parts, small, for the glow around lamps and windows
const BRIGHT = `${HEAD}uniform sampler2D src; uniform vec4 crop; uniform float gain;
void main() { vec3 c = lin(texture(src, crop.xy + vec2(v.x, 1. - v.y) * crop.zw).rgb) * gain; float y = max(c.r, max(c.g, c.b)); o = vec4(c * smoothstep(.75, 1., y), 1.); }`;
const BLUR = `${HEAD}uniform sampler2D src; uniform vec2 step_;
void main() { vec3 c = texture(src, v).rgb * .227; float w[4] = float[](.195, .122, .054, .016); for (int i = 0; i < 4; i++) { vec2 d = step_ * float(i + 1); c += (texture(src, v + d).rgb + texture(src, v - d).rgb) * w[i]; } o = vec4(c, 1.); }`;
const MAIN = `${HEAD}uniform sampler2D src, glow, grain; uniform sampler3D film; uniform vec4 crop; uniform vec2 texel, size, seed; uniform float gain, rough, amount[10], leak, leakSeed; uniform vec2 leakDir;
float n1(float x) { return fract(sin(x * 127.1 + leakSeed * 311.7) * 43758.5453); }
float wave(float x) { float i = floor(x), f = fract(x); return mix(n1(i), n1(i + 1.), f * f * (3. - 2. * f)); }
vec3 screen(vec3 a, vec3 b) { return 1. - (1. - a) * (1. - b); }
void main() {
  vec2 uv = crop.xy + vec2(v.x, 1. - v.y) * crop.zw;
  vec3 c = lin(texture(src, uv).rgb) * .6;
  c += (lin(texture(src, uv + vec2(texel.x, 0.)).rgb) + lin(texture(src, uv - vec2(texel.x, 0.)).rgb) + lin(texture(src, uv + vec2(0., texel.y)).rgb) + lin(texture(src, uv - vec2(0., texel.y)).rgb)) * .1; // a scan is softer than a phone
  c *= gain; c += texture(glow, v).rgb * vec3(.13, .065, .03);
  c = clamp(code(c), 0., 1.);
  c = texture(film, c * (32. / 33.) + .5 / 33.).rgb;
  if (leak > .5) { // light on the film, as on frames 2 and 15 of the roll
    float along = leakDir.x * (v.x - .5) + leakDir.y * (v.y - .5) + .5; float across = abs(leakDir.x) > .5 ? v.y : v.x;
    if (leak < 1.5) { float reach = .55 + .5 * wave(across * 2.3); float a = pow(clamp(1. - along / reach, 0., 1.), 1.7) * .95; c = screen(c, vec3(.92, .40, .20) * a); }
    else { float e = .075 + .02 * wave(across * 3.); float x = along / e; vec3 band = mix(vec3(1., .98, .85), vec3(1., .92, .06), smoothstep(.25, .85, x)); band = mix(band, vec3(.87, .62, .15), smoothstep(.85, 1.05, x)); c = screen(c, band * (1. - smoothstep(.95, 1.18, x))); }
  }
  float y = clamp(dot(c, vec3(.2126, .7152, .0722)), 0., .999) * 10. - .5; int i = int(clamp(floor(y), 0., 8.)); float s = mix(amount[i], amount[i + 1], clamp(y - float(i), 0., 1.));
  vec2 g = texture(grain, v * size / ${G}. + seed).rg - .5;
  o = vec4(clamp(c + (g.r * 8. + vec3(.12, 0., -.12) * g.g * 8.) * s * rough / 255., 0., 1.), 1.);
}`;

/** Draws a picture or a camera on `canvas` as film. draw(source, { w, h, crop: [x, y, w, h] (0 to 1), film, ev, leak, rough }) */
export function lab(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const program = (frag) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(x) || 'shader'); gl.attachShader(p, x); }
    gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); const at = {}; return { p, u: (n) => (at[n] ??= gl.getUniformLocation(p, n)) };
  };
  let P = null; let tex = null; let loaded = ''; let small = null;
  const texture = (unit, wrap, kind = gl.TEXTURE_2D) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(kind, k, v); return t; };
  function make() {
    P = { bright: program(BRIGHT), blur: program(BLUR), main: program(MAIN) }; loaded = ''; small = null;
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    tex = { src: texture(0, gl.CLAMP_TO_EDGE), grain: texture(1, gl.REPEAT), film: texture(2, gl.CLAMP_TO_EDGE, gl.TEXTURE_3D) };
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, G, G, 0, gl.RGBA, gl.UNSIGNED_BYTE, grainData ||= grainMap());
  }
  make();
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault()); canvas.addEventListener('webglcontextrestored', make);
  function glowSize(w, h) {
    if (small && small.w === w && small.h === h) return;
    small?.t.forEach((t) => gl.deleteTexture(t)); small?.f.forEach((f) => gl.deleteFramebuffer(f)); small = { w, h, t: [], f: [] };
    for (let i = 0; i < 2; i++) { const t = texture(3 + i, gl.CLAMP_TO_EDGE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); small.t.push(t); small.f.push(f); }
  }
  const pass = (to, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  return {
    draw(source, { w, h, crop = [0, 0, 1, 1], film = 'kleve', ev = 0, leak = 0, side = 1, rough = 1 }) {
      if (gl.isContextLost()) return false;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      const sw = source.videoWidth || source.width; const sh = source.videoHeight || source.height; if (!sw || !sh) return false;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex.src); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      if (loaded !== film) { gl.activeTexture(gl.TEXTURE2); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, N, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, tables[film] ||= table(film)); loaded = film; }
      const k = 256 / Math.max(w, h); glowSize(Math.max(8, Math.round(w * k)), Math.max(8, Math.round(h * k)));
      const gain = 2 ** ev; let q = P.bright; gl.useProgram(q.p); gl.uniform1i(q.u('src'), 0); gl.uniform4f(q.u('crop'), ...crop); gl.uniform1f(q.u('gain'), gain); pass(small.f[0], small.w, small.h);
      q = P.blur; gl.useProgram(q.p); gl.uniform1i(q.u('src'), 3); gl.uniform2f(q.u('step_'), 1.3 / small.w, 0); pass(small.f[1], small.w, small.h);
      gl.uniform1i(q.u('src'), 4); gl.uniform2f(q.u('step_'), 0, 1.3 / small.h); pass(small.f[0], small.w, small.h);
      q = P.main; gl.useProgram(q.p); gl.uniform1i(q.u('src'), 0); gl.uniform1i(q.u('grain'), 1); gl.uniform1i(q.u('film'), 2); gl.uniform1i(q.u('glow'), 3);
      gl.uniform4f(q.u('crop'), ...crop); gl.uniform1f(q.u('gain'), gain); gl.uniform2f(q.u('size'), w, h); gl.uniform2f(q.u('texel'), Math.max(crop[2] / w, 1 / sw), Math.max(crop[3] / h, 1 / sh));
      gl.uniform2f(q.u('seed'), Math.random(), Math.random()); gl.uniform1f(q.u('rough'), rough * (FILMS[film]?.grain || 1)); gl.uniform1fv(q.u('amount'), GRAIN);
      gl.uniform1f(q.u('leak'), leak); gl.uniform1f(q.u('leakSeed'), Math.random()); gl.uniform2f(q.u('leakDir'), w >= h ? side : 0, w >= h ? 0 : side);
      pass(null, w, h); return true;
    },
    end() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
