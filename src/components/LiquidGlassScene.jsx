import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { drawAssetArt } from './AssetThumbnail.jsx';

/* ------------------------------------------------------------------ */
/* Shaders                                                             */
/* ------------------------------------------------------------------ */

const FULLSCREEN_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.9999, 1.0);
  }
`;

// Raymarched silk heightfield with a movable key light, soft shadows, beams and dispersed caustics.
const STUDIO_FRAGMENT = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uAspect;
  uniform float uScroll;
  uniform vec2 uPointer;
  uniform vec2 uHero;

  float fold(vec2 screen) {
    float t = uTime * 0.09;
    vec2 p = screen + vec2(0.0, -uScroll);
    p += 0.42 * vec2(sin(p.y * 1.25 + t * 1.7), cos(p.x * 1.05 - t * 1.3));
    p += 0.20 * vec2(sin(p.y * 2.30 - t), cos(p.x * 2.10 + t * 0.8));
    float h = 0.30 * sin(p.x * 1.5 + p.y * 0.8 + t);
    h += 0.17 * sin(p.y * 2.1 - p.x * 0.9 - t * 1.2);
    vec2 q = screen - uPointer * vec2(uAspect, 1.0);
    h += 0.20 * exp(-dot(q, q) * 1.7);
    return h * 0.55;
  }

  float caustic(vec2 p, float t) {
    mat3 m = mat3(-2.0, -1.0, 2.0, 3.0, -2.0, 1.0, 1.0, 2.0, 2.0);
    vec3 a = vec3(p, t) * m;
    vec3 b = a * m * 0.4;
    vec3 c = b * m * 0.3;
    float d = min(min(length(0.5 - fract(a)), length(0.5 - fract(b))), length(0.5 - fract(c)));
    return min(pow(d, 7.0) * 25.0, 3.0);
  }

  void main() {
    vec2 uv = (vUv * 2.0 - 1.0) * vec2(uAspect, 1.0);
    vec3 origin = vec3(0.0, 0.0, 2.4);
    vec3 direction = normalize(vec3(uv / 2.4, -1.0));
    float travel = 1.7;
    vec3 p = origin + direction * travel;

    for (int i = 0; i < 8; i++) {
      p = origin + direction * travel;
      float d = (p.z - fold(p.xy)) * 0.78;
      if (d < 0.003) break;
      travel += d;
    }

    float e = 0.014;
    float height = fold(p.xy);
    vec3 normal = normalize(vec3(
      -(fold(p.xy + vec2(e, 0.0)) - height) / e,
      -(fold(p.xy + vec2(0.0, e)) - height) / e,
      1.0
    ));

    vec3 lightPosition = vec3(uPointer.x * uAspect * 0.8 - 0.35, uPointer.y * 0.6 + 0.8, 1.55);
    vec3 light = normalize(lightPosition - p);
    float diffuse = max(dot(normal, light), 0.0);

    float shadow = 1.0;
    float s = 0.09;
    for (int i = 0; i < 3; i++) {
      vec3 q = p + light * s;
      shadow = min(shadow, 5.0 * (q.z - fold(q.xy)) / s);
      s += 0.19;
    }
    shadow = clamp(shadow, 0.0, 1.0);

    float shade = diffuse * (0.74 + 0.26 * shadow);
    vec3 color = mix(vec3(0.785, 0.792, 0.822), vec3(0.968, 0.969, 0.974), smoothstep(0.36, 0.97, shade));
    float specular = pow(max(dot(normal, normalize(light + vec3(0.0, 0.0, 1.0))), 0.0), 64.0);
    color += specular * 0.045;

    vec2 pointerOffset = uv - uPointer * vec2(uAspect, 1.0);
    float pointerMask = exp(-dot(pointerOffset, pointerOffset) * 1.15);
    vec2 heroOffset = vec2(uv.x / max(uAspect * 0.72, 0.4), (uv.y - uHero.x + 0.2) / 0.42);
    float heroMask = exp(-dot(heroOffset, heroOffset)) * uHero.y;
    float mask = clamp(pointerMask * 0.8 + heroMask * 0.9 + 0.12, 0.0, 1.0);

    vec2 causticPoint = (p.xy + vec2(0.0, -uScroll) + normal.xy * 0.38) * 0.58;
    vec2 split = normalize(light.xy + vec2(0.001)) * 0.011;
    float ct = uTime * 0.055;
    vec3 caustics = vec3(
      caustic(causticPoint + split, ct),
      caustic(causticPoint, ct),
      caustic(causticPoint - split, ct)
    );
    color *= 1.0 - 0.085 * mask;
    color += caustics * 0.105 * mask;

    vec2 source = vec2(-0.75 * uAspect + uPointer.x * 0.4, 1.45);
    vec2 beamOffset = uv - source;
    float angle = atan(beamOffset.x, -beamOffset.y);
    float beam = sin(angle * 13.0 + uTime * 0.12) * sin(angle * 23.0 - uTime * 0.09);
    beam = smoothstep(0.1, 0.95, beam * 0.5 + 0.5) * exp(-length(beamOffset) * 0.42);
    color += beam * 0.055;

    float edge = smoothstep(0.55, 1.5, length((vUv * 2.0 - 1.0) * vec2(1.0, 0.78)));
    color *= 1.0 - edge * 0.11;

    gl_FragColor = vec4(pow(clamp(color, 0.0, 1.15), vec3(2.2)), 1.0);
  }
`;

const COPY_FRAGMENT = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uMap;
  float random(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    vec3 color = texture2D(uMap, vUv).rgb;
    color += (random(gl_FragCoord.xy) - 0.5) / 180.0;
    gl_FragColor = vec4(max(color, vec3(0.0)), 1.0);
    #include <colorspace_fragment>
  }
`;

const BOKEH_VERTEX = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  uniform float uTime;
  uniform float uCameraY;
  uniform float uFocus;
  uniform float uPixels;
  varying vec3 vColor;
  varying float vBlur;
  void main() {
    vec3 p = position;
    p.x += sin(uTime * 0.22 + position.y * 3.0) * 0.12;
    p.y = mod(p.y + uTime * 0.05 - uCameraY + 6.0, 12.0) - 6.0 + uCameraY;
    vec4 view = viewMatrix * vec4(p, 1.0);
    float depth = max(0.5, -view.z);
    vBlur = clamp(abs(depth - uFocus) / 4.0, 0.0, 1.0);
    vColor = aColor;
    gl_PointSize = aSize * uPixels / depth * (1.0 + vBlur * 5.0);
    gl_Position = projectionMatrix * view;
  }
`;

const BOKEH_FRAGMENT = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  varying float vBlur;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float disc = 1.0 - smoothstep(mix(0.86, 0.3, vBlur), 1.0, d);
    float ring = smoothstep(0.55, 0.88, d) * disc * 0.35;
    float alpha = (disc + ring) * mix(0.72, 0.12, vBlur);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(vColor, alpha);
    #include <colorspace_fragment>
  }
`;

/* ------------------------------------------------------------------ */
/* Vector letterforms                                                  */
/* ------------------------------------------------------------------ */

const v2 = (x, y) => new THREE.Vector2(x, y);

function arc(cx, cy, r, from, to, count) {
  return Array.from({ length: count + 1 }, (_, i) => {
    const angle = THREE.MathUtils.degToRad(from + ((to - from) * i) / count);
    return v2(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
  });
}

function dedupe(points) {
  const result = [];
  for (const point of points) {
    if (!result.length || result[result.length - 1].distanceTo(point) > 0.002) result.push(point);
  }
  if (result.length > 1 && result[0].distanceTo(result[result.length - 1]) <= 0.002) result.pop();
  return result;
}

function fillet(points, radius, segments = 6) {
  const result = [];
  points.forEach((point, i) => {
    const a = points[(i - 1 + points.length) % points.length].clone().sub(point);
    const b = points[(i + 1) % points.length].clone().sub(point);
    const lengthA = a.length();
    const lengthB = b.length();
    a.normalize();
    b.normalize();
    const theta = Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1));
    if (theta > 2.8) {
      result.push(point.clone());
      return;
    }
    const cut = Math.min(radius / Math.tan(theta / 2), lengthA * 0.48, lengthB * 0.48);
    const actualRadius = cut * Math.tan(theta / 2);
    const center = point.clone().add(a.clone().add(b).normalize().multiplyScalar(actualRadius / Math.sin(theta / 2)));
    const start = point.clone().addScaledVector(a, cut).sub(center);
    const end = point.clone().addScaledVector(b, cut).sub(center);
    const startAngle = Math.atan2(start.y, start.x);
    let delta = Math.atan2(end.y, end.x) - startAngle;
    if (delta > Math.PI) delta -= Math.PI * 2;
    if (delta < -Math.PI) delta += Math.PI * 2;
    for (let k = 0; k <= segments; k += 1) {
      const angle = startAngle + (delta * k) / segments;
      result.push(v2(center.x + Math.cos(angle) * actualRadius, center.y + Math.sin(angle) * actualRadius));
    }
  });
  return dedupe(result);
}

function strokeOutline(rawPoints, half, radius) {
  const points = dedupe(rawPoints);
  const last = points.length - 1;
  const tangents = points.map((_, i) =>
    points[Math.min(last, i + 1)].clone().sub(points[Math.max(0, i - 1)]).normalize()
  );
  const normals = tangents.map((t) => v2(-t.y, t.x));
  const outline = points.map((point, i) => point.clone().addScaledVector(normals[i], half));

  const cap = (point, normal, tangent) => {
    const steps = 6;
    for (let side = 0; side < 2; side += 1) {
      const sign = side === 0 ? 1 : -1;
      for (let k = 0; k <= steps; k += 1) {
        const angle = ((side === 0 ? k : steps - k) / steps) * (Math.PI / 2);
        outline.push(
          point.clone()
            .addScaledVector(normal, sign * (half - radius + radius * Math.cos(angle)))
            .addScaledVector(tangent, radius * Math.sin(angle))
        );
      }
    }
  };

  cap(points[last], normals[last], tangents[last]);
  for (let i = last; i >= 0; i -= 1) outline.push(points[i].clone().addScaledVector(normals[i], -half));
  cap(points[0], normals[0].clone().negate(), tangents[0].clone().negate());
  return dedupe(outline);
}

function letterDefinitions() {
  const spine = [
    ...arc(4.5, 6.9, 1.9, 32, 90, 8),
    ...arc(3.1, 6.9, 1.9, 90, 270, 20),
    ...arc(4.5, 3.1, 1.9, 90, -90, 20),
    ...arc(3.1, 3.1, 1.9, -90, -148, 8)
  ];
  return [
    { name: 'S', width: 7.6, gap: 0.3, outline: strokeOutline(spine, 1.2, 0.6), holes: [] },
    {
      name: 'A', width: 9.6, gap: 0.75,
      outline: fillet([v2(0, 0), v2(3.4, 10), v2(6.2, 10), v2(9.6, 0), v2(7, 0), v2(6.354, 1.9), v2(3.246, 1.9), v2(2.6, 0)], 0.6),
      holes: [fillet([v2(3.926, 3.9), v2(5.674, 3.9), v2(4.8, 6.47)], 0.3)]
    },
    {
      name: 'D', width: 9, gap: 0.9,
      outline: fillet(dedupe([v2(0, 0), v2(0, 10), ...arc(4, 5, 5, 90, -90, 28)]), 0.6),
      holes: [fillet(dedupe([v2(2.5, 2.4), v2(2.5, 7.6), ...arc(4, 5, 2.6, 90, -90, 24)]), 0.45)]
    },
    { name: 'I', width: 2.6, gap: 0.9, outline: fillet([v2(0, 0), v2(0, 10), v2(2.6, 10), v2(2.6, 0)], 0.6), holes: [] },
    {
      name: 'K', width: 9.1, gap: 0,
      outline: fillet([
        v2(0, 0), v2(0, 10), v2(2.6, 10), v2(2.6, 6.45), v2(5.6, 10), v2(8.8, 10),
        v2(5, 5.5), v2(9.1, 0), v2(5.9, 0), v2(3.3, 3.49), v2(2.6, 2.66), v2(2.6, 0)
      ], 0.6),
      holes: []
    }
  ];
}

function rimGeometry(points, offsetX, scale, segments) {
  const dense = [];
  points.forEach((point, i) => {
    const next = points[(i + 1) % points.length];
    const pieces = Math.max(1, Math.ceil(point.distanceTo(next) / 0.6));
    for (let k = 0; k < pieces; k += 1) {
      const p = point.clone().lerp(next, k / pieces);
      dense.push(new THREE.Vector3((p.x - offsetX) * scale, (p.y - 5) * scale, 0));
    }
  });
  const curve = new THREE.CatmullRomCurve3(dense, true);
  curve.arcLengthDivisions = 600;
  return new THREE.TubeGeometry(curve, segments, 0.021, 6, true);
}

const WORD_SCALE = 0.2;

function createWord(glassMaterial, chromeMaterial, mobile) {
  const definitions = letterDefinitions();
  const total = definitions.reduce((sum, letter) => sum + letter.width + letter.gap, 0);
  const word = new THREE.Group();
  const letters = [];
  let cursor = -total / 2;

  definitions.forEach((letter) => {
    const shape = new THREE.Shape(letter.outline);
    letter.holes.forEach((hole) => shape.holes.push(new THREE.Path(hole)));
    let geometry = new THREE.ExtrudeGeometry(shape, {
      depth: 1.5, steps: 1, curveSegments: 1, bevelEnabled: true,
      bevelThickness: 0.5, bevelSize: 0.46, bevelOffset: -0.46, bevelSegments: mobile ? 4 : 7
    });
    geometry.translate(-letter.width / 2, -5, -0.75);
    geometry = toCreasedNormals(geometry, 0.62);
    geometry.scale(WORD_SCALE, WORD_SCALE, WORD_SCALE);

    const group = new THREE.Group();
    group.add(new THREE.Mesh(geometry, glassMaterial));
    [letter.outline, ...letter.holes].forEach((path) => {
      group.add(new THREE.Mesh(rimGeometry(path, letter.width / 2, WORD_SCALE, mobile ? 130 : 230), chromeMaterial));
    });
    const x = (cursor + letter.width / 2) * WORD_SCALE;
    group.position.x = x;
    word.add(group);
    letters.push({ group, x });
    cursor += letter.width + letter.gap;
  });

  return { word, letters, width: total * WORD_SCALE };
}

/* ------------------------------------------------------------------ */
/* Studio objects                                                      */
/* ------------------------------------------------------------------ */

function createEnvironment(renderer) {
  const generator = new THREE.PMREMGenerator(renderer);
  const studio = new THREE.Scene();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const materials = [];
  const panel = (color, intensity, position, scale, side = THREE.FrontSide) => {
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side });
    const mesh = new THREE.Mesh(box, material);
    mesh.position.set(...position);
    mesh.scale.set(...scale);
    studio.add(mesh);
    materials.push(material);
  };

  panel('#e4e6ec', 0.82, [0, 0, 0], [20, 20, 20], THREE.BackSide);
  // Softboxes make the bright, hard-edged highlights.
  panel('#ffffff', 9, [0, 9.3, 1], [10, 0.2, 4]);
  panel('#f2f7ff', 8, [-9.3, 3, 3], [0.2, 7, 1.5]);
  panel('#fff3e4', 7, [9.3, 2, 4], [0.2, 8, 1.2]);
  panel('#ffffff', 4, [2, 3, 9.3], [2.4, 5, 0.2]);
  // Black flags draw dark edges, so clear glass stays visible on white.
  panel('#060608', 1, [-9.1, 0, -1.4], [0.2, 18, 2.4]);
  panel('#060608', 1, [9.1, 0, -1.2], [0.2, 18, 2.2]);
  panel('#0a0a0d', 1, [0, -9.1, -2], [18, 0.2, 3]);
  panel('#0a0a0d', 1, [-5, 1, -9.1], [1.1, 18, 0.2]);
  panel('#0a0a0d', 1, [5.5, 1, -9.1], [1.1, 18, 0.2]);
  // Small colour cards tint the rims.
  panel('#1a16f0', 2.4, [-6, -5, 7], [2.4, 1.2, 0.2]);
  panel('#ff6a13', 2.4, [7, -4, 6], [1.6, 2, 0.2]);

  const target = generator.fromScene(studio, 0.012);
  generator.dispose();
  box.dispose();
  materials.forEach((material) => material.dispose());
  return target;
}

function createPlates(maxAnisotropy) {
  const size = 2.15;
  const h = size / 2;
  const shape = new THREE.Shape(fillet([v2(-h, -h), v2(-h, h), v2(h, h), v2(h, -h)], 0.24, 8));
  const geometry = new THREE.ShapeGeometry(shape);
  const position = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < position.count; i += 1) {
    uv.setXY(i, position.getX(i) / size + 0.5, position.getY(i) / size + 0.5);
  }

  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const shadowContext = shadowCanvas.getContext('2d');
  shadowContext.shadowColor = 'rgba(20,22,44,1)';
  shadowContext.shadowBlur = 20;
  shadowContext.shadowOffsetX = 200;
  shadowContext.fillStyle = '#000';
  shadowContext.fillRect(-172, 28, 72, 72);
  const shadowTexture = new THREE.CanvasTexture(shadowCanvas);
  shadowTexture.colorSpace = THREE.SRGBColorSpace;
  const shadowMaterial = new THREE.MeshBasicMaterial({
    map: shadowTexture, transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false
  });
  const shadowGeometry = new THREE.PlaneGeometry(size * 1.72, size * 1.72);

  const group = new THREE.Group();
  const formats = ['fbx', 'zip', 'mp4', 'blend', 'aep', 'c4d', 'obj'];
  const plates = formats.map((format, i) => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    drawAssetArt(canvas.getContext('2d'), 512, 512, format, 11 + i * 7, 2.2 + i * 0.6);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, maxAnisotropy);
    const material = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, toneMapped: false });
    const plate = new THREE.Group();
    plate.add(new THREE.Mesh(geometry, material));
    const shadow = new THREE.Mesh(shadowGeometry, shadowMaterial);
    shadow.position.set(0.02, -0.12, -0.03);
    plate.add(shadow);
    group.add(plate);
    return plate;
  });
  return { group, plates };
}

// Projects a sphere onto the surface where the summed metaball field equals one.
function createMetaball() {
  const geometry = new THREE.SphereGeometry(1, 56, 40);
  geometry.deleteAttribute('uv');
  geometry.deleteAttribute('normal');
  const balls = [
    [0, 0, 0, 0.36],
    [0.38, 0.24, 0.05, 0.25],
    [-0.32, 0.3, 0.1, 0.21],
    [-0.06, -0.42, -0.05, 0.25]
  ];
  const position = geometry.attributes.position;
  const direction = new THREE.Vector3();
  const field = (t) =>
    balls.reduce((sum, [x, y, z, r]) => {
      const dx = direction.x * t - x;
      const dy = direction.y * t - y;
      const dz = direction.z * t - z;
      return sum + (r * r) / Math.max(1e-5, dx * dx + dy * dy + dz * dz);
    }, 0);
  for (let i = 0; i < position.count; i += 1) {
    direction.fromBufferAttribute(position, i).normalize();
    let inside = 0.02;
    let outside = 3;
    for (let k = 0; k < 22; k += 1) {
      const middle = (inside + outside) / 2;
      if (field(middle) > 1) inside = middle;
      else outside = middle;
    }
    position.setXYZ(i, direction.x * inside, direction.y * inside, direction.z * inside);
  }
  const smooth = mergeVertices(geometry, 0.0005);
  smooth.computeVertexNormals();
  geometry.dispose();
  return smooth;
}

function createBokeh(count) {
  const palette = ['#ffffff', '#ffffff', '#ffffff', '#c9cddd', '#1a16f0', '#e06a17', '#b31fe6', '#2c7a50'];
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const color = new THREE.Color();
  const random = (n) => {
    const value = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return value - Math.floor(value);
  };
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (random(i) - 0.5) * 13;
    positions[i * 3 + 1] = (random(i + 100) - 0.5) * 12;
    positions[i * 3 + 2] = -5 + random(i + 200) * 9;
    color.set(palette[i % palette.length]);
    colors.set([color.r, color.g, color.b], i * 3);
    sizes[i] = 0.035 + random(i + 300) * 0.06;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  const material = new THREE.ShaderMaterial({
    vertexShader: BOKEH_VERTEX,
    fragmentShader: BOKEH_FRAGMENT,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: { uTime: { value: 0 }, uCameraY: { value: 0 }, uFocus: { value: 9 }, uPixels: { value: 1 } }
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return points;
}

const clamp01 = (value) => Math.min(1, Math.max(0, value));
const easeOutQuint = (value) => 1 - Math.pow(1 - clamp01(value), 5);
const easeOutBack = (value) => {
  const x = clamp01(value) - 1;
  return 1 + 2.1 * x * x * x + 1.1 * x * x;
};

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

export default function LiquidGlassScene({ onUnavailable }) {
  const containerRef = useRef(null);
  const unavailableRef = useRef(onUnavailable);
  unavailableRef.current = onUnavailable;

  useEffect(() => {
    const container = containerRef.current;
    const mobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 720;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: !mobile, powerPreference: 'high-performance' });
    } catch {
      unavailableRef.current?.();
      return undefined;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.setClearColor('#f0f0f3', 1);
    renderer.transmissionResolutionScale = mobile ? 0.6 : 0.85;
    renderer.domElement.style.cssText = 'display:block;width:100%;height:100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 60);
    const cameraDistance = 9;
    const environment = createEnvironment(renderer);
    scene.environment = environment.texture;

    // The studio renders once at low resolution, then feeds both the screen and the glass refraction pass.
    const canUseHalfFloat =
      renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
    const studioTarget = new THREE.WebGLRenderTarget(2, 2, {
      depthBuffer: false,
      type: canUseHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType
    });
    const quadGeometry = new THREE.PlaneGeometry(2, 2);
    const studioMaterial = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: STUDIO_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        uTime: { value: 0 },
        uAspect: { value: 1 },
        uScroll: { value: 0 },
        uPointer: { value: new THREE.Vector2() },
        uHero: { value: new THREE.Vector2(0.25, 1) }
      }
    });
    const studioScene = new THREE.Scene();
    const studioQuad = new THREE.Mesh(quadGeometry, studioMaterial);
    studioQuad.frustumCulled = false;
    studioScene.add(studioQuad);

    const backdropMaterial = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: COPY_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: { uMap: { value: studioTarget.texture } }
    });
    const backdrop = new THREE.Mesh(quadGeometry, backdropMaterial);
    backdrop.frustumCulled = false;
    backdrop.renderOrder = -100;
    scene.add(backdrop);

    const createGlass = (options = {}) =>
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        transmission: 1,
        ior: 1.48,
        thickness: 0.9,
        roughness: 0.03,
        metalness: 0,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        iridescence: 0.35,
        iridescenceIOR: 1.3,
        iridescenceThicknessRange: [120, 420],
        dispersion: mobile ? 0 : 4,
        attenuationColor: '#dbe6ff',
        attenuationDistance: 4,
        envMapIntensity: 1.15,
        ...options
      });
    const chrome = new THREE.MeshStandardMaterial({ color: '#626570', metalness: 1, roughness: 0.16, envMapIntensity: 1.2 });

    const hero = new THREE.Group();
    const { word, letters, width: wordWidth } = createWord(createGlass({ thickness: 0.8 }), chrome, mobile);
    const { group: fan, plates } = createPlates(renderer.capabilities.getMaxAnisotropy());
    hero.add(fan, word);
    scene.add(hero);

    const primitives = [];
    const addPrimitive = (object, material, fx, y, z, spin) => {
      scene.add(object);
      primitives.push({ object, material, fx, y, z, spin, phase: primitives.length * 1.7 });
    };

    const knotMaterial = createGlass({ thickness: 0.55 });
    addPrimitive(
      new THREE.Mesh(new THREE.TorusKnotGeometry(0.46, 0.155, mobile ? 120 : 200, mobile ? 16 : 28, 2, 3), knotMaterial),
      knotMaterial, -0.84, 2.15, -1.7, [0.16, 0.22]
    );
    const crystalMaterial = createGlass({ thickness: 1.1, flatShading: true });
    addPrimitive(new THREE.Mesh(new THREE.IcosahedronGeometry(0.46, 0), crystalMaterial), crystalMaterial, 0.94, -0.3, -0.4, [0.2, 0.28]);
    const blobMaterial = createGlass({ thickness: 1 });
    addPrimitive(new THREE.Mesh(createMetaball(), blobMaterial), blobMaterial, 0.78, 2.35, -2.2, [0.12, 0.18]);

    const lensMaterial = createGlass({ thickness: 1.2 });
    const lensGeometry = new THREE.SphereGeometry(0.56, 48, 32);
    lensGeometry.scale(1, 1, 0.24);
    const lens = new THREE.Group();
    lens.add(
      new THREE.Mesh(lensGeometry, lensMaterial),
      new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.045, 16, 72), chrome)
    );
    addPrimitive(lens, lensMaterial, -0.9, -4.1, -1, [0.18, 0.3]);

    if (!mobile) {
      [[-0.95, -0.35, 0.3, 0.17], [0.5, 2.5, -0.6, 0.13], [0.9, -5.2, -1.4, 0.3]].forEach(([fx, y, z, radius]) => {
        const material = createGlass({ thickness: radius * 2 });
        addPrimitive(new THREE.Mesh(new THREE.SphereGeometry(radius, 36, 24), material), material, fx, y, z, [0, 0.1]);
      });
    }

    const bokeh = createBokeh(mobile ? 20 : 38);
    scene.add(bokeh);

    const keyLight = new THREE.DirectionalLight('#ffffff', 2.2);
    scene.add(keyLight, keyLight.target);

    let viewportWidth = 1;
    let viewportHeight = 1;
    let visibleHeight = 1;
    let visibleWidth = 1;
    let wordFit = 1;
    let fanScale = 1;
    let fanSpacing = 1.24;
    let heroY = 0.75;
    let pixelRatio = Math.min(window.devicePixelRatio || 1, mobile ? 1.0 : 1.35);
    const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));

    const resize = () => {
      viewportWidth = Math.max(1, container.clientWidth);
      viewportHeight = Math.max(1, container.clientHeight);
      const aspect = viewportWidth / viewportHeight;
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(viewportWidth, viewportHeight, false);
      const studioScale = mobile ? 0.35 : 0.42;
      studioTarget.setSize(
        Math.max(2, Math.round(viewportWidth * Math.min(pixelRatio, 1.25) * studioScale)),
        Math.max(2, Math.round(viewportHeight * Math.min(pixelRatio, 1.25) * studioScale))
      );
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      visibleHeight = 2 * tangent * cameraDistance;
      visibleWidth = visibleHeight * aspect;
      const portrait = aspect < 0.82;
      wordFit = Math.min((visibleWidth * (portrait ? 0.88 : 0.79)) / wordWidth, 1.02);
      fanScale = portrait ? 1.7 : 1;
      fanSpacing = portrait ? 0.62 : 1.24;
      heroY = portrait ? 0.95 : 0.72;
      studioMaterial.uniforms.uAspect.value = aspect;
      bokeh.material.uniforms.uPixels.value = (viewportHeight * pixelRatio) / (2 * tangent);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();

    const pointerTarget = new THREE.Vector2(0.15, 0.2);
    const pointer = pointerTarget.clone();
    let lastPointerTime = -10000;
    const onPointer = (event) => {
      pointerTarget.set(
        (event.clientX / window.innerWidth) * 2 - 1,
        1 - (event.clientY / window.innerHeight) * 2
      );
      lastPointerTime = performance.now();
    };
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('pointerdown', onPointer, { passive: true });

    const clock = new THREE.Clock();
    const projected = new THREE.Vector3();
    let frame = 0;
    let time = 3;
    let intro = reduced ? 10 : 0;
    let scroll = window.scrollY;
    let sampleTime = 0;
    let sampleCount = 0;
    let warmup = 0;
    let frameIndex = 0;

    const render = () => {
      frame = requestAnimationFrame(render);
      if (document.hidden) return;
      frameIndex += 1;
      const rawDelta = clock.getDelta();
      // When scrolled past the hero, update ambient 3D background at ~30fps so file-grid scrolling stays locked at 60fps.
      if (window.scrollY > viewportHeight * 1.35 && frameIndex % 2 === 1) return;
      const delta = Math.min(rawDelta, 0.05);
      if (!reduced) time += delta;
      intro += delta;

      // Lower the resolution if this device cannot hold its frame rate.
      warmup += delta;
      if (warmup > 2.5 && rawDelta < 0.2) {
        sampleTime += rawDelta;
        sampleCount += 1;
        if (sampleCount === 60) {
          if (sampleTime / sampleCount > 0.021 && pixelRatio > 0.75) {
            pixelRatio = Math.max(0.75, pixelRatio * 0.84);
            resize();
          }
          sampleTime = 0;
          sampleCount = 0;
        }
      }

      if (!reduced && performance.now() - lastPointerTime > 4000) {
        pointerTarget.set(Math.sin(time * 0.35) * 0.55, 0.2 + Math.cos(time * 0.27) * 0.35);
      }
      pointer.lerp(pointerTarget, 1 - Math.exp(-5 * delta));
      scroll += (window.scrollY - scroll) * (1 - Math.exp(-18 * delta));
      const progress = scroll / viewportHeight;
      const cameraY = -scroll * (visibleHeight / viewportHeight) * 0.92;

      camera.position.set(pointer.x * 0.34, cameraY + pointer.y * 0.2, cameraDistance);
      camera.lookAt(0, cameraY, 0);
      camera.updateMatrixWorld();
      keyLight.position.set(pointer.x * 5 - 1, cameraY + 3 + pointer.y * 3, 6);
      keyLight.target.position.set(0, cameraY, 0);

      hero.visible = progress < 1.5;
      if (hero.visible) {
        hero.position.set(0, heroY, -progress * 1.4);
        hero.scale.setScalar(wordFit);
        word.rotation.set(-pointer.y * 0.17 - progress * 0.45, pointer.x * 0.27, 0);
        fan.rotation.set(-pointer.y * 0.08, pointer.x * 0.13, 0);
        fan.position.set(-pointer.x * 0.12, -0.05, -1.35);
        fan.scale.setScalar(fanScale);

        const localX = (pointer.x * visibleWidth) / 2 / wordFit;
        const localY = ((pointer.y * visibleHeight) / 2 - heroY) / wordFit;
        letters.forEach(({ group, x }, i) => {
          const arrival = easeOutQuint((intro - 0.25 - i * 0.11) / 1.3);
          const dx = localX - x;
          const proximity = Math.exp(-dx * dx * 0.55 - localY * localY * 0.3);
          group.position.y = (1 - arrival) * -1.6 + Math.sin(time * 0.85 + i * 0.75) * 0.035;
          group.position.z = proximity * 0.38;
          group.rotation.x = (1 - arrival) * 1.35;
          group.rotation.y = THREE.MathUtils.clamp(dx, -1.5, 1.5) * proximity * 0.16;
          group.scale.setScalar(Math.max(0.001, arrival));
        });

        // One card becomes a stack, then a fan. Scrolling gathers it again.
        const spread = easeOutBack((intro - 0.15) / 1.55) * (1 - clamp01(progress * 1.25) * 0.65);
        const opening = easeOutQuint(intro / 0.9);
        plates.forEach((plate, i) => {
          const offset = i - 3;
          plate.position.set(
            offset * fanSpacing * spread,
            -offset * offset * 0.045 * spread + Math.sin(time * 0.7 + i * 0.8) * 0.025,
            i * 0.065
          );
          plate.rotation.z = -offset * 0.055 * spread + (1 - spread) * (0.3 - i * 0.035);
          plate.rotation.y = -offset * 0.045 * spread;
          plate.scale.setScalar(Math.max(0.001, opening));
        });
      }

      const focus = cameraDistance + clamp01(progress) * 1.5;
      primitives.forEach((item) => {
        const wrapped = THREE.MathUtils.euclideanModulo(item.y - cameraY + 6, 12) - 6;
        const halfWidth = tangent * (cameraDistance - item.z) * camera.aspect;
        item.object.position.set(
          item.fx * halfWidth + pointer.x * item.z * 0.05,
          wrapped + cameraY + Math.sin(time * 0.6 + item.phase) * 0.09,
          item.z
        );
        item.object.rotation.x = time * item.spin[0] + item.phase + pointer.y * 0.25;
        item.object.rotation.y = time * item.spin[1] + item.phase * 0.6 + pointer.x * 0.35;
        const depth = cameraDistance - item.z;
        item.material.roughness = 0.03 + Math.min(0.15, Math.abs(depth - focus) * 0.045);
      });

      projected.copy(hero.position).project(camera);
      studioMaterial.uniforms.uTime.value = time;
      studioMaterial.uniforms.uScroll.value = -progress * 0.55;
      studioMaterial.uniforms.uPointer.value.copy(pointer);
      studioMaterial.uniforms.uHero.value.set(projected.y, clamp01(1 - progress));
      bokeh.material.uniforms.uTime.value = time;
      bokeh.material.uniforms.uCameraY.value = cameraY;
      bokeh.material.uniforms.uFocus.value = focus;

      renderer.setRenderTarget(studioTarget);
      renderer.render(studioScene, camera);
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    };
    render();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerdown', onPointer);
      const disposed = new Set();
      const dispose = (resource) => {
        if (resource && !disposed.has(resource)) {
          disposed.add(resource);
          resource.dispose();
        }
      };
      [scene, studioScene].forEach((root) =>
        root.traverse((object) => {
          dispose(object.geometry);
          if (object.material) {
            dispose(object.material.map);
            dispose(object.material);
          }
        })
      );
      studioTarget.dispose();
      environment.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={containerRef} aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-0 h-[100lvh]" />;
}
