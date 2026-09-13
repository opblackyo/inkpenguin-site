// The paper's absorption map is stationary: ink advances through it, rather
// than stretching a pre-painted blot. CPU contact and GPU pixels share it.
export const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
export const easeInk = progress => 1 - Math.pow(1 - clamp(progress), 1.8);
const SIZE = 128;
let paper;
const smooth = x => { const t = clamp(x); return t * t * (3 - 2 * t); };

export function prepareInk() {
  if (paper) return paper;
  const hash = (x, y) => {
    let n = Math.imul(x + 71, 374761393) ^ Math.imul(y + 19, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const noise = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = smooth(x - ix), fy = smooth(y - iy);
    const a = hash(ix, iy) * (1 - fx) + hash(ix + 1, iy) * fx;
    const b = hash(ix, iy + 1) * (1 - fx) + hash(ix + 1, iy + 1) * fx;
    return a * (1 - fy) + b * fy;
  };
  paper = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    let value = 0, weight = 0.57;
    for (let octave = 0; octave < 4; octave++) {
      value += noise(x / SIZE * 8 * 2 ** octave + 17, y / SIZE * 8 * 2 ** octave + 9) * weight;
      weight *= 0.5;
    }
    const i = (y * SIZE + x) * 4;
    paper[i] = Math.round(clamp(value) * 255);
    paper[i + 1] = Math.round(hash(x, y) * 255);
    paper[i + 3] = 255;
  }
  return paper;
}

function sample(u, v) {
  const pixels = prepareInk();
  const x = clamp(u * SIZE - 0.5, 0, SIZE - 1);
  const y = clamp(v * SIZE - 0.5, 0, SIZE - 1);
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const at = (a, b) => pixels[(Math.min(b, SIZE - 1) * SIZE + Math.min(a, SIZE - 1)) * 4] / 255;
  return (at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy)
    + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy;
}

export function createInkField(width, height, origin = { x: width / 2, y: height / 2 }) {
  const scale = Math.min(width, height);
  const feather = scale * 0.055;
  const distance = (x, y) => {
    const radial = Math.hypot(x - origin.x, y - origin.y);
    const u = x / width, v = y / height;
    const broad = sample(u * 0.83 + 0.07, v * 0.83 + 0.09);
    const fine = sample(u * 0.91 + 0.03, 0.97 - v * 0.91);
    return radial + ((broad - 0.5) * 0.20 + (fine - 0.5) * 0.045) * scale * smooth(radial / (scale * 0.15));
  };
  // Conservative bound includes every pixel, not just the four corners.
  const reach = Math.max(...[[0, 0], [width, 0], [0, height], [width, height]]
    .map(([x, y]) => Math.hypot(x - origin.x, y - origin.y))) + scale * 0.15;
  const radius = progress => -feather + (reach + feather) * easeInk(progress);
  const rays = Array.from({ length: 160 }, (_, i) => {
    const angle = i / 160 * Math.PI * 2;
    return { x: Math.cos(angle), y: Math.sin(angle) };
  });
  const points = size => rays.map(ray => {
    let lo = 0, hi = Math.max(0, size) + scale * 0.15;
    for (let i = 0; i < 13; i++) {
      const mid = (lo + hi) / 2;
      if (distance(origin.x + ray.x * mid, origin.y + ray.y * mid) < size) lo = mid;
      else hi = mid;
    }
    const r = size <= 0 ? 0 : (lo + hi) / 2;
    return { x: origin.x + ray.x * r, y: origin.y + ray.y * r };
  });
  return { width, height, origin, scale, feather, reach, distance, radius, points,
    coverage(x, y, progress) {
      if (progress <= 0) return 0;
      return smooth((radius(progress) - distance(x, y) + feather) / (feather * 1.3));
    },
  };
}

// One context/program/texture for the lifetime of the page; no idle RAF loop.
export function createInkRenderer(canvas) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false,
    stencil: false, premultipliedAlpha: true, powerPreference: 'low-power' });
  if (!gl) return null;
  const shaders = [];
  let program;
  try {
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      shaders.push(shader);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error('Ink shader unavailable');
      return shader;
    };
    program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, `attribute vec2 position;
      void main(){gl_Position=vec4(position,0.,1.);}`));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, `precision highp float;
      uniform sampler2D paper;
      uniform vec2 resolution;
      uniform vec2 viewport;
      uniform float radius;
      uniform float direction;
      void main(){
        vec2 uv=vec2(gl_FragCoord.x/resolution.x,1.-gl_FragCoord.y/resolution.y);
        float scale=min(viewport.x,viewport.y);
        float radial=length((uv-.5)*viewport);
        vec2 grain=texture2D(paper,uv*.83+vec2(.07,.09)).rg;
        float broad=grain.r;
        float fine=texture2D(paper,vec2(uv.x*.91+.03,.97-uv.y*.91)).r;
        float d=radial+((broad-.5)*.20+(fine-.5)*.045)*scale*smoothstep(0.,scale*.15,radial);
        float edge=radius-d;
        float feather=scale*.055;
        float core=smoothstep(-feather*.12,feather*.30,edge);
        float wet=smoothstep(-feather,feather*.18,edge)*(1.-core);
        float alpha=core+wet*(.20+.40*broad+.16*grain.g);
        vec3 ink=mix(vec3(19.,17.,16.)/255.,vec3(.32,.29,.25),wet*.65);
        vec3 white=mix(vec3(244.,239.,228.)/255.,vec3(.72,.68,.60),wet*.23);
        vec3 pigment=mix(ink,white,direction);
        // An opaque old-to-new background keeps the live page interactive while
        // its real theme is already committed. Cleanup cannot reveal old colors.
        vec3 previous=mix(vec3(244.,239.,228.)/255.,vec3(19.,17.,16.)/255.,direction);
        gl_FragColor=vec4(mix(previous,pigment,alpha),1.);
      }`));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Ink program unavailable');
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SIZE, SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, prepareInk());
    const uniforms = Object.fromEntries(['resolution', 'viewport', 'radius', 'direction']
      .map(name => [name, gl.getUniformLocation(program, name)]));
    return { gl,
      draw(field, progress, target) {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
        gl.uniform2f(uniforms.viewport, field.width, field.height);
        gl.uniform1f(uniforms.radius, field.radius(progress));
        gl.uniform1f(uniforms.direction, target === 'light' ? 1 : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  } catch {
    if (program) gl.deleteProgram(program);
    return null;
  } finally {
    shaders.forEach(shader => gl.deleteShader(shader));
  }
}
