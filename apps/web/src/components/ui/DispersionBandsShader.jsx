import { useEffect, useMemo, useRef, useState } from 'react';

const VERTEX_SHADER = `#version 300 es
precision highp float;
in vec2 a_position;
out vec2 v_uv;
void main() {
    v_uv = a_position * 0.5 + 0.5;
    gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

// DispersionBands fragment shader adapted from Verity (verity-template.framer.website)
// Fixes Windows ANGLE/D3D11 compatibility (0xFFFFFFFFu instead of -1u) and eliminates
// random frame-grain flicker + 8x redundant loop work when ephemeralAmp == 0.
const FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

uniform vec2 u_resolution;
uniform float u_time;
uniform float u_speed;
uniform float u_seed;
uniform float u_ephemeralAmp;
uniform float u_lensScale;
uniform float u_lensSpacingX;
uniform float u_lensSpacingY;
uniform float u_lensRadius;
uniform float u_dispersionStrength;
uniform float u_edgeDisp;
uniform vec4 u_colors[8];
uniform int u_colors_length;

uvec3 hash3(uvec3 v) {
    v = v * 1664525u + 1013904223u;
    v.x += v.y * v.z;
    v.y += v.z * v.x;
    v.z += v.x * v.y;
    v ^= v >> 16u;
    v.x += v.y * v.z;
    v.y += v.z * v.x;
    v.z += v.x * v.y;
    return v;
}

vec3 seedRandom(float seedVal) {
    uvec3 s = uvec3(
        floatBitsToUint(seedVal),
        floatBitsToUint(seedVal * 1.5 + 7.31),
        floatBitsToUint(seedVal * 2.7 + 13.37)
    );
    s = hash3(s);
    return vec3(s) / float(0xFFFFFFFFu);
}

vec3 getColor(int idx) {
    if (u_colors_length < 1) return vec3(0.0);
    int safeIdx = clamp(idx, 0, u_colors_length - 1);
    return u_colors[safeIdx].rgb;
}

vec3 paletteN(float t, int count) {
    if (count < 1) return vec3(0.0);
    if (count < 2) return getColor(0);
    t = clamp(t, 0.0, 1.0) * float(count - 1);
    int idx = min(int(floor(t)), count - 2);
    float localT = fract(t);
    localT = localT * localT * (3.0 - 2.0 * localT);
    return mix(getColor(idx), getColor(idx + 1), localT);
}

float getGradientT(vec2 uv, float t, vec3 s1, vec3 s2) {
    float angle1 = s1.x * 6.2831853;
    float angle2 = s1.y * 6.2831853;
    vec2 dir1 = vec2(cos(angle1), sin(angle1));
    vec2 dir2 = vec2(cos(angle2), sin(angle2));

    float freq1 = 1.0 + s1.z * 2.0;
    float freq2 = 1.0 + s2.x * 1.5;
    float freq3 = 1.5 + s2.y * 2.0;

    float flow = dot(uv, dir1) + sin(dot(uv, dir2) * freq1 + t) * 0.3 + t * 0.2;
    float flow2 = dot(uv, dir2.yx) + cos(dot(uv, dir1.yx) * freq2 - t * 0.8) * 0.25;

    float gradT = sin(flow * 1.5) * 0.5 + 0.5;
    gradT += cos(flow2 * 1.2) * 1.3;
    gradT += sin(dot(uv, dir1 + dir2) * freq3 + t * 3.5) * 1.2;

    return smoothstep(0.0, 4.12, gradT);
}

void applyBandLens(vec2 pp, float radiusSq, float iorOffset, out vec2 warpedUV, out float edgeFactor) {
    vec2 ppLens = pp;
    float spacingX = max(u_lensSpacingX, 0.001);
    float spacingY = max(u_lensSpacingY, 0.001);
    ppLens.x = fract(pp.x / spacingX + 0.5) * spacingX - spacingX * 0.5;
    ppLens.y = fract(pp.y / spacingY + 0.5) * spacingY - spacingY * 0.5;

    float sp = radiusSq - ppLens.x * ppLens.x - ppLens.y * ppLens.y;

    float lensAmount = smoothstep(-0.1, 0.05, sp);
    float baseLens = sqrt(max(sp, -sp * 0.1) / 0.3);
    edgeFactor = (1.0 - smoothstep(0.0, radiusSq, sp)) * lensAmount;

    float warpAmount = mix(1.0, baseLens * (1.0 + iorOffset), lensAmount);

    warpedUV = pp;
    warpedUV.x += (ppLens.x * warpAmount - ppLens.x);
    warpedUV.y *= warpAmount;
}

vec3 evaluateBandSample(vec2 pt, float t, vec3 seedOff1, vec3 seedOff2, float radiusSq, vec3 iorOffsets, int colorCount) {
    if (u_dispersionStrength < 0.0001) {
        vec2 pp = pt * u_lensScale;
        vec2 warpedUV;
        float edgeFactor;
        applyBandLens(pp, radiusSq, 0.0, warpedUV, edgeFactor);
        float gradT = getGradientT(warpedUV / u_lensScale, t * 0.8, seedOff1, seedOff2);
        return paletteN(gradT, colorCount);
    }

    vec3 gradTs = vec3(0.0);
    vec3 edgeFactors = vec3(0.0);

    for (int c = 0; c < 3; c++) {
        vec2 pp = pt * u_lensScale;
        vec2 warpedUV;
        float edgeFactor;
        applyBandLens(pp, radiusSq, iorOffsets[c], warpedUV, edgeFactor);
        gradTs[c] = getGradientT(warpedUV / u_lensScale, t * 0.8, seedOff1, seedOff2);
        edgeFactors[c] = edgeFactor;
    }

    vec3 convergentColor = paletteN(gradTs.g, colorCount);
    float edgeMix = max(max(edgeFactors.r, edgeFactors.g), edgeFactors.b);

    vec3 dispersedColor = vec3(
        paletteN(gradTs.r, colorCount).r,
        convergentColor.g,
        paletteN(gradTs.b, colorCount).b
    );

    vec3 finalColor = mix(convergentColor, dispersedColor, edgeMix * 2.0);
    vec3 rainbow = (gradTs - gradTs.g) * 3.0;
    finalColor += rainbow * edgeMix * u_edgeDisp;
    return finalColor;
}

void main() {
    vec2 r = max(u_resolution, vec2(1.0));
    vec2 fragCoord = v_uv * r;
    vec2 p = (fragCoord * 2.0 - r) / r.y;
    float t = u_time * u_speed;

    int colorCount = u_colors_length;
    if (colorCount < 1) {
        fragColor = vec4(0.031, 0.039, 0.047, 1.0);
        return;
    }

    vec3 seedOff1 = seedRandom(u_seed);
    vec3 seedOff2 = seedRandom(u_seed + 100.0);
    float radiusSq = u_lensRadius * u_lensRadius;
    vec3 iorOffsets = vec3(-1.0, 0.0, 1.0) * u_dispersionStrength;

    vec3 col;
    if (u_ephemeralAmp < 0.0001) {
        col = evaluateBandSample(p, t, seedOff1, seedOff2, radiusSq, iorOffsets, colorCount);
    } else {
        col = vec3(0.0);
        for (int i = 0; i < 4; i++) {
            float ephemeral = (float(i) + 0.5) / 4.0;
            float sqEph = ephemeral * ephemeral;
            vec2 pt = p;
            pt.x += u_ephemeralAmp * sqEph * sin(p.y * 2.0 + t);
            pt.y += u_ephemeralAmp * sqEph * cos(p.x * 1.5 - t) * 0.5;
            pt.y -= (1.0 - exp(-sqEph)) * pt.y * 0.3;
            vec3 tint = smoothstep(1.0, 0.0, abs(3.0 * ephemeral - vec3(1.0, 1.5, 2.0)));
            col += tint * evaluateBandSample(pt, t, seedOff1, seedOff2, radiusSq, iorOffsets, colorCount) * 0.75;
        }
    }

    fragColor = vec4(col, 1.0);
}
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn('[DispersionBandsShader] compile error:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

const DEFAULT_COLORS = [
  [13 / 255, 13 / 255, 15 / 255, 1],   // #0d0d0f
  [33 / 255, 210 / 255, 237 / 255, 1], // #21d2ed
  [5 / 255, 6 / 255, 8 / 255, 1],      // #050608
];

export function DispersionBandsShader({
  className = '',
  style,
  seed = 748,
  speed = 0.25,
  ephemeralAmp = 0,
  lensScale = 10,
  lensSpacingX = 0.4,
  lensSpacingY = 0.01,
  lensRadius = 0.1,
  dispersionStrength = 0,
  edgeDisp = 5,
  colors = DEFAULT_COLORS,
}) {
  const canvasRef = useRef(null);
  const [webglReady, setWebglReady] = useState(false);

  const colorsKey = useMemo(() => JSON.stringify(colors), [colors]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let gl;
    try {
      gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'default',
        preserveDrawingBuffer: false,
      });
    } catch {
      gl = null;
    }

    if (!gl) {
      setWebglReady(false);
      return;
    }

    let disposed = false;
    let rafId = 0;
    let isVisible = true;
    let contextLost = false;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) {
      setWebglReady(false);
      return;
    }

    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn('[DispersionBandsShader] link error:', gl.getProgramInfoLog(program));
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      setWebglReady(false);
      return;
    }

    const posBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const posLoc = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uniforms = {
      resolution: gl.getUniformLocation(program, 'u_resolution'),
      time: gl.getUniformLocation(program, 'u_time'),
      speed: gl.getUniformLocation(program, 'u_speed'),
      seed: gl.getUniformLocation(program, 'u_seed'),
      ephemeralAmp: gl.getUniformLocation(program, 'u_ephemeralAmp'),
      lensScale: gl.getUniformLocation(program, 'u_lensScale'),
      lensSpacingX: gl.getUniformLocation(program, 'u_lensSpacingX'),
      lensSpacingY: gl.getUniformLocation(program, 'u_lensSpacingY'),
      lensRadius: gl.getUniformLocation(program, 'u_lensRadius'),
      dispersionStrength: gl.getUniformLocation(program, 'u_dispersionStrength'),
      edgeDisp: gl.getUniformLocation(program, 'u_edgeDisp'),
      colors: gl.getUniformLocation(program, 'u_colors'),
      colorsLength: gl.getUniformLocation(program, 'u_colors_length'),
    };

    const parsedColors = JSON.parse(colorsKey);
    const colorFlat = new Float32Array(32);
    parsedColors.slice(0, 8).forEach((c, idx) => {
      colorFlat[idx * 4] = c[0];
      colorFlat[idx * 4 + 1] = c[1];
      colorFlat[idx * 4 + 2] = c[2];
      colorFlat[idx * 4 + 3] = c[3] ?? 1;
    });

    const resize = () => {
      if (disposed || contextLost) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      // Progressive scale matching Framer for smooth 60fps rendering across laptops
      const targetScale = 0.75;
      const w = Math.min(1280, Math.max(1, Math.floor(rect.width * targetScale)));
      const h = Math.min(800, Math.max(1, Math.floor(rect.height * targetScale)));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const start = performance.now();
    let markedReady = false;

    const drawFrame = (now) => {
      if (disposed || contextLost) return;
      const elapsed = prefersReduced ? 4.2 : (now - start) / 1000;
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
      gl.uniform1f(uniforms.time, elapsed);
      gl.uniform1f(uniforms.speed, speed);
      gl.uniform1f(uniforms.seed, seed);
      gl.uniform1f(uniforms.ephemeralAmp, ephemeralAmp);
      gl.uniform1f(uniforms.lensScale, lensScale);
      gl.uniform1f(uniforms.lensSpacingX, lensSpacingX);
      gl.uniform1f(uniforms.lensSpacingY, lensSpacingY);
      gl.uniform1f(uniforms.lensRadius, lensRadius);
      gl.uniform1f(uniforms.dispersionStrength, dispersionStrength);
      gl.uniform1f(uniforms.edgeDisp, edgeDisp);
      gl.uniform4fv(uniforms.colors, colorFlat);
      gl.uniform1i(uniforms.colorsLength, Math.min(parsedColors.length, 8));
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      if (!markedReady) {
        markedReady = true;
        setWebglReady(true);
      }

      if (!prefersReduced && isVisible && !document.hidden) {
        rafId = window.requestAnimationFrame(drawFrame);
      } else {
        rafId = 0;
      }
    };

    const kickLoop = () => {
      if (disposed || contextLost || prefersReduced || rafId || !isVisible || document.hidden) return;
      rafId = window.requestAnimationFrame(drawFrame);
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        kickLoop();
      }
    };

    const onContextLost = (e) => {
      e.preventDefault();
      contextLost = true;
      setWebglReady(false);
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const onContextRestored = () => {
      contextLost = false;
      resize();
      kickLoop();
    };

    resize();
    drawFrame(performance.now());

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(canvas);

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              isVisible = entries.some((entry) => entry.isIntersecting);
              if (isVisible) kickLoop();
              else if (rafId) {
                window.cancelAnimationFrame(rafId);
                rafId = 0;
              }
            },
            { threshold: 0 }
          )
        : null;
    if (io) io.observe(canvas);

    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibilityChange);
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    return () => {
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      if (ro) ro.disconnect();
      if (io) io.disconnect();
      if (!contextLost) {
        gl.deleteBuffer(posBuffer);
        gl.deleteVertexArray(vao);
        gl.deleteProgram(program);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
      }
    };
  }, [seed, speed, ephemeralAmp, lensScale, lensSpacingX, lensSpacingY, lensRadius, dispersionStrength, edgeDisp, colorsKey]);

  return (
    <div className={`relative h-full w-full overflow-hidden ${className}`} style={style} aria-hidden="true">
      {/* Crisp CSS animated fluted cyan fallback shown if WebGL2 fails or is lost */}
      <div
        className={`verity-bands-fallback absolute inset-0 transition-opacity duration-500 ${
          webglReady ? 'opacity-0' : 'opacity-100'
        }`}
      />
      <canvas
        ref={canvasRef}
        className={`absolute inset-0 block h-full w-full transition-opacity duration-500 ${
          webglReady ? 'opacity-100' : 'opacity-0'
        }`}
        draggable={false}
      />
    </div>
  );
}
