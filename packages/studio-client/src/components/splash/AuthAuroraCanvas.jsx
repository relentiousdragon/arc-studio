import React, { useEffect, useRef } from 'react';
import { arcEvents } from '../../core/ArcEvents.js';
import { validateThemeShaderEntryPoint, validateThemeShaderSource } from '../../core/customTheme.js';

const VERTEX_SHADER = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_PREFIX = `
precision mediump float;
varying vec2 v_uv;
uniform vec2 u_resolution;
uniform vec2 u_pointer;
uniform vec2 u_pointer_extent;
uniform vec2 u_cursor;
uniform float u_pointer_strength;
uniform float u_cursor_strength;
uniform float u_cursor_pressed;
uniform float u_time;
uniform float u_light;
uniform float u_strength;
uniform vec3 u_accent;
uniform vec3 u_secondary;
uniform float u_style;
uniform vec4 u_ui_bounds[2];

float blob(vec2 point, vec2 center, vec2 scale) {
  vec2 delta = (point - center) / scale;
  return exp(-dot(delta, delta) * 1.6);
}

float outsideUi(vec2 uv, vec4 bounds) {
  if (bounds.z <= 0.0 || bounds.w <= 0.0) return 1.0;
  vec2 distanceToEdge = abs(uv - bounds.xy) - bounds.zw;
  return smoothstep(0.0, 0.055, length(max(distanceToEdge, vec2(0.0))));
}

float insideUi(vec2 uv, vec4 bounds) {
  if (bounds.z <= 0.0 || bounds.w <= 0.0) return 0.0;
  float radius = min(min(bounds.z, bounds.w) * 0.08, 0.009);
  vec2 distanceToEdge = abs(uv - bounds.xy) - (bounds.zw - vec2(radius));
  float roundedDistance = length(max(distanceToEdge, vec2(0.0))) + min(max(distanceToEdge.x, distanceToEdge.y), 0.0) - radius;
  return 1.0 - smoothstep(-0.035, 0.015, roundedDistance);
}
`;

const FRAGMENT_SHADER_SUFFIX = `
void main() {
  float aspect = u_resolution.x / max(1.0, u_resolution.y);
  vec2 point = (v_uv - 0.5) * vec2(aspect, 1.0);
  float time = u_time * (u_style > 4.5 ? 0.42 : 0.12);
  vec2 warped = point;
  warped.x += sin(point.y * 4.2 + time) * 0.035;
  warped.y += sin(point.x * 3.4 - time * 0.82) * 0.025;

  vec2 cursorPoint = (u_cursor - 0.5) * vec2(aspect, 1.0);
  vec2 cursorDelta = point - cursorPoint;
  float retroArtifact = 0.0;
  if (u_style > 5.5 && u_style < 6.5 && u_cursor_strength > 0.001) {
    float radiusSquared = dot(cursorDelta, cursorDelta);
    float radius = sqrt(radiusSquared);
    float falloff = exp(-radiusSquared * 1.05) * u_cursor_strength;
    vec2 radial = cursorDelta * inversesqrt(max(radiusSquared, 0.0001));
    vec2 tangent = vec2(-radial.y, radial.x);
    float warpScale = mix(0.08, 1.0, u_light);
    float counterflow = sin(radius * 18.0 - time * 1.1) * 0.004;
    warped += tangent * falloff * 0.032 * warpScale;
    warped += radial * falloff * counterflow * warpScale;
  } else if (u_style > 4.5 && u_style < 5.5 && u_cursor_strength > 0.001) {
    float uiTarget = max(insideUi(v_uv, u_ui_bounds[0]), insideUi(v_uv, u_ui_bounds[1]));
    float pixelCell = 8.0 / max(1.0, u_resolution.y);
    vec2 pixelCursor = floor(cursorDelta / pixelCell + 0.5) * pixelCell;
    float glitch = exp(-dot(cursorDelta, cursorDelta) * 20.0) * u_cursor_strength * uiTarget * mix(0.62, 1.0, u_cursor_pressed);
    float block = step(0.54, fract(floor(v_uv.y * u_resolution.y / 6.0) * 0.37 + floor(time * 8.0) * 0.19));
    float tear = floor(sin(v_uv.y * 74.0) * 4.0) * pixelCell * glitch * block;
    retroArtifact = glitch * block * (0.45 + step(0.62, fract(v_uv.x * u_resolution.x / 9.0)) * 0.55);
    warped.x += tear;
    warped.y += floor(sin(v_uv.x * 40.0) * pixelCell * 0.7) * glitch * 0.4;
    if (u_cursor_pressed > 0.5) {
      float clickField = exp(-dot(cursorDelta, cursorDelta) * 24.0) * u_cursor_strength;
      warped.x += floor(sin(v_uv.y * 52.0 + time * 4.0) * 2.0) * pixelCell * clickField;
    }
  } else if (u_style > 6.5 && u_cursor_strength > 0.001) {
    float radius = length(cursorDelta);
    if (u_cursor_pressed > 0.5) {
      float rippleRadius = 0.12 + 0.18 * fract(time * 0.48);
      float ripple = exp(-pow((radius - rippleRadius) / 0.022, 2.0)) * u_cursor_strength;
      vec2 radial = cursorDelta / max(radius, 0.0001);
      warped += radial * ripple * 0.018;
    }
  }
  vec2 fields = patternField(point, warped, time, aspect);
  float retroModalBand = 0.0;
  float retroModalGrain = 0.0;
  if (u_style > 4.5 && u_style < 5.5 && u_ui_bounds[1].z > 0.0 && u_ui_bounds[1].w > 0.0) {
    vec2 modalDelta = abs(v_uv - u_ui_bounds[1].xy) / max(u_ui_bounds[1].zw, vec2(0.02));
    retroModalBand = 1.0 - smoothstep(0.88, 1.08, max(modalDelta.x, modalDelta.y));
    retroModalGrain = step(0.42, fract(sin(dot(floor(v_uv * u_resolution / 7.0), vec2(12.17, 4.31))) * 43758.54));
  }
  float cursor = retroArtifact;
  if (u_pointer.x >= 0.0) {
    vec2 pointer = (u_pointer - 0.5) * vec2(aspect, 1.0);
    cursor = blob(point, pointer, vec2(0.76, 0.66)) * u_pointer_strength;
    if (u_style > 4.5 && u_style < 5.5) {
      vec2 pixelDelta = abs(v_uv - u_pointer) / max(u_pointer_extent, vec2(0.02));
      float titleBand = 1.0 - smoothstep(0.88, 1.08, max(pixelDelta.x, pixelDelta.y));
      float pixelGrain = step(0.42, fract(sin(dot(floor(v_uv * u_resolution / 7.0), vec2(12.17, 4.31))) * 43758.54));
      float modalPixelBand = retroModalBand * (0.62 + retroModalGrain * 0.38);
      cursor = max(titleBand * (0.62 + pixelGrain * 0.38), modalPixelBand) * u_pointer_strength;
    } else if (u_style > 5.5 && u_style < 6.5 && u_light > 0.5) {
      cursor = blob(point, pointer, vec2(0.4, 0.4)) * u_pointer_strength;
    } else if (u_style > 5.5 && u_style < 6.5) {
      float radius = length(point - pointer);
      cursor = exp(-pow((radius - 0.27) / 0.035, 2.0)) * u_pointer_strength;
    } else if (u_style > 6.5) {
      float radius = length(point - pointer);
      float bubble = exp(-pow((radius - 0.18) / 0.035, 2.0));
      float orbit = exp(-pow((radius - 0.31) / 0.025, 2.0));
      cursor = (bubble * 0.6 + orbit * 0.5) * u_pointer_strength;
    }
  }

  float edge = smoothstep(0.0, 0.22, v_uv.x) * smoothstep(0.0, 0.22, 1.0 - v_uv.x)
    * smoothstep(0.0, 0.16, v_uv.y) * smoothstep(0.0, 0.16, 1.0 - v_uv.y);
  float accentField = fields.x + cursor * 0.20;
  float secondaryField = fields.y + cursor * 0.12;
  vec3 color = u_accent * accentField + u_secondary * secondaryField;
  float fullPage = step(4.5, u_style);
  float uiMask = min(outsideUi(v_uv, u_ui_bounds[0]), outsideUi(v_uv, u_ui_bounds[1]));
  float maskUi = step(5.5, u_style) * step(u_style, 6.5) * (1.0 - u_light);
  float uiShaderVisibility = mix(1.0, mix(0.25, 1.0, uiMask), maskUi);
  float alpha = (mix(0.075, 0.12, fullPage) + accentField * mix(0.38, 0.76, fullPage) + secondaryField * mix(0.32, 0.62, fullPage)) * edge * u_strength * uiShaderVisibility;
  alpha *= mix(1.0, 0.82, u_light);
  gl_FragColor = vec4(color * alpha, min(alpha, mix(0.42, 0.58, fullPage)));
}
`;

const FRAGMENT_PATTERNS = [
  `vec2 patternField(vec2 point, vec2 warped, float time, float aspect) {
  float ribbonA = exp(-abs(warped.y - 0.18 - sin(warped.x * 3.1 + time) * 0.12) * 5.2);
  float ribbonB = exp(-abs(warped.y + 0.20 - sin(warped.x * 2.4 - time * 0.74) * 0.10) * 6.0);
  float hazeA = blob(point, vec2(-0.32 + sin(time) * 0.08, 0.22), vec2(0.78, 0.56));
  float hazeB = blob(point, vec2(0.42, -0.18 + cos(time * 0.76) * 0.07), vec2(0.72, 0.48));
  return vec2(hazeA * 0.42 + ribbonA * 0.18, hazeB * 0.34 + ribbonB * 0.22);
}`,
  `vec2 patternField(vec2 point, vec2 warped, float time, float aspect) {
  if (u_light > 0.5) {
    vec2 drift = warped;
    drift.x += sin(warped.y * 3.2 + time * 0.08) * 0.075;
    drift.y += sin(warped.x * 2.7 - time * 0.07) * 0.055;
    float organic = sin(drift.x * 4.6 + sin(drift.y * 3.0) * 1.1)
      + cos(drift.y * 4.1 - sin(drift.x * 2.8) * 0.85);
    float islands = smoothstep(-0.36, 0.72, organic);
    float edge = exp(-pow((organic - 0.18) / 0.22, 2.0));
    float crimsonGlow = blob(point, vec2(-0.34 + sin(time * 0.08) * 0.045, 0.12), vec2(0.82, 0.68));
    float roseGlow = blob(point, vec2(0.38, -0.16 + cos(time * 0.07) * 0.04), vec2(0.72, 0.66));
    float warmGlow = blob(point, vec2(0.12, 0.3), vec2(0.68, 0.54));
    return vec2(islands * 0.24 + edge * 0.14 + crimsonGlow * 0.16,
      roseGlow * 0.11 + warmGlow * 0.08 + edge * 0.045);
  }
  vec2 center = vec2(-0.18 + sin(time * 0.55) * 0.10, 0.02 + cos(time * 0.42) * 0.08);
  float radius = length(point - center);
  float angle = atan(point.y - center.y, point.x - center.x);
  float ring = exp(-pow((radius - 0.44 - sin(angle * 3.0 + time * 0.45) * 0.045) / 0.12, 2.0));
  float bloom = blob(point, vec2(0.34, -0.2), vec2(0.68, 0.7));
  float ember = blob(point, vec2(0.2 + sin(time * 0.3) * 0.08, 0.22), vec2(0.56, 0.44));
  return vec2(ring * 0.42 + bloom * 0.2, ember * 0.38 + ring * 0.12);
}`,
  `vec2 patternField(vec2 point, vec2 warped, float time, float aspect) {
  float diagonalA = sin((warped.x + warped.y * 0.68) * 5.2 + time * 0.42);
  float diagonalB = sin((warped.y - warped.x * 0.68) * 5.2 - time * 0.36);
  float envelope = blob(point, vec2(0.0, 0.0), vec2(1.18, 0.8));
  float chiralCells = abs(diagonalA * diagonalB);
  float phaseShift = abs(diagonalA - diagonalB);
  return vec2(smoothstep(0.12, 0.92, chiralCells) * envelope * 0.38,
    smoothstep(0.35, 1.0, phaseShift) * envelope * 0.24);
}`,
  `vec2 patternField(vec2 point, vec2 warped, float time, float aspect) {
  float arcA = exp(-abs(warped.y - 0.18 - sin(warped.x * 2.0 + time * 0.34) * 0.19) * 3.8);
  float arcB = exp(-abs(warped.y + 0.16 - sin(warped.x * 1.55 - time * 0.27) * 0.16) * 4.2);
  float haze = blob(point, vec2(0.05, 0.0), vec2(0.86, 0.54));
  return vec2(arcA * 0.28 + haze * 0.16, arcB * 0.22 + haze * 0.12);
}`,
  `vec2 patternField(vec2 point, vec2 warped, float time, float aspect) {
  float horizonA = exp(-abs(warped.y + 0.24 - sin(warped.x * 2.2 + time * 0.24) * 0.09) * 3.6);
  float horizonB = exp(-abs(warped.y - 0.14 - sin(warped.x * 1.8 - time * 0.2) * 0.08) * 4.0);
  float sunsetGlow = blob(point, vec2(-0.35, -0.28), vec2(0.72, 0.44));
  float duskGlow = blob(point, vec2(0.34, 0.18), vec2(0.68, 0.4));
  return vec2(horizonA * 0.32 + sunsetGlow * 0.16, horizonB * 0.24 + duskGlow * 0.18);
}`,
  `vec2 patternField(vec2 point, vec2 warped, float time, float aspect) {
  vec2 pixelUv = floor((v_uv + (warped - point) * 0.3) * u_resolution / 10.0) * 10.0 / u_resolution;
  vec2 pixelPoint = (pixelUv - 0.5) * vec2(aspect, 1.0);
  float tileX = floor(pixelPoint.x * 34.0);
  float portrait = 1.0 - smoothstep(0.62, 0.9, aspect);
  float terrainStep = mix(-0.20, -0.28, portrait) + floor(sin(tileX * 0.17 + floor(time * 2.0)) * 3.0) * mix(0.018, 0.012, portrait);
  float farStep = mix(-0.08, -0.18, portrait) + floor(sin(tileX * 0.09 - floor(time * 1.0)) * 2.0) * mix(0.026, 0.016, portrait);
  float terrain = 1.0 - step(terrainStep, pixelPoint.y);
  float farRidge = 1.0 - step(farStep, pixelPoint.y);
  float sunDistance = length(pixelPoint - vec2(aspect * 0.22, mix(0.23, 0.31, portrait)));
  float sunRadius = mix(0.22, 0.16, portrait);
  float pixelSun = 1.0 - smoothstep(sunRadius * 0.86, sunRadius, sunDistance);
  float tileNoise = fract(sin(dot(floor(pixelUv * u_resolution / 8.0), vec2(17.13, 41.77))) * 43758.54);
  float stars = step(0.996, tileNoise) * (1.0 - terrain) * (1.0 - pixelSun);
  float scan = step(0.52, fract(pixelUv.y * u_resolution.y / 4.0));
  return vec2(terrain * 0.34 + farRidge * 0.14 + pixelSun * 0.42, stars * 0.62 + (1.0 - scan) * (terrain * 0.08 + pixelSun * 0.06));
}`,
  `vec2 patternField(vec2 point, vec2 warped, float time, float aspect) {
  float portrait = 1.0 - smoothstep(0.58, 0.88, aspect);
  vec2 center = vec2(mix(-0.18, 0.0, portrait), mix(-0.04, 0.0, portrait));
  vec2 radialPoint = (warped - center) * mix(1.0, 1.24, portrait);
  float radius = length(radialPoint);
  float angle = atan(radialPoint.y, radialPoint.x);
  if (u_light > 0.5) {
    float contourPhase = radius * 18.0 + sin(angle * 2.0 + time * 0.08) * 0.42;
    float contour = 1.0 - smoothstep(0.82, 0.99, abs(sin(contourPhase)));
    float orbitRadius = 0.47 + sin(angle * 2.0 + time * 0.09) * 0.014;
    float orbit = exp(-pow((radius - orbitRadius) / 0.02, 2.0));
    float softWave = exp(-abs(warped.y - sin(warped.x * 1.45 + time * 0.11) * 0.15) * 7.0);
    float halo = blob(point, vec2(-0.12, 0.04), vec2(0.82, 0.56));
    float cursorShade = 0.0;
    if (u_cursor.x >= 0.0) {
      vec2 cursorPoint = (u_cursor - 0.5) * vec2(aspect, 1.0);
      cursorShade = blob(point, cursorPoint, vec2(0.38, 0.38));
    }
    return vec2(contour * 0.38 + halo * 0.12,
      contour * (0.12 + cursorShade * 0.42) + orbit * 0.16 + softWave * 0.08);
  }
  float contourPhase = radius * 25.0 + sin(angle * 4.0 + time * 0.34) * 1.2;
  float contour = 1.0 - smoothstep(0.13, 0.36, abs(sin(contourPhase)));
  float orbitRadius = 0.38 + sin(angle * 3.0 + time * 0.12) * 0.018;
  float orbit = exp(-abs(radius - orbitRadius) * 32.0);
  float block = step(0.68, fract((point.x + point.y) * 26.0 + sin(time * 0.08) * 0.1));
  return vec2(contour * 0.34 + orbit * 0.24, (1.0 - block) * contour * 0.22 + orbit * 0.16);
}`,
  `vec2 patternField(vec2 point, vec2 warped, float time, float aspect) {
  float portrait = 1.0 - smoothstep(0.58, 0.9, aspect);
  float xScale = mix(1.0, clamp(aspect / 0.95, 0.38, 1.0), portrait);
  float angleA = atan(warped.y - 0.12, warped.x + 0.48 * xScale);
  float radiusA = length(warped - vec2(-0.48 * xScale, 0.12));
  float petalsA = mix(0.16, 0.12, portrait) + cos(angleA * 5.0 + time * 0.12) * mix(0.035, 0.024, portrait);
  float bloomA = exp(-pow((radiusA - petalsA) / mix(0.035, 0.028, portrait), 2.0));
  float angleB = atan(warped.y + 0.20, warped.x - 0.38 * xScale);
  float radiusB = length(warped - vec2(0.38 * xScale, -0.20));
  float petalsB = mix(0.12, 0.09, portrait) + cos(angleB * 5.0 - time * 0.10) * mix(0.028, 0.02, portrait);
  float bloomB = exp(-pow((radiusB - petalsB) / mix(0.03, 0.024, portrait), 2.0));
  float bubbleA = blob(point, vec2((0.05 + sin(time * 0.12) * 0.025) * xScale, 0.31), vec2(0.10 * xScale, 0.10));
  float bubbleB = blob(point, vec2(-0.08 * xScale, -0.32 + cos(time * 0.1) * 0.025), vec2(0.07 * xScale, 0.07));
  return vec2(bloomA * 0.46 + bubbleA * 0.24, bloomB * 0.42 + bubbleB * 0.28);
}`
];

const createFragmentShaderSource = (pattern) => `${FRAGMENT_SHADER_PREFIX}${pattern}${FRAGMENT_SHADER_SUFFIX}`;
//
function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function notifyCustomShaderFallback(message) {
  arcEvents.emit('toast:notify', {
    title: 'Custom shader fallback',
    message: `${message} The built in shader is being used.`,
    type: 'warning'
  });
}

function getProgramInfo(gl, program) {
  return {
    program,
    position: gl.getAttribLocation(program, 'a_position'),
    resolution: gl.getUniformLocation(program, 'u_resolution'),
    pointer: gl.getUniformLocation(program, 'u_pointer'),
    pointerExtent: gl.getUniformLocation(program, 'u_pointer_extent'),
    cursor: gl.getUniformLocation(program, 'u_cursor'),
    pointerStrength: gl.getUniformLocation(program, 'u_pointer_strength'),
    cursorStrength: gl.getUniformLocation(program, 'u_cursor_strength'),
    cursorPressed: gl.getUniformLocation(program, 'u_cursor_pressed'),
    uiBounds: gl.getUniformLocation(program, 'u_ui_bounds[0]'),
    clock: gl.getUniformLocation(program, 'u_time'),
    light: gl.getUniformLocation(program, 'u_light'),
    strength: gl.getUniformLocation(program, 'u_strength'),
    accent: gl.getUniformLocation(program, 'u_accent'),
    secondary: gl.getUniformLocation(program, 'u_secondary'),
    style: gl.getUniformLocation(program, 'u_style')
  };
}

function readColor(value, fallback) {
  const color = String(value || '').trim();
  const hex = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.exec(color);
  if (hex) {
    let digits = hex[1];
    if (digits.length === 3 || digits.length === 4) digits = [...digits].map((digit) => `${digit}${digit}`).join('');
    return [0, 2, 4].map((index) => Number.parseInt(digits.slice(index, index + 2), 16) / 255);
  }
  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(color);
  return rgb ? rgb.slice(1, 4).map((channel) => Math.min(255, Number(channel)) / 255) : fallback;
}

export function AuthAuroraCanvas({
  reducedMotion = false,
  customShaderSource = '',
  forceVisible = false,
  strengthOverride = null,
  styleOverride = null,
  appearanceOverride = null,
  accentOverride = '',
  secondaryOverride = ''
}) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const gl = canvas?.getContext('webgl', { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
    if (!canvas || !gl) {
      if (customShaderSource) notifyCustomShaderFallback('WebGL is unavailable.');
      return undefined;
    }

    const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    if (!vertex) {
      if (customShaderSource) notifyCustomShaderFallback('The WebGL renderer could not start.');
      return undefined;
    }
    const programs = [];
    for (const pattern of FRAGMENT_PATTERNS) {
      const fragment = compileShader(gl, gl.FRAGMENT_SHADER, createFragmentShaderSource(pattern));
      const program = fragment && gl.createProgram();
      if (!fragment || !program) {
        if (customShaderSource) notifyCustomShaderFallback('The built in WebGL programs could not initialize.');
        if (fragment) gl.deleteShader(fragment);
        for (const info of programs) gl.deleteProgram(info.program);
        gl.deleteShader(vertex);
        return undefined;
      }
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      gl.deleteShader(fragment);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        if (customShaderSource) notifyCustomShaderFallback('The built in WebGL programs could not link.');
        gl.deleteProgram(program);
        for (const info of programs) gl.deleteProgram(info.program);
        gl.deleteShader(vertex);
        return undefined;
      }
      programs.push(getProgramInfo(gl, program));
    }
    let customProgramInfo = null;
    if (customShaderSource) {
      try {
        validateThemeShaderSource(customShaderSource);
        validateThemeShaderEntryPoint(customShaderSource);
        const fragment = compileShader(gl, gl.FRAGMENT_SHADER, customShaderSource);
        if (!fragment) throw new Error('The GLSL fragment shader did not compile.');
        const program = gl.createProgram();
        if (!program) {
          gl.deleteShader(fragment);
          throw new Error('WebGL could not create a shader program.');
        }
        gl.attachShader(program, vertex);
        gl.attachShader(program, fragment);
        gl.linkProgram(program);
        gl.deleteShader(fragment);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
          gl.deleteProgram(program);
          throw new Error('The GLSL fragment shader could not link with the splash renderer.');
        }
        customProgramInfo = getProgramInfo(gl, program);
      } catch (failure) {
        notifyCustomShaderFallback(failure.message || 'The GLSL fragment shader could not be loaded.');
      }
    }
    gl.deleteShader(vertex);
    const buffer = gl.createBuffer();
    if (!buffer) {
      if (customShaderSource) notifyCustomShaderFallback('WebGL could not allocate a canvas buffer.');
      for (const info of programs) gl.deleteProgram(info.program);
      if (customProgramInfo) gl.deleteProgram(customProgramInfo.program);
      return undefined;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

    let frameId = 0;
    let startTime = 0;
    let lastDraw = 0;
    let pointerX = -1;
    let pointerY = -1;
    let pointerTargetX = -1;
    let pointerTargetY = -1;
    let pointerStrengthValue = 0;
    let pointerUpdateAt = 0;
    let cursorPressed = false;
    let cursorDragging = false;
    let cursorDownX = 0;
    let cursorDownY = 0;
    let activeStyle = 0;
    let shaderVisible = false;
    let activeProgramInfo = customProgramInfo || programs[0];
    const themeRoot = canvas.closest('[data-theme]') || document.documentElement;
    const authSurface = canvas.closest('.auth-screen') || canvas.parentElement;
    const motionPreference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const reducedMotionActive = reducedMotion || motionPreference?.matches;
    const isLowPower = reducedMotionActive || (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4);
    const pointerFine = window.matchMedia?.('(pointer: fine)').matches !== false;

    const syncTheme = () => {
      canvas.dataset.theme = appearanceOverride === 'light' || appearanceOverride === 'dark'
        ? appearanceOverride
        : themeRoot.getAttribute('data-theme') || document.documentElement.getAttribute('data-theme') || 'dark';
      const styles = getComputedStyle(document.documentElement);
      const shaderStrength = Number(styles.getPropertyValue('--splash-shader-strength'));
      const renderStrength = Number.isFinite(strengthOverride)
        ? Math.max(0, Math.min(1, strengthOverride))
        : Number.isFinite(shaderStrength) ? Math.max(0, Math.min(1, shaderStrength)) : 0;
      shaderVisible = renderStrength > 0 && (forceVisible || Number.isFinite(shaderStrength));
      canvas.dataset.shaderVisible = shaderVisible ? 'true' : 'false';
      const selectedStyle = Number.isFinite(styleOverride)
        ? Math.max(0, Math.min(programs.length - 1, Math.round(styleOverride)))
        : Math.max(0, Math.min(programs.length - 1, Math.round(Number(styles.getPropertyValue('--splash-shader-style')) || 0)));
      activeStyle = selectedStyle;
      const useCustomProgram = Boolean(customShaderSource && customProgramInfo);
      activeProgramInfo = useCustomProgram ? customProgramInfo : customShaderSource ? programs[0] : programs[selectedStyle];
      canvas.dataset.fullscreen = useCustomProgram || (!customShaderSource && selectedStyle >= 5) ? 'true' : 'false';
      canvas.dataset.colorTheme = themeRoot.getAttribute('data-color-theme') || document.documentElement.getAttribute('data-color-theme') || 'default';
      const keepLightGrid = canvas.dataset.theme === 'light' && ['monotone', 'kawaii', 'retro'].includes(canvas.dataset.colorTheme);
      const keepKawaiiDarkGrid = canvas.dataset.theme === 'dark' && canvas.dataset.colorTheme === 'kawaii';
      if (authSurface) authSurface.dataset.splashFullscreenShader = shaderVisible && (useCustomProgram || selectedStyle >= 5) && !keepLightGrid && !keepKawaiiDarkGrid ? 'true' : 'false';
      if (useCustomProgram) {
        canvas.style.opacity = String(renderStrength * (canvas.dataset.theme === 'light' ? 0.54 : 0.78));
        canvas.style.mixBlendMode = 'normal';
      } else {
        canvas.style.removeProperty('opacity');
        canvas.style.removeProperty('mix-blend-mode');
      }
      gl.useProgram(activeProgramInfo.program);
      gl.uniform3fv(activeProgramInfo.accent, readColor(accentOverride || styles.getPropertyValue('--splash-ambience-primary'), [0.44, 0.72, 0.91]));
      gl.uniform3fv(activeProgramInfo.secondary, readColor(secondaryOverride || styles.getPropertyValue('--splash-ambience-secondary'), [0.47, 0.84, 0.80]));
      gl.uniform1f(activeProgramInfo.light, canvas.dataset.theme === 'light' ? 1 : 0);
      gl.uniform1f(activeProgramInfo.strength, Number.isFinite(shaderStrength) ? renderStrength : 0.74);
      gl.uniform1f(activeProgramInfo.style, selectedStyle);
      if (!shaderVisible) {
        if (frameId) window.cancelAnimationFrame(frameId);
        frameId = 0;
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      } else if (reducedMotionActive) {
        if (lastDraw) draw();
      } else if (!frameId) {
        frameId = window.requestAnimationFrame(animate);
      }
    };

    const updateUiBounds = () => {
      const rect = canvas.getBoundingClientRect();
      const bounds = new Float32Array(8);
      if (!rect.width || !rect.height) {
        gl.uniform4fv(activeProgramInfo.uiBounds, bounds);
        return;
      }
      const elements = [authSurface?.querySelector('.auth-intro'), authSurface?.querySelector('.auth-card, .desktop-server-error')];
      elements.forEach((element, index) => {
        if (!element) return;
        const box = element.getBoundingClientRect();
        if (!box.width || !box.height || box.right <= rect.left || box.left >= rect.right || box.bottom <= rect.top || box.top >= rect.bottom) return;
        const scaleX = 1 / rect.width;
        const scaleY = 1 / rect.height;
        const inset = 18;
        bounds[index * 4] = Math.max(0, Math.min(1, ((box.left + box.right) * 0.5 - rect.left) * scaleX));
        bounds[index * 4 + 1] = Math.max(0, Math.min(1, 1 - ((box.top + box.bottom) * 0.5 - rect.top) * scaleY));
        bounds[index * 4 + 2] = Math.min(0.5, (box.width * 0.5 + inset) * scaleX);
        bounds[index * 4 + 3] = Math.min(0.5, (box.height * 0.5 + inset) * scaleY);
      });
      const intro = elements[0];
      const headline = intro?.querySelector('.auth-intro-copy h1') || intro;
      if (headline) {
        const box = headline.getBoundingClientRect();
        activeProgramInfo.anchor = [
          Math.max(0, Math.min(1, ((box.left + box.right) * 0.5 - rect.left - box.width * 0.035) / rect.width)),
          1 - Math.max(0, Math.min(1, ((box.top + box.bottom) * 0.5 - rect.top) / rect.height))
        ];
        activeProgramInfo.anchorExtent = [Math.min(0.48, box.width * 0.58 / rect.width), Math.min(0.3, box.height * 0.72 / rect.height)];
      } else {
        activeProgramInfo.anchor = [0.34, 0.5];
        activeProgramInfo.anchorExtent = [0.24, 0.1];
      }
      gl.uniform4fv(activeProgramInfo.uiBounds, bounds);
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const pixels = Math.max(1, rect.width * rect.height);
      const pixelBudget = customProgramInfo ? 750_000 : 1_800_000;
      const maxPixelScale = customProgramInfo ? 1 : 1.35;
      const pixelScale = Math.min(window.devicePixelRatio || 1, maxPixelScale, Math.sqrt(pixelBudget / pixels));
      const width = Math.max(1, Math.round(rect.width * pixelScale));
      const height = Math.max(1, Math.round(rect.height * pixelScale));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
      gl.useProgram(activeProgramInfo.program);
      gl.uniform2f(activeProgramInfo.resolution, width, height);
    };

    const draw = (now = performance.now()) => {
      if (canvas.dataset.shaderVisible === 'false') {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        return;
      }
      if (!startTime) startTime = now;
      const pointerBlend = 1 - Math.exp(-Math.min(80, now - (pointerUpdateAt || now)) / 260);
      pointerX += (pointerTargetX - pointerX) * pointerBlend;
      pointerY += (pointerTargetY - pointerY) * pointerBlend;
      const pointerActive = pointerTargetX >= 0 && !(canvas.dataset.theme === 'light' && canvas.dataset.colorTheme === 'kawaii');
      const pointerIntensity = pointerActive ? (activeStyle === 6 && !cursorDragging ? 0.84 : 1) : 0;
      pointerStrengthValue += (pointerIntensity - pointerStrengthValue) * pointerBlend;
      pointerUpdateAt = now;
      resize();
      gl.useProgram(activeProgramInfo.program);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(activeProgramInfo.position);
      gl.vertexAttribPointer(activeProgramInfo.position, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2fv(activeProgramInfo.pointer, activeProgramInfo.anchor || [0.34, 0.5]);
      gl.uniform2fv(activeProgramInfo.pointerExtent, activeProgramInfo.anchorExtent || [0.24, 0.1]);
      gl.uniform2f(activeProgramInfo.cursor, pointerX, pointerY);
      gl.uniform1f(activeProgramInfo.pointerStrength, pointerStrengthValue);
      gl.uniform1f(activeProgramInfo.cursorStrength, pointerStrengthValue);
      gl.uniform1f(activeProgramInfo.cursorPressed, cursorDragging ? 1 : 0);
      gl.uniform1f(activeProgramInfo.clock, reducedMotion || motionPreference?.matches ? 0 : (now - startTime) / 1000);
      updateUiBounds();
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      lastDraw = now;
    };

    const animate = (now) => {
      frameId = 0;
      if (!shaderVisible) return;
      const maxFrameRate = customProgramInfo
        ? (isLowPower ? 12 : 20)
        : (isLowPower ? 18 : 30);
      if (now - lastDraw >= 1000 / maxFrameRate) draw(now);
      if (!reducedMotionActive && shaderVisible) frameId = window.requestAnimationFrame(animate);
    };
    const onPointerMove = (event) => {
      if (!pointerFine || isLowPower || event.pointerType === 'touch') return;
      if (cursorPressed && Math.hypot(event.clientX - cursorDownX, event.clientY - cursorDownY) >= 4) cursorDragging = true;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
        pointerTargetX = -1;
        pointerTargetY = -1;
        return;
      }
      const nextX = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
      const nextY = 1 - Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
      pointerTargetX = nextX;
      pointerTargetY = nextY;
    };
    const onPointerDown = (event) => {
      if (event.button === 0 && event.pointerType !== 'touch') {
        const rect = canvas.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) return;
        cursorPressed = true;
        cursorDragging = false;
        cursorDownX = event.clientX;
        cursorDownY = event.clientY;
      }
    };
    const onPointerUp = (event) => {
      if (event.type === 'pointercancel' || event.button === 0) {
        cursorPressed = false;
        cursorDragging = false;
      }
    };
    const onPointerLeave = () => {
      pointerTargetX = -1;
      pointerTargetY = -1;
      cursorPressed = false;
      cursorDragging = false;
      if (isLowPower) draw();
    };
    const onWindowBlur = () => {
      cursorPressed = false;
      cursorDragging = false;
    };
    const onContextLost = (event) => {
      event.preventDefault();
      shaderVisible = false;
      canvas.dataset.shaderVisible = 'false';
      if (authSurface) authSurface.dataset.splashFullscreenShader = 'false';
      if (frameId) window.cancelAnimationFrame(frameId);
      frameId = 0;
      if (customShaderSource) notifyCustomShaderFallback('The WebGL context was lost.');
    };

    syncTheme();
    draw();
    if (!isLowPower && shaderVisible && !frameId) frameId = window.requestAnimationFrame(animate);
    const observer = new MutationObserver(syncTheme);
    observer.observe(themeRoot, { attributes: true, attributeFilter: ['data-theme', 'data-color-theme'] });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-color-theme', 'style'] });
    const resizeObserver = new ResizeObserver(() => { resize(); updateUiBounds(); draw(); });
    if (canvas.parentElement) resizeObserver.observe(canvas.parentElement);
    const observeUiElements = () => {
      for (const element of authSurface?.querySelectorAll('.auth-intro, .auth-card, .desktop-server-error') || []) resizeObserver.observe(element);
      updateUiBounds();
      draw();
    };
    observeUiElements();
    const uiObserver = new MutationObserver(observeUiElements);
    if (authSurface) uiObserver.observe(authSurface, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true });
    canvas.addEventListener('webglcontextlost', onContextLost);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('resize', resize);

    return () => {
      if (frameId) window.cancelAnimationFrame(frameId);
      observer.disconnect();
      uiObserver.disconnect();
      resizeObserver.disconnect();
      if (authSurface?.dataset.splashFullscreenShader === 'true') delete authSurface.dataset.splashFullscreenShader;
      canvas.removeEventListener('webglcontextlost', onContextLost);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('resize', resize);
      gl.deleteBuffer(buffer);
      for (const info of programs) gl.deleteProgram(info.program);
      if (customProgramInfo) gl.deleteProgram(customProgramInfo.program);
    };
  }, [reducedMotion, customShaderSource, forceVisible, strengthOverride, styleOverride, appearanceOverride, accentOverride, secondaryOverride]);

  return <canvas ref={canvasRef} className="auth-aurora-canvas" aria-hidden="true" />;
}
