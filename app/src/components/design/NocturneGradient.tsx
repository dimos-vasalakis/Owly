import { useEffect, useRef } from 'react';

/**
 * Lamplight: the ground behind every PlainPaper screen. A desk at night with
 * one reading lamp, so the white paper is the brightest thing on screen.
 *
 * A full-screen WebGL fragment shader. A near-black ink ramp (ink, slate,
 * desk) is bent by domain-warped value noise so the bands drift like slow
 * smoke. Warm smoke rides the high points near the lamp, and a warm pool of
 * light sits in the upper right, warped by the same field so it breathes. Instead of
 * a hatch, a faint paper-fibre texture (stretched noise at two angles) and
 * per-frame grain make it read as printed paper rather than a CSS gradient.
 *
 * Quiet by design: it pauses when the tab is hidden or the canvas is off
 * screen, renders a single still frame under prefers-reduced-motion, caps the
 * pixel ratio at 1.5, and the CSS fallback (.nocturne-fallback) shows the same
 * palette when WebGL is unavailable. High-contrast mode hides it entirely.
 */
const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';

const FRAG = `precision highp float;
uniform vec2 res;
uniform float time;
uniform float frame;
uniform float dpr;

float rand(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = rand(i);
  float b = rand(i + vec2(1.0, 0.0));
  float c = rand(i + vec2(0.0, 1.0));
  float d = rand(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p, int octaves) {
  float sum = 0.0;
  float amp = 0.5;
  mat2 turn = mat2(0.82, -0.57, 0.57, 0.82);
  for (int i = 0; i < 6; i++) {
    if (i >= octaves) break;
    sum += amp * noise(p);
    p = turn * p * 2.04 + vec2(3.1, 7.7);
    amp *= 0.5;
  }
  return sum;
}

// Ink ramp, top to floor: a desk at night, almost black, with a cool slate
// mid-band so the lamp has something to fall on. No hue saturation: the only
// colour on the page belongs to the evidence (highlighter) and traps (crimson).
vec3 ink(float x) {
  x = clamp(x, 0.0, 1.0) * 6.0;
  vec3 c = vec3(0.020, 0.022, 0.035);                                  // night ink
  c = mix(c, vec3(0.039, 0.047, 0.075), smoothstep(0.0, 1.0, x));      // ink blue-black
  c = mix(c, vec3(0.067, 0.082, 0.122), smoothstep(1.0, 2.0, x));      // slate
  c = mix(c, vec3(0.094, 0.110, 0.149), smoothstep(2.0, 3.0, x));      // lit slate
  c = mix(c, vec3(0.071, 0.082, 0.110), smoothstep(3.0, 4.0, x));      // shadow
  c = mix(c, vec3(0.043, 0.047, 0.063), smoothstep(4.0, 5.0, x));      // desk
  c = mix(c, vec3(0.016, 0.018, 0.024), smoothstep(5.0, 6.0, x));      // floor
  return c;
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  float scale = min(res.x, res.y);
  // uv: x centred, y = 0 at the top, 1 at the bottom (aspect-corrected).
  vec2 uv = vec2((frag.x - 0.5 * res.x) / scale, (res.y - frag.y) / res.y);
  vec2 q = vec2(uv.x * 0.8, uv.y * 1.1);
  float t = time * 0.04;

  vec2 warpA = vec2(fbm(q + vec2(0.0, t), 3), fbm(q + vec2(5.2, -t * 0.7), 3));
  vec2 warpB = vec2(fbm(q + 1.7 * warpA + vec2(1.7, 9.2) + t * 0.6, 3),
                    fbm(q + 1.7 * warpA + vec2(8.3, 2.8) - t * 0.4, 3));
  float field = fbm(q + 1.5 * warpB, 4);

  float x = uv.y * 0.9 + 0.06 + (field - 0.5) * 1.1 + (warpB.y - 0.5) * 0.3;
  vec3 col = ink(x);

  // Warm smoke on the crests of the field, only near the lamp's height.
  float wisp = smoothstep(0.58, 0.8, field) * (1.0 - smoothstep(0.35, 0.9, uv.y));
  col = mix(col, vec3(0.200, 0.165, 0.125), wisp * 0.35);

  // The reading lamp: a warm pool upper right, its edge warped by the smoke.
  float aspect = res.x / res.y;
  vec2 moonAt = vec2(0.28 * aspect, 0.2);
  vec2 d = vec2(uv.x, uv.y) - moonAt + (warpA - 0.5) * 0.12;
  float r = length(d * vec2(1.0, 1.15));
  float halo = exp(-r * r * 5.0);
  float core = exp(-r * r * 40.0);
  col = mix(col, vec3(0.860, 0.640, 0.330), halo * 0.30);
  col = mix(col, vec3(1.0, 0.900, 0.700), core * 0.38);

  // Paper fibre: stretched noise at two angles, a whisper of texture.
  vec2 f1 = vec2(frag.x * 0.92 + frag.y * 0.39, frag.y * 0.92 - frag.x * 0.39);
  vec2 f2 = vec2(frag.x * 0.5 - frag.y * 0.87, frag.y * 0.5 + frag.x * 0.87);
  float fibre = noise(f1 * vec2(0.035, 0.9) / dpr) * 0.6 + noise(f2 * vec2(0.03, 0.8) / dpr) * 0.4;
  col *= 1.0 - (fibre - 0.5) * 0.09;

  // Film grain, re-seeded every frame.
  float seed = mod(frame, 509.0);
  float grain = rand(frag + seed * vec2(13.7, 5.3)) - 0.5;
  col += grain * 0.022;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

export function NocturneGradient({ speed = 1, className }: { speed?: number; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const speedRef = useRef(speed);
  speedRef.current = speed;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power' });
    if (!gl) {
      canvas.dataset.nocturne = 'unsupported';
      return;
    }

    const shader = (type: number, source: string) => {
      const s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    };
    const vs = shader(gl.VERTEX_SHADER, VERT);
    const fs = shader(gl.FRAGMENT_SHADER, FRAG);
    const program = gl.createProgram();
    const buffer = gl.createBuffer();
    const cleanup = () => {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
    if (!vs || !fs || !program || !buffer) {
      canvas.dataset.nocturne = 'unsupported';
      return cleanup;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.bindAttribLocation(program, 0, 'p');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      canvas.dataset.nocturne = 'unsupported';
      return cleanup;
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    // One oversized triangle covers the viewport.
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const u = {
      res: gl.getUniformLocation(program, 'res'),
      time: gl.getUniformLocation(program, 'time'),
      frame: gl.getUniformLocation(program, 'frame'),
      dpr: gl.getUniformLocation(program, 'dpr'),
    };

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let clock = 277.0; // a start frame with a clear lamp pool
    let last = performance.now();
    let raf = 0;
    let onScreen = true;

    const draw = (now: number) => {
      raf = 0;
      if (!onScreen || document.hidden) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const moving = !reduced.matches && speedRef.current !== 0;
      if (moving) clock += (Math.min(100, now - last) / 1000) * speedRef.current;
      last = now;
      gl.viewport(0, 0, w, h);
      gl.uniform2f(u.res, w, h);
      gl.uniform1f(u.time, clock % 10000);
      gl.uniform1f(u.frame, moving ? Math.floor(now / 80) : 1);
      gl.uniform1f(u.dpr, dpr);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      canvas.dataset.nocturne = moving ? 'animated' : 'still';
      if (moving) raf = requestAnimationFrame(draw);
    };
    const wake = () => {
      last = performance.now();
      if (!raf && onScreen && !document.hidden) raf = requestAnimationFrame(draw);
    };

    const io = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      wake();
    });
    const ro = new ResizeObserver(wake);
    io.observe(canvas);
    ro.observe(canvas);
    document.addEventListener('visibilitychange', wake);
    reduced.addEventListener('change', wake);
    wake();

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', wake);
      reduced.removeEventListener('change', wake);
      cleanup();
    };
  }, []);

  return (
    <div className={['nocturne', className].filter(Boolean).join(' ')} aria-hidden="true">
      <div className="nocturne-fallback" />
      <canvas ref={canvasRef} className="nocturne-canvas" />
    </div>
  );
}
