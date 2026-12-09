// WebGL2 renderer: sky, chunk meshes, translucent water, overlays, particles, held item.
import { Builder, cubeMesh } from './mesher.js';
import { CH } from './worldgen.js';

// ---- tiny column-major mat4 helpers ----
export const M4 = {
  persp(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
  },
  mul(a, b) {
    const o = new Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  },
  rotX(a) { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; },
  rotY(a) { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; },
  rotZ(a) { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; },
  trans(x, y, z) { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]; },
  scale(s) { return [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1]; },
};

const CHUNK_VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aTex; layout(location=2) in vec4 aLight;
uniform mat4 uVP; uniform vec3 uOff; uniform vec2 uOrigin; uniform float uTime;
out vec3 vUV; out vec3 vLight; out float vShade; out float vDist;
void main(){
  vec3 p=aPos+uOff; vec2 w=aPos.xz+uOrigin;
  int fl=int(aLight.w*255.0+0.5);
  if(fl==1){ p.x+=sin(uTime*1.7+w.x*0.9+w.y*0.7)*0.06; p.z+=cos(uTime*1.3+w.x*0.6-w.y*0.8)*0.06; }
  else if(fl==2){ p.y+=sin(uTime*1.4+w.x*0.8+w.y*0.6)*0.04-0.02; }
  gl_Position=uVP*vec4(p,1.0); vDist=length(p);
  vUV=vec3(aTex.xy/16.0,aTex.z); vShade=aTex.w/255.0; vLight=aLight.xyz;
}`;
const CHUNK_FS = `#version 300 es
precision highp float; precision highp sampler2DArray;
uniform sampler2DArray uTex; uniform vec3 uFog; uniform float uFogNear,uFogFar,uAlphaTest; uniform vec3 uSky;
in vec3 vUV; in vec3 vLight; in float vShade; in float vDist; out vec4 o;
float curve(float x){ return x*x*(0.35+0.65*x); }
void main(){
  vec4 t=texture(uTex,vUV); if(t.a<uAlphaTest) discard;
  vec3 l=max(uSky*curve(vLight.x), vec3(1.0,0.84,0.62)*curve(vLight.y)*1.08);
  l=max(l,vec3(0.03,0.032,0.045));
  vec3 c=t.rgb*l*vShade*mix(0.42,1.0,vLight.z);
  o=vec4(mix(c,uFog,smoothstep(uFogNear,uFogFar,vDist)),t.a);
}`;
const SKY_VS = `#version 300 es
out vec2 vP; void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2))*2.0-1.0; vP=p; gl_Position=vec4(p,0.999,1.0); }`;
const SKY_FS = `#version 300 es
precision highp float;
in vec2 vP; out vec4 o;
uniform vec3 uF,uR,uU,uZen,uHor,uSun,uCam; uniform float uTan,uAspect,uSunset,uDay,uTime,uClouds;
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float hash3(vec3 p){ return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
void main(){
  vec3 d=normalize(uF+uR*vP.x*uTan*uAspect+uU*vP.y*uTan);
  float h=d.y;
  vec3 c=mix(uHor,uZen,pow(max(h,0.0),0.5));
  if(h<0.0) c=mix(uHor,uHor*0.55,min(1.0,-h*5.0));
  float sd=dot(d,uSun);
  c=mix(c,vec3(1.0,0.48,0.18),uSunset*pow(max(sd,0.0),4.0)*pow(1.0-abs(h),5.0)*0.85);
  float night=1.0-uDay;
  if(h>0.0 && night>0.05){ vec3 q=floor(d*170.0); c+=step(0.9972,hash3(q))*night*(0.5+0.5*hash3(q+3.0))*smoothstep(0.0,0.2,h); }
  c+=vec3(1.0,0.8,0.5)*pow(max(sd,0.0),90.0)*0.3;
  c=mix(c,vec3(1.0,0.97,0.82),smoothstep(0.9988,0.9992,sd));
  float md=dot(d,-uSun);
  c=mix(c,vec3(0.86,0.9,1.0),smoothstep(0.9992,0.9995,md)*(0.35+0.65*night));
  if(uClouds>0.5 && h>0.015){
    float t=(190.0-uCam.y)/h; vec2 p=uCam.xz+d.xz*t; p.x+=uTime*2.0;
    vec2 cell=floor(p/12.0);
    float n=vnoise(cell*0.07)*0.65+vnoise(cell*0.19+9.0)*0.35;
    float a=smoothstep(0.54,0.58,n)*smoothstep(2600.0,500.0,t);
    vec3 cc=mix(vec3(0.10,0.12,0.2),vec3(1.0),uDay)*(0.9+0.1*hash(cell));
    cc=mix(cc,vec3(1.0,0.62,0.4),uSunset*0.5);
    c=mix(c,cc,a*0.9);
  }
  o=vec4(c,1.0);
}`;
const LINE_VS = `#version 300 es
layout(location=0) in vec3 aPos; uniform mat4 uVP; uniform vec3 uOff; void main(){ gl_Position=uVP*vec4(aPos+uOff,1.0); gl_Position.z-=0.0006*gl_Position.w; }`;
const LINE_FS = `#version 300 es
precision mediump float; uniform vec4 uCol; out vec4 o; void main(){ o=uCol; }`;

const MAX_QUADS = 70000;

export class Renderer {
  constructor(canvas, tiles) {
    this.canvas = canvas;
    const gl = (this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }));
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.chunkP = this.program(CHUNK_VS, CHUNK_FS);
    this.skyP = this.program(SKY_VS, SKY_FS);
    this.lineP = this.program(LINE_VS, LINE_FS);

    // texture array of all tiles
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, tiles.size, tiles.size, tiles.names.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, tiles.pixels);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAX_LEVEL, 2);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    // one shared quad index buffer
    const idx = new Uint32Array(MAX_QUADS * 6);
    for (let i = 0, v = 0; i < idx.length; i += 6, v += 4) { idx[i] = v; idx[i + 1] = v + 1; idx[i + 2] = v + 2; idx[i + 3] = v; idx[i + 4] = v + 2; idx[i + 5] = v + 3; }
    this.ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);

    this.dyn = this.makeMesh();
    this.scratch = new Builder(512);

    // selection wireframe
    const e = 0.002, a = -e, b = 1 + e;
    const P = [[a, a, a], [b, a, a], [b, a, b], [a, a, b], [a, b, a], [b, b, a], [b, b, b], [a, b, b]];
    const E = [0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7];
    this.lineVao = gl.createVertexArray();
    gl.bindVertexArray(this.lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(E.flatMap((i) => P[i])), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.drawn = 0;
  }

  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  }

  makeMesh() {
    const gl = this.gl, vao = gl.createVertexArray(), buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, false, 20, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 20, 16);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bindVertexArray(null);
    return { vao, buf, quads: 0 };
  }
  fill(mesh, builder, usage) {
    const gl = this.gl;
    mesh.quads = Math.min(builder.quads, MAX_QUADS);
    if (!mesh.quads) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
    gl.bufferData(gl.ARRAY_BUFFER, builder.bytes(), usage);
  }

  upload(chunk, A, T) {
    const gl = this.gl;
    if (!chunk.mesh) chunk.mesh = { a: this.makeMesh(), t: this.makeMesh() };
    this.fill(chunk.mesh.a, A, gl.STATIC_DRAW);
    this.fill(chunk.mesh.t, T, gl.STATIC_DRAW);
  }
  free(chunk) {
    const gl = this.gl, m = chunk.mesh;
    if (!m) return;
    for (const k of [m.a, m.t]) { gl.deleteBuffer(k.buf); gl.deleteVertexArray(k.vao); }
    chunk.mesh = null;
  }

  resize() {
    const c = this.canvas, dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(c.clientWidth * dpr), h = Math.floor(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  }

  drawDyn(builder) {
    const gl = this.gl;
    this.fill(this.dyn, builder, gl.DYNAMIC_DRAW);
    if (!this.dyn.quads) return;
    gl.bindVertexArray(this.dyn.vao);
    gl.drawElements(gl.TRIANGLES, this.dyn.quads * 6, gl.UNSIGNED_INT, 0);
  }

  /**
   * scene: { cam:{x,y,z,yaw,pitch,fov}, world, radius, time, sky:{zen,hor,sun,sunset,day,light,fog},
   *          clouds, underwater, sel:{x,y,z,stage}, particles:[], held:{layers|flat,swing,sky,blk,bob} }
   */
  render(s) {
    const gl = this.gl, cam = s.cam;
    this.resize();
    const W = this.canvas.width, H = this.canvas.height, aspect = W / H;
    gl.viewport(0, 0, W, H);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const fovy = (cam.fov * Math.PI) / 180, far = Math.max(96, s.radius * 16 * 1.6);
    const proj = M4.persp(fovy, aspect, 0.06, far + 64);
    const view = M4.mul(M4.rotX(-cam.pitch), M4.rotY(-cam.yaw));
    const vp = M4.mul(proj, view);
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const F = [-sy * cp, sp, -cy * cp], R = [cy, 0, -sy], U = [sy * sp, cp, cy * sp];

    // sky
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    let u = this.skyP.u;
    gl.useProgram(this.skyP.p);
    gl.uniform3fv(u.uF, F); gl.uniform3fv(u.uR, R); gl.uniform3fv(u.uU, U);
    gl.uniform3fv(u.uZen, s.sky.zen); gl.uniform3fv(u.uHor, s.sky.fog); gl.uniform3fv(u.uSun, s.sky.sun);
    gl.uniform3f(u.uCam, cam.x, cam.y, cam.z);
    gl.uniform1f(u.uTan, Math.tan(fovy / 2)); gl.uniform1f(u.uAspect, aspect);
    gl.uniform1f(u.uSunset, s.sky.sunset); gl.uniform1f(u.uDay, s.sky.day); gl.uniform1f(u.uTime, s.time);
    gl.uniform1f(u.uClouds, s.clouds && !s.underwater ? 1 : 0);
    gl.bindVertexArray(null);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // frustum planes (camera-relative)
    const pl = [];
    for (const [r, sg] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1]]) pl.push([vp[3] + sg * vp[r], vp[7] + sg * vp[4 + r], vp[11] + sg * vp[8 + r], vp[15] + sg * vp[12 + r]]);
    const vis = [];
    for (const c of s.world.chunks.values()) {
      if (!c.mesh) continue;
      const x0 = c.cx * 16 - cam.x, z0 = c.cz * 16 - cam.z, y0 = -cam.y;
      let ok = true;
      for (const p of pl) {
        const px = p[0] > 0 ? x0 + 16 : x0, py = p[1] > 0 ? y0 + CH : y0, pz = p[2] > 0 ? z0 + 16 : z0;
        if (p[0] * px + p[1] * py + p[2] * pz + p[3] < 0) { ok = false; break; }
      }
      if (ok) vis.push([c, x0, y0, z0, (x0 + 8) * (x0 + 8) + (z0 + 8) * (z0 + 8)]);
    }
    vis.sort((a, b) => a[4] - b[4]);
    this.drawn = vis.length;

    // terrain
    u = this.chunkP.u;
    gl.useProgram(this.chunkP.p);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.CULL_FACE);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    gl.uniform1i(u.uTex, 0);
    gl.uniformMatrix4fv(u.uVP, false, vp);
    gl.uniform1f(u.uTime, s.time);
    gl.uniform3fv(u.uFog, s.underwater ? s.underwater : s.sky.fog);
    gl.uniform1f(u.uFogNear, s.underwater ? 2 : far * 0.55); gl.uniform1f(u.uFogFar, s.underwater ? 28 : far * 0.98);
    gl.uniform3fv(u.uSky, s.sky.light);
    gl.uniform1f(u.uAlphaTest, 0.5);
    for (const [c, x0, y0, z0] of vis) {
      const m = c.mesh.a;
      if (!m.quads) continue;
      gl.uniform3f(u.uOff, x0, y0, z0); gl.uniform2f(u.uOrigin, (c.cx * 16) % 1024, (c.cz * 16) % 1024);
      gl.bindVertexArray(m.vao);
      gl.drawElements(gl.TRIANGLES, m.quads * 6, gl.UNSIGNED_INT, 0);
    }

    // break overlay + particles
    gl.uniform3f(u.uOff, -cam.x, -cam.y, -cam.z); gl.uniform2f(u.uOrigin, 0, 0);
    const sb = this.scratch;
    if (s.sel && s.sel.stage >= 0) {
      sb.n = 0;
      const L = s.crackLayer + Math.min(5, s.sel.stage);
      cubeMesh(sb, [L, L, L, L, L, L], s.sel.x, s.sel.y, s.sel.z, 1, 255, 255, 0.003);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.uniform1f(u.uAlphaTest, 0.1);
      gl.uniform3f(u.uSky, 1, 1, 1);
      this.drawDyn(sb);
      gl.uniform3fv(u.uSky, s.sky.light);
      gl.depthMask(true); gl.disable(gl.BLEND); gl.uniform1f(u.uAlphaTest, 0.5);
    }
    if (s.particles.length) {
      sb.n = 0;
      for (const p of s.particles) {
        const h = p.size, x = p.x, y = p.y, z = p.z, u0 = p.u, v0 = p.v;
        const c = [[-1, -1, 0, 4], [1, -1, 4, 4], [1, 1, 4, 0], [-1, 1, 0, 0]];
        for (const [a, b, du, dv] of c) sb.v(x + (R[0] * a + U[0] * b) * h, y + (R[1] * a + U[1] * b) * h, z + (R[2] * a + U[2] * b) * h, u0 + du, v0 + dv, p.layer, 230, p.sky, p.blk, 255, 0);
      }
      gl.disable(gl.CULL_FACE);
      this.drawDyn(sb);
    }

    // selection box
    if (s.sel) {
      gl.useProgram(this.lineP.p);
      gl.uniformMatrix4fv(this.lineP.u.uVP, false, vp);
      gl.uniform3f(this.lineP.u.uOff, s.sel.x - cam.x, s.sel.y - cam.y, s.sel.z - cam.z);
      gl.uniform4f(this.lineP.u.uCol, 0.04, 0.05, 0.07, 0.85);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(this.lineVao);
      gl.drawArrays(gl.LINES, 0, 24);
      gl.useProgram(this.chunkP.p);
    }

    // translucent (water, ice) back to front
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.CULL_FACE);
    gl.uniform1f(u.uAlphaTest, 0.01);
    for (let i = vis.length - 1; i >= 0; i--) {
      const [c, x0, y0, z0] = vis[i], m = c.mesh.t;
      if (!m.quads) continue;
      gl.uniform3f(u.uOff, x0, y0, z0); gl.uniform2f(u.uOrigin, (c.cx * 16) % 1024, (c.cz * 16) % 1024);
      gl.bindVertexArray(m.vao);
      gl.drawElements(gl.TRIANGLES, m.quads * 6, gl.UNSIGNED_INT, 0);
    }
    gl.disable(gl.BLEND);

    // held item, drawn in view space over the world
    if (s.held) {
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.CULL_FACE);
      const hd = s.held, sw = Math.sin(hd.swing * Math.PI), sw2 = Math.sin(Math.sqrt(hd.swing) * Math.PI);
      let m = M4.persp((70 * Math.PI) / 180, aspect, 0.05, 10);
      m = M4.mul(m, M4.trans(0.72 - sw2 * 0.28, -0.62 + hd.bob - sw * 0.12 - hd.drop, -1.25 - sw2 * 0.1));
      m = M4.mul(m, M4.rotY(hd.flat ? -0.2 + sw * 0.6 : 0.72 + sw * 0.5));
      m = M4.mul(m, M4.rotX(hd.flat ? -sw2 * 1.1 : 0.1 - sw2 * 0.9));
      if (hd.flat) m = M4.mul(m, M4.rotZ(0.35));
      m = M4.mul(m, M4.scale(hd.flat ? 0.62 : 0.42));
      sb.n = 0;
      if (hd.flat) {
        const l = hd.layers[0];
        for (const [a, b] of [[0, 1], [1, 0]]) {
          sb.v(a - 0.5, -0.5, 0, a * 16, 16, l, 255, hd.sky, hd.blk, 255, 0); sb.v(b - 0.5, -0.5, 0, b * 16, 16, l, 255, hd.sky, hd.blk, 255, 0);
          sb.v(b - 0.5, 0.5, 0, b * 16, 0, l, 255, hd.sky, hd.blk, 255, 0); sb.v(a - 0.5, 0.5, 0, a * 16, 0, l, 255, hd.sky, hd.blk, 255, 0);
        }
      } else cubeMesh(sb, hd.layers, -0.5, -0.5, -0.5, 1, hd.sky, hd.blk);
      gl.uniformMatrix4fv(u.uVP, false, m);
      gl.uniform3f(u.uOff, 0, 0, 0);
      gl.uniform1f(u.uFogNear, 1e6); gl.uniform1f(u.uFogFar, 2e6); gl.uniform1f(u.uAlphaTest, 0.5);
      this.drawDyn(sb);
    }
    gl.bindVertexArray(null);
  }
}
