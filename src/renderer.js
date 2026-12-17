import { hz } from "./signal.js";
// One instanced quad per segment. Distance coverage in the fragment shader
// gives rounded ends and a consistent CSS-pixel width across different GPUs.
const vertex = `#version 300 es
layout(location=0) in vec2 pair;
uniform vec2 size;
uniform vec4 view;
uniform float radius;
out vec2 local;
flat out vec2 edge;
void main(){
 vec2 a = vec2((float(gl_InstanceID)-view.x)*view.y,view.z+pair.x*view.w);
 edge=vec2(view.y,(pair.y-pair.x)*view.w);
 vec2 tangent=normalize(edge);
 float along=gl_VertexID>=2?1.0:0.0;
 float side=gl_VertexID%2==0?-1.0:1.0;
 local=edge*along+(radius+1.)*((along*2.-1.)*tangent+side*vec2(-tangent.y,tangent.x));
 gl_Position=vec4((a+local)*2./size-1.,0.,1.);
}`;
const fragment = `#version 300 es
precision highp float;
in vec2 local;
flat in vec2 edge;
uniform float radius;
out vec4 color;
void main(){
 float d=length(local-edge*clamp(dot(local,edge)/dot(edge,edge),0.,1.));
 color=vec4(0.933,0.195,0.264,1.-smoothstep(radius-.6,radius+.6,d));
}`;
function gpu(canvas) {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: false,
    depth: false,
  });
  if (!gl) return;
  const program = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const buffers = Array.from({ length: 6 }, () => gl.createBuffer());
  const loc = (n) => gl.getUniformLocation(program, n);
  const size = loc("size"),
    view = loc("view"),
    radius = loc("radius");
  gl.enableVertexAttribArray(0);
  gl.vertexAttribDivisor(0, 1);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(
    gl.SRC_ALPHA,
    gl.ONE_MINUS_SRC_ALPHA,
    gl.ONE,
    gl.ONE_MINUS_SRC_ALPHA,
  );
  return {
    load(leads) {
      leads.forEach((data, i) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffers[i]);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      });
    },
    begin(w, h, dpr) {
      gl.viewport(0, 0, w, h);
      gl.disable(gl.SCISSOR_TEST);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(size, w, h);
      gl.uniform1f(radius, Math.max(0.77, 0.79 * dpr));
      gl.enable(gl.SCISSOR_TEST);
    },
    row(i, first, count, frac, dx, y, dy, rh) {
      gl.scissor(0, Math.floor(y - rh / 2), canvas.width, Math.ceil(rh));
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[i]);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 4, first * 4);
      gl.uniform4f(view, frac, dx, y, dy);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count - 1);
    },
    destroy() {
      buffers.forEach((b) => gl.deleteBuffer(b));
      gl.deleteProgram(program);
    },
  };
}
function cpu(canvas) {
  const ctx = canvas.getContext("2d");
  let leads;
  return {
    load(data) {
      leads = data;
    },
    begin(w, h, dpr) {
      ctx.clearRect(0, 0, w, h);
      ctx.lineJoin = "round";
      ctx.lineWidth = 1.6 * dpr;
      ctx.strokeStyle = "#ee3244";
    },
    row(i, first, count, frac, dx, y, dy, rh) {
      y = canvas.height - y;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, y - rh / 2, canvas.width, rh);
      ctx.clip();
      ctx.beginPath();
      for (let j = 0; j < count; j++)
        ctx.lineTo((j - frac) * dx, y - leads[i][j + first] * dy);
      ctx.stroke();
      ctx.restore();
    },
    destroy() {},
  };
}
export function mountRenderer(host, draw) {
  const canvas = document.createElement("canvas");
  host.appendChild(canvas);
  let engine;
  function init() {
    try {
      engine = gpu(canvas);
    } catch {
      canvas.remove();
      const replacement = document.createElement("canvas");
      host.appendChild(replacement);
      engine = cpu(replacement);
    }
    if (!engine) engine = cpu(canvas);
  }
  init();
  let last;
  const render = ({ leads, start, span, indices, gain, limit, scale }) => {
    const el = host.firstChild;
    const dpr = Math.min(3, devicePixelRatio || 1);
    const w = Math.round(host.clientWidth * dpr),
      h = Math.round(host.clientHeight * dpr);
    if (!w || !h) return;
    if (el.width !== w || el.height !== h) {
      el.width = w;
      el.height = h;
    }
    if (last !== leads) {
      engine.load(leads);
      last = leads;
    }
    engine.begin(w, h, dpr);
    const f = start * hz,
      first = Math.max(0, Math.floor(f)),
      count = Math.min(Math.ceil(f + span * hz) + 1, limit) - first;
    if (count < 2) return;
    const rh = h / indices.length;
    indices.forEach((i, j) =>
      engine.row(
        i,
        first,
        count,
        f - first,
        w / (hz * span),
        h - rh * (j + 0.5),
        (rh * 0.406 * gain) / scale,
        rh,
      ),
    );
  };
  const observer = new ResizeObserver(() => draw(render));
  observer.observe(host);
  canvas.onwebglcontextlost = (e) => e.preventDefault();
  canvas.onwebglcontextrestored = () => {
    init();
    last = null;
    draw(render);
  };
  return {
    render,
    destroy() {
      observer.disconnect();
      engine.destroy();
      host.replaceChildren();
    },
  };
}
// Use a shared scale across leads. The median of per-second peaks limits
// the effect of isolated motion artifacts on the display range.
export function rangeFor(leads) {
  const peaks = [];
  for (let i = 0; i < leads[0].length; i += hz) {
    let max = 0;
    for (let c = 0; c < 2; c++)
      for (let j = i; j < Math.min(i + hz, leads[c].length); j++)
        max = Math.max(max, Math.abs(leads[c][j]));
    peaks.push(max);
  }
  peaks.sort((a, b) => a - b);
  return Math.max(1, peaks[Math.floor(peaks.length / 2)] || 1);
}
