import { useEffect, useRef } from 'react';

/**
 * Equinox: the dusk-sky ground behind every PlainPaper screen.
 *
 * A full-screen WebGL fragment shader. A vertical ramp (night navy at the top,
 * cobalt, a grey haze, apricot, ember orange and a burnt-umber floor) is bent
 * by two layers of domain-warped value noise so the bands drift like weather.
 * A faint diagonal hatch and per-frame film grain keep it from looking like a
 * plain CSS gradient.
 *
 * Quiet by design: it pauses when the tab is hidden or the canvas is off
 * screen, renders a single still frame under prefers-reduced-motion, caps the
 * pixel ratio at 1.5, and the CSS fallback (.equinox-fallback) shows the same
 * ramp when WebGL is unavailable. High-contrast mode hides it entirely.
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

// Ramp stops, sky to floor.
vec3 sky(float x) {
  x = clamp(x, 0.0, 1.0) * 8.0;
  vec3 c = vec3(0.020, 0.067, 0.196);                                  // night navy
  c = mix(c, vec3(0.078, 0.220, 0.659), smoothstep(0.0, 1.0, x));      // cobalt
  c = mix(c, vec3(0.231, 0.412, 0.847), smoothstep(1.0, 2.0, x));      // sky blue
  c = mix(c, vec3(0.553, 0.580, 0.667), smoothstep(2.0, 3.0, x));      // haze
  c = mix(c, vec3(0.847, 0.655, 0.498), smoothstep(3.0, 4.0, x));      // apricot
  c = mix(c, vec3(0.894, 0.510, 0.290), smoothstep(4.0, 5.0, x));      // peach orange
  c = mix(c, vec3(0.820, 0.318, 0.106), smoothstep(5.0, 6.0, x));      // ember
  c = mix(c, vec3(0.412, 0.137, 0.082), smoothstep(6.0, 7.0, x));      // rust
  c = mix(c, vec3(0.110, 0.024, 0.020), smoothstep(7.0, 8.0, x));      // umber floor
  return c;
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  float scale = min(res.x, res.y);
  // uv: x centred, y = 0 at the top, 1 at the bottom (aspect-corrected).
  vec2 uv = vec2((frag.x - 0.5 * res.x) / scale, (res.y - frag.y) / res.y);
  vec2 q = vec2(uv.x * 0.72, uv.y * 1.05);
  float t = time * 0.045;

  vec2 warpA = vec2(fbm(q + vec2(0.0, t), 3), fbm(q + vec2(5.2, -t * 0.7), 3));
  vec2 warpB = vec2(fbm(q + 1.8 * warpA + vec2(1.7, 9.2) + t * 0.6, 3),
                    fbm(q + 1.8 * warpA + vec2(8.3, 2.8) - t * 0.4, 3));
  float field = fbm(q + 1.6 * warpB, 4);

  float x = uv.y * 0.95 + 0.05 + (field - 0.5) * 1.25 + (warpB.x - 0.5) * 0.35;
  // A low swell of warm light under the right side of the horizon.
  x += smoothstep(0.35, 0.85, uv.y) * smoothstep(-0.2, 0.6, uv.x) * 0.12;
  vec3 col = sky(x);

  // Diagonal hatch: hairline darkening, stronger in the dark bands.
  float pitch = max(3.0, floor(4.0 * dpr + 0.5));
  float line = abs(fract((frag.x + frag.y) / (pitch * 1.41421)) - 0.5);
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  float width = 0.08 + 0.18 * (1.0 - lum);
  float hatch = 1.0 - smoothstep(width - 0.6 / pitch, width + 0.6 / pitch, line);
  col *= mix(1.0, 0.9, hatch * 0.35);

  // Film grain, re-seeded every frame.
  float seed = mod(frame, 509.0);
  float grain = rand(frag + seed * vec2(13.7, 5.3)) - 0.5;
  col += grain * 0.024;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

export function EquinoxGradient({ speed = 1, className }: { speed?: number; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const speedRef = useRef(speed);
  speedRef.current = speed;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power' });
    if (!gl) {
      canvas.dataset.equinox = 'unsupported';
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
      canvas.dataset.equinox = 'unsupported';
      return cleanup;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.bindAttribLocation(program, 0, 'p');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      canvas.dataset.equinox = 'unsupported';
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
    let clock = 412.0; // a start frame with a good horizon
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
      canvas.dataset.equinox = moving ? 'animated' : 'still';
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
    <div className={['equinox', className].filter(Boolean).join(' ')} aria-hidden="true">
      <div className="equinox-fallback" />
      <canvas ref={canvasRef} className="equinox-canvas" />
    </div>
  );
}
