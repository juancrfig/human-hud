const NOISE = `
float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    v += a * vnoise(p);
    p = m * p * 2.07;
    a *= 0.5;
  }
  return v;
}
float heightAt(vec2 c, vec2 drift) {
  vec2 p = c * 0.04 + drift;
  float roll = fbm(p);
  float ridge = fbm(p * 0.48 + 8.7);
  float lift = smoothstep(0.72, 0.9, fbm(p * 0.7 + 19.4));
  return roll * 0.68 + ridge * 0.2 + lift * 0.22;
}
`;

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUv;
uniform mat4 uView;
uniform mat4 uProj;
uniform vec2 uDrift;
uniform float uCell;
uniform float uGap;
uniform float uBase;
uniform float uAmp;
uniform int uCols;
uniform int uRows;
out vec3 vWorld;
out vec3 vN;
out vec2 vUv;
out float vAO;
out float vH;
out float vTop;
out vec2 vCell;
${NOISE}
void main() {
  int col = gl_InstanceID % uCols;
  int row = gl_InstanceID / uCols;
  vec2 cell = vec2(float(col) - float(uCols) * 0.5, float(row) - float(uRows) * 0.5);
  float n = heightAt(cell, uDrift);
  float thick = max(uBase + n * uAmp, uBase * 0.42);
  float span = 1.0 - uGap;
  float inset = uGap * 0.5;
  vec3 world;
  world.x = (cell.x + inset + aPos.x * span) * uCell;
  world.z = (cell.y + inset + aPos.z * span) * uCell;
  world.y = aPos.y * thick;
  vec3 nor = normalize(vec3(aNormal.x / (uCell * span), aNormal.y / max(thick, 0.001), aNormal.z / (uCell * span)));
  float isTop = step(0.55, aNormal.y);
  vec2 e = vec2(
    smoothstep(0.09, 0.0, aUv.x) - smoothstep(0.09, 0.0, 1.0 - aUv.x),
    smoothstep(0.09, 0.0, aUv.y) - smoothstep(0.09, 0.0, 1.0 - aUv.y)
  );
  nor = normalize(nor + vec3(e.x, 0.0, e.y) * isTop * 1.25);
  float ao = mix(0.62, 1.0, smoothstep(0.0, 0.55, n));
  ao *= exp(-max(heightAt(cell + vec2(-1.0, 0.0), uDrift) - n, 0.0) * 3.1);
  ao *= exp(-max(heightAt(cell + vec2( 1.0, 0.0), uDrift) - n, 0.0) * 3.1);
  ao *= exp(-max(heightAt(cell + vec2( 0.0,-1.0), uDrift) - n, 0.0) * 3.1);
  ao *= exp(-max(heightAt(cell + vec2( 0.0, 1.0), uDrift) - n, 0.0) * 3.1);
  vWorld = world; vN = nor; vUv = aUv; vAO = ao; vH = n; vTop = isTop; vCell = cell;
  gl_Position = uProj * uView * vec4(world, 1.0);
}
`;

const FRAG = `#version 300 es
precision highp float;
in vec3 vWorld; in vec3 vN; in vec2 vUv; in float vAO; in float vH; in float vTop; in vec2 vCell;
uniform vec3 uCamPos; uniform vec3 uLightDir;
uniform vec3 uBg; uniform vec3 uTile; uniform vec3 uSky; uniform vec3 uGnd; uniform vec3 uLightCol;
uniform float uSpec; uniform float uVar; uniform float uSide; uniform float uFogNear; uniform float uFogFar;
out vec4 frag;
float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
vec3 aces(vec3 x) {
  const float a=2.51, b=0.03, c=2.43, d=0.59, e=0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(uCamPos - vWorld);
  vec3 L = normalize(uLightDir);
  vec3 L2 = normalize(vec3(0.42, 0.48, -0.38));
  vec3 H = normalize(L + V);
  float hv = hash21(vCell);
  vec3 albedo = uTile * (1.0 - uVar * 0.5 + uVar * hv);
  albedo *= mix(uSide, 1.0, vTop);
  float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
  albedo *= 0.86 + 0.14 * smoothstep(0.0, 0.05, edge);
  float wrap = 0.12;
  float ndl = max(dot(N, L) * (1.0 - wrap) + wrap, 0.0);
  float ndl2 = max(dot(N, L2), 0.0);
  vec3 hemi = mix(uGnd, uSky, N.y * 0.5 + 0.5);
  float spec = pow(max(dot(N, H), 0.0), 28.0) * uSpec * ndl;
  vec3 color = albedo * (hemi * 0.46 + uLightCol * ndl * 0.78 + uLightCol * ndl2 * 0.16);
  color += uLightCol * spec;
  color *= vAO;
  color *= 0.92 + 0.1 * smoothstep(0.0, 0.7, vH);
  float fog = smoothstep(uFogNear, uFogFar, length(uCamPos - vWorld));
  color = mix(color, uBg, fog);
  color = aces(color * 1.04);
  color += (hash21(gl_FragCoord.xy * 0.73) - 0.5) * 0.018;
  frag = vec4(color, 1.0);
}
`;

const GND_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uView; uniform mat4 uProj; uniform float uExtent;
out vec3 vWorld;
void main() {
  vWorld = vec3(aPos.x * uExtent, 0.0, aPos.z * uExtent);
  gl_Position = uProj * uView * vec4(vWorld, 1.0);
}
`;

const GND_FRAG = `#version 300 es
precision highp float;
in vec3 vWorld;
uniform vec3 uCamPos; uniform vec3 uBg; uniform vec3 uGnd;
uniform float uCell; uniform float uGap; uniform float uFogNear; uniform float uFogFar;
out vec4 frag;
void main() {
  vec2 f = fract(vWorld.xz / uCell);
  float gx = min(f.x, 1.0 - f.x);
  float gz = min(f.y, 1.0 - f.y);
  float wall = min(gx, gz);
  float contact = mix(0.28, 1.0, smoothstep(0.0, uGap * 0.55, wall));
  vec3 color = uGnd * contact;
  float fog = smoothstep(uFogNear, uFogFar, length(uCamPos - vWorld));
  color = mix(color, uBg, fog);
  frag = vec4(color, 1.0);
}
`;

const PAL = {
  dark: {
    bg: [0.043, 0.047, 0.055],
    tile: [0.168, 0.176, 0.184],
    sky: [0.22, 0.23, 0.245],
    gnd: [0.028, 0.030, 0.034],
    light: [1.00, 0.97, 0.92],
    spec: 0.07, vari: 0.055, side: 0.86,
    fogNear: 16.0, fogFar: 28.0,
  },
  light: {
    bg: [0.953, 0.941, 0.910],
    tile: [0.965, 0.942, 0.888],
    sky: [1.0, 0.99, 0.96],
    gnd: [0.88, 0.84, 0.76],
    light: [1.0, 0.97, 0.90],
    spec: 0.07, vari: 0.035, side: 0.97,
    fogNear: 16.5, fogFar: 29.0,
  },
};

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(s) || "shader compile");
  }
  return s;
}
function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(p) || "program link");
  }
  return p;
}
function loc(gl, p) {
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const name = gl.getActiveUniform(p, i).name;
    u[name] = gl.getUniformLocation(p, name);
  }
  return u;
}

function lookAt(out, eye, center, up) {
  let zx = eye[0]-center[0], zy = eye[1]-center[1], zz = eye[2]-center[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx/=len; zy/=len; zz/=len;
  let xx = up[1]*zz - up[2]*zy, xy = up[2]*zx - up[0]*zz, xz = up[0]*zy - up[1]*zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx/=len; xy/=len; xz/=len;
  const yx = zy*xz - zz*xy, yy = zz*xx - zx*xz, yz = zx*xy - zy*xx;
  out[0]=xx; out[4]=xy; out[8]=xz; out[12]=-(xx*eye[0]+xy*eye[1]+xz*eye[2]);
  out[1]=yx; out[5]=yy; out[9]=yz; out[13]=-(yx*eye[0]+yy*eye[1]+yz*eye[2]);
  out[2]=zx; out[6]=zy; out[10]=zz; out[14]=-(zx*eye[0]+zy*eye[1]+zz*eye[2]);
  out[3]=0; out[7]=0; out[11]=0; out[15]=1;
  return out;
}
function perspective(out, fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  const nf = 1 / (near - far);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

function boxMesh() {
  const pos = [], nrm = [], uv = [], idx = [];
  function face(a,b,c,d, nx,ny,nz) {
    const base = pos.length / 3;
    for (const v of [a,b,c,d]) { pos.push(v[0], v[1], v[2]); nrm.push(nx,ny,nz); }
    uv.push(0,0, 1,0, 1,1, 0,1);
    idx.push(base, base+1, base+2, base, base+2, base+3);
  }
  face([0,1,0],[1,1,0],[1,1,1],[0,1,1], 0,1,0);
  face([1,0,0],[1,0,1],[1,1,1],[1,1,0], 1,0,0);
  face([0,0,0],[0,1,0],[0,1,1],[0,0,1], -1,0,0);
  face([0,0,1],[0,1,1],[1,1,1],[1,0,1], 0,0,1);
  face([0,0,0],[1,0,0],[1,1,0],[0,1,0], 0,0,-1);
  return {
    pos: new Float32Array(pos),
    nrm: new Float32Array(nrm),
    uv: new Float32Array(uv),
    idx: new Uint16Array(idx),
  };
}

export function initMesh(canvas) {
  const gl = canvas.getContext("webgl2", {
    antialias: true, alpha: false, depth: true, premultipliedAlpha: false,
    powerPreference: "high-performance",
  });
  if (!gl) return { setScheme() {} };

  const tileProg = program(gl, VERT, FRAG);
  const gndProg = program(gl, GND_VERT, GND_FRAG);
  const tileU = loc(gl, tileProg);
  const gndU = loc(gl, gndProg);

  const box = boxMesh();
  const tileVao = gl.createVertexArray();
  gl.bindVertexArray(tileVao);
  const pbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pbo);
  gl.bufferData(gl.ARRAY_BUFFER, box.pos, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  const nbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, nbo);
  gl.bufferData(gl.ARRAY_BUFFER, box.nrm, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
  const ubo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ubo);
  gl.bufferData(gl.ARRAY_BUFFER, box.uv, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
  const ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, box.idx, gl.STATIC_DRAW);

  const gndVao = gl.createVertexArray();
  gl.bindVertexArray(gndVao);
  const gbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, gbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    -1,0,-1,  1,0,-1,  1,0,1,  -1,0,-1,  1,0,1,  -1,0,1,
  ]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

  const COLS = 70, ROWS = 70;
  const CELL = 0.68, GAP = 0.086, BASE = 0.038, AMP = 0.17;
  const view = new Float32Array(16);
  const proj = new Float32Array(16);
  let scheme = "dark";
  let reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let mx = 0, my = 0, tx = 0, ty = 0;
  let raf = 0;
  const t0 = performance.now();

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(innerWidth * dpr));
    const h = Math.max(1, Math.round(innerHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w; canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
  }

  function setScheme(name) { scheme = name === "light" ? "light" : "dark"; }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    resize();
    const pal = PAL[scheme];
    const t = reduced ? 0 : (now - t0) * 0.001;
    mx += (tx - mx) * 0.045;
    my += (ty - my) * 0.045;

    const yaw = 0.26 + Math.sin(t * 0.021) * 0.045;
    const orbit = 4.55;
    const eye = [
      Math.sin(yaw) * orbit + mx * 1.05,
      11.8 + Math.cos(t * 0.027) * 0.08 - my * 0.16,
      Math.cos(yaw) * orbit + my * 0.5,
    ];
    const target = [mx * 0.22, 0.02, -0.2];
    lookAt(view, eye, target, [0,1,0]);
    perspective(proj, 48 * Math.PI / 180, canvas.width / canvas.height, 0.2, 56);
    const drift = reduced ? [0, 0] : [t * 0.016, t * 0.01];
    const az = -0.72 + Math.sin(t * 0.016) * 0.08;
    const light = [Math.sin(az) * 0.82, 0.48, Math.cos(az) * 0.46];
    const len = Math.hypot(light[0], light[1], light[2]) || 1;
    light[0]/=len; light[1]/=len; light[2]/=len;

    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(pal.bg[0], pal.bg[1], pal.bg[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(gndProg);
    gl.uniformMatrix4fv(gndU.uView, false, view);
    gl.uniformMatrix4fv(gndU.uProj, false, proj);
    gl.uniform3fv(gndU.uCamPos, eye);
    gl.uniform3fv(gndU.uBg, pal.bg);
    gl.uniform3fv(gndU.uGnd, pal.gnd);
    gl.uniform1f(gndU.uCell, CELL);
    gl.uniform1f(gndU.uGap, GAP);
    gl.uniform1f(gndU.uFogNear, pal.fogNear);
    gl.uniform1f(gndU.uFogFar, pal.fogFar);
    gl.uniform1f(gndU.uExtent, 32);
    gl.bindVertexArray(gndVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    gl.useProgram(tileProg);
    gl.uniformMatrix4fv(tileU.uView, false, view);
    gl.uniformMatrix4fv(tileU.uProj, false, proj);
    gl.uniform2fv(tileU.uDrift, drift);
    gl.uniform1f(tileU.uCell, CELL);
    gl.uniform1f(tileU.uGap, GAP);
    gl.uniform1f(tileU.uBase, BASE);
    gl.uniform1f(tileU.uAmp, AMP);
    gl.uniform1i(tileU.uCols, COLS);
    gl.uniform1i(tileU.uRows, ROWS);
    gl.uniform3fv(tileU.uCamPos, eye);
    gl.uniform3fv(tileU.uLightDir, light);
    gl.uniform3fv(tileU.uBg, pal.bg);
    gl.uniform3fv(tileU.uTile, pal.tile);
    gl.uniform3fv(tileU.uSky, pal.sky);
    gl.uniform3fv(tileU.uGnd, pal.gnd);
    gl.uniform3fv(tileU.uLightCol, pal.light);
    gl.uniform1f(tileU.uSpec, pal.spec);
    gl.uniform1f(tileU.uVar, pal.vari);
    gl.uniform1f(tileU.uSide, pal.side);
    gl.uniform1f(tileU.uFogNear, pal.fogNear);
    gl.uniform1f(tileU.uFogFar, pal.fogFar);
    gl.bindVertexArray(tileVao);
    gl.drawElementsInstanced(gl.TRIANGLES, box.idx.length, gl.UNSIGNED_SHORT, 0, COLS * ROWS);
  }

  window.addEventListener("pointermove", (e) => {
    tx = (e.clientX / innerWidth) * 2 - 1;
    ty = (e.clientY / innerHeight) * 2 - 1;
  });
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", (e) => { reduced = e.matches; });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
    else if (!raf) raf = requestAnimationFrame(frame);
  });

  raf = requestAnimationFrame(frame);
  return { setScheme };
}
