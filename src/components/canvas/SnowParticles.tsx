'use client';
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { useStoryStore } from '@/store/useStoryStore';

const SNOW_MODEL_PATH = '/updated_snow.glb';
const DRACO_PATH = '/draco/';

useGLTF.preload(SNOW_MODEL_PATH, DRACO_PATH);

const CRYSTAL_COUNT = 240;
const BOKEH_COUNT = 650;

const CAMERA_Z = 10.0;
const TAN_HALF_FOV = Math.tan((55 * Math.PI) / 360); // 0.520567
const MAX_ASPECT = 2.35; // Covers ultrawide 21:9 (2.333) without edge clipping

// Tier 1 (3D crystal) near-camera fade band (camera at z = 10)
const CRYSTAL_Z_FADE_START = 4.5;
const CRYSTAL_Z_FADE_END = 7.2;

const TWO_PI = Math.PI * 2;
const IDENTITY_MATRIX = new THREE.Matrix4();

const smoothstep = (x: number) => x * x * (3 - 2 * x);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

const crystalCacheKey = () => 'snow-crystal-v2';

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

// ───────────────────────────────────────────────────────────────────────────
//  Procedural radial glow texture for Tier 2 atmospheric bokeh flakes
// ───────────────────────────────────────────────────────────────────────────
function createSnowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  glow.addColorStop(0.0, 'rgba(225, 244, 255, 1.0)');
  glow.addColorStop(0.20, 'rgba(205, 232, 255, 0.92)');
  glow.addColorStop(0.45, 'rgba(170, 212, 255, 0.50)');
  glow.addColorStop(0.70, 'rgba(140, 190, 255, 0.16)');
  glow.addColorStop(1.0, 'rgba(120, 170, 255, 0.0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  const spec = ctx.createRadialGradient(46, 46, 0, 46, 46, 16);
  spec.addColorStop(0.0, 'rgba(255, 255, 255, 0.85)');
  spec.addColorStop(0.5, 'rgba(255, 255, 255, 0.25)');
  spec.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = spec;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

// ───────────────────────────────────────────────────────────────────────────
//  Build normalized 1.0-unit geometry from public/updated_snow.glb
//  + static InstancedBufferAttributes for GPU-driven motion & melt
// ───────────────────────────────────────────────────────────────────────────
function buildCrystalGeometry(sourceScene: THREE.Group, count: number): THREE.BufferGeometry | null {
  let sourceGeometry: THREE.BufferGeometry | null = null;
  let sourceMatrix = new THREE.Matrix4();

  sourceScene.updateMatrixWorld(true);
  sourceScene.traverse((obj) => {
    if (!sourceGeometry && (obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      sourceGeometry = mesh.geometry;
      sourceMatrix = mesh.matrixWorld.clone();
    }
  });

  if (!sourceGeometry) return null;

  const geom = (sourceGeometry as THREE.BufferGeometry).clone();
  geom.applyMatrix4(sourceMatrix);
  if (!geom.hasAttribute('normal')) {
    geom.computeVertexNormals();
  }

  // Normalize raw Blender meters (~0.0153 x 0.0174 x 0.0006) to maxSpan = 1.0
  // with 1.8x Z extrusion boost so side bevels catch visible edge reflections
  const posAttr = geom.getAttribute('position') as THREE.BufferAttribute;
  const box = new THREE.Box3().setFromBufferAttribute(posAttr);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const maxSpan = Math.max(size.x, size.y, size.z) || 1;
  const inv = 1.0 / maxSpan;
  geom.translate(-center.x, -center.y, -center.z);
  geom.applyMatrix4(new THREE.Matrix4().makeScale(inv, inv, inv * 1.8));
  geom.computeBoundingSphere();

  const rand = mulberry32(20260405);
  const aBasePos = new Float32Array(count * 3);
  const aScaleTilt = new Float32Array(count * 4);
  const aMotion = new Float32Array(count * 4);
  const aPhase = new Float32Array(count * 4);
  const aTumble = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    // Frustum-cone sqrt(u) depth sampling: zBase in [-6.0, +5.8] (dBase in [4.2, 16.0])
    const dBase = 4.2 + 11.8 * Math.sqrt(rand());
    const zBase = CAMERA_Z - dBase;
    const hx = dBase * TAN_HALF_FOV * MAX_ASPECT + 1.8;
    const hy = dBase * TAN_HALF_FOV + 1.4;

    aBasePos[i * 3] = (rand() * 2 - 1) * hx;
    aBasePos[i * 3 + 1] = (rand() * 2 - 1) * hy;
    aBasePos[i * 3 + 2] = zBase;

    const isHero = rand() < 0.22;
    const scale = isHero ? 0.40 + rand() * 0.22 : 0.19 + rand() * 0.16;
    aScaleTilt[i * 4] = scale;
    aScaleTilt[i * 4 + 1] = (rand() - 0.5) * 1.25;
    aScaleTilt[i * 4 + 2] = (rand() - 0.5) * 1.35;
    aScaleTilt[i * 4 + 3] = rand() * TWO_PI;

    aMotion[i * 4] = 0.46 + ((scale - 0.19) / 0.43) * 1.15 + rand() * 0.35;
    aMotion[i * 4 + 1] = 0.30 + rand() * 0.75;
    aMotion[i * 4 + 2] = 0.25 + rand() * 0.75;
    aMotion[i * 4 + 3] = 0.20 + rand() * 0.55;

    aPhase[i * 4] = rand() * TWO_PI;
    aPhase[i * 4 + 1] = rand() * TWO_PI;
    aPhase[i * 4 + 2] = 0.55 + rand() * 1.15;
    aPhase[i * 4 + 3] = 0.35 + rand() * 0.11; // Individual crystal melt across [0.325, 0.485]

    aTumble[i * 4] = (rand() - 0.5) * 1.25;
    aTumble[i * 4 + 1] = (rand() - 0.5) * 1.90;
    aTumble[i * 4 + 2] = (rand() - 0.5) * 1.60;
    aTumble[i * 4 + 3] = 0.14 + rand() * 0.32;
  }

  const baseAttr = new THREE.InstancedBufferAttribute(aBasePos, 3);
  const scaleTiltAttr = new THREE.InstancedBufferAttribute(aScaleTilt, 4);
  const motionAttr = new THREE.InstancedBufferAttribute(aMotion, 4);
  const phaseAttr = new THREE.InstancedBufferAttribute(aPhase, 4);
  const tumbleAttr = new THREE.InstancedBufferAttribute(aTumble, 4);

  baseAttr.setUsage(THREE.StaticDrawUsage);
  scaleTiltAttr.setUsage(THREE.StaticDrawUsage);
  motionAttr.setUsage(THREE.StaticDrawUsage);
  phaseAttr.setUsage(THREE.StaticDrawUsage);
  tumbleAttr.setUsage(THREE.StaticDrawUsage);

  geom.setAttribute('aBasePos', baseAttr);
  geom.setAttribute('aScaleTilt', scaleTiltAttr);
  geom.setAttribute('aMotion', motionAttr);
  geom.setAttribute('aPhase', phaseAttr);
  geom.setAttribute('aTumble', tumbleAttr);

  return geom;
}

// ───────────────────────────────────────────────────────────────────────────
//  Tier 1: 240 3D Snowflake Crystals (GPU InstancedMesh + MeshStandard PBR)
// ───────────────────────────────────────────────────────────────────────────
function SnowCrystals3D({ crystalCount = CRYSTAL_COUNT }: { crystalCount?: number }) {
  const { scene } = useGLTF(SNOW_MODEL_PATH, DRACO_PATH);
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const smoothProgRef = useRef<number | null>(null);
  const motionTimeRef = useRef(0);
  const fallAccumRef = useRef(0);
  const windAccumRef = useRef(0);

  const uniformsRef = useRef({
    uMotionTime: { value: 0 },
    uFallAccum: { value: 0 },
    uWindAccum: { value: 0 },
    uProgress: { value: 0 },
  });

  const geometry = useMemo(() => buildCrystalGeometry(scene, crystalCount), [scene, crystalCount]);

  useEffect(() => {
    return () => {
      geometry?.dispose();
    };
  }, [geometry]);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    for (let i = 0; i < crystalCount; i++) {
      mesh.setMatrixAt(i, IDENTITY_MATRIX);
    }
    mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    mesh.instanceMatrix.needsUpdate = true;
  }, [geometry, crystalCount]);

  const handleBeforeCompile = useCallback((shader: THREE.WebGLProgramParametersWithUniforms) => {
    const u = uniformsRef.current;
    shader.uniforms.uMotionTime = u.uMotionTime;
    shader.uniforms.uFallAccum = u.uFallAccum;
    shader.uniforms.uWindAccum = u.uWindAccum;
    shader.uniforms.uProgress = u.uProgress;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */`
        #include <common>
        attribute vec3 aBasePos;
        attribute vec4 aScaleTilt;
        attribute vec4 aMotion;
        attribute vec4 aPhase;
        attribute vec4 aTumble;

        uniform float uMotionTime;
        uniform float uFallAccum;
        uniform float uWindAccum;
        uniform float uProgress;

        varying vec4 vSnowLocal;
        varying vec3 vCrystalRight;
        varying vec3 vCrystalUp;
        varying vec3 vCrystalFront;

        mat3 snowRotX(float a) {
          float c = cos(a);
          float s = sin(a);
          return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c);
        }
        mat3 snowRotY(float a) {
          float c = cos(a);
          float s = sin(a);
          return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
        }
        mat3 snowRotZ(float a) {
          float c = cos(a);
          float s = sin(a);
          return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0);
        }
        `
      )
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */`
        #include <beginnormal_vertex>
        float snowAx = aScaleTilt.y + uMotionTime * aTumble.x + 0.16 * sin(uMotionTime * aPhase.z + aPhase.x);
        float snowAy = aScaleTilt.z + uMotionTime * aTumble.y;
        float snowAz = aScaleTilt.w + uMotionTime * aTumble.z + 0.20 * cos(uMotionTime * aPhase.z * 0.8 + aPhase.y);
        mat3 snowRot = snowRotY(snowAy) * snowRotX(snowAx) * snowRotZ(snowAz);
        objectNormal = snowRot * objectNormal;

        mat3 crystalMV = mat3(modelViewMatrix) * snowRot;
        vCrystalRight = crystalMV[0];
        vCrystalUp = crystalMV[1];
        vCrystalFront = crystalMV[2];
        vSnowLocal = vec4(position, abs(normal.z) > 0.7 ? sign(normal.z) : 0.0);
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */`
        #include <begin_vertex>
        float dBase = ${CAMERA_Z.toFixed(1)} - aBasePos.z;
        float spanX = 2.0 * (dBase * ${TAN_HALF_FOV.toFixed(6)} * ${MAX_ASPECT.toFixed(2)} + 1.8);
        float spanY = 2.0 * (dBase * ${TAN_HALF_FOV.toFixed(6)} + 1.4);
        float halfX = 0.5 * spanX;
        float halfY = 0.5 * spanY;

        float dispX = uWindAccum + sin(uMotionTime * aMotion.y + aPhase.x) * aMotion.z;
        float dispY = -aMotion.x * uFallAccum;

        vec3 snowCenter = vec3(
          mod(aBasePos.x + dispX + halfX, spanX) - halfX,
          mod(aBasePos.y + dispY + halfY, spanY) - halfY,
          aBasePos.z + cos(uMotionTime * aMotion.w + aPhase.y) * aTumble.w
        );

        float zFade = 1.0 - smoothstep(${CRYSTAL_Z_FADE_START.toFixed(1)}, ${CRYSTAL_Z_FADE_END.toFixed(1)}, snowCenter.z);
        float springMelt = 1.0 - smoothstep(aPhase.w - 0.025, aPhase.w + 0.025, uProgress);
        float finalScale = aScaleTilt.x * zFade * springMelt;

        transformed = (snowRot * (transformed * finalScale)) + snowCenter;
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */`
        #include <common>
        varying vec4 vSnowLocal;
        varying vec3 vCrystalRight;
        varying vec3 vCrystalUp;
        varying vec3 vCrystalFront;
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */`
        #include <normal_fragment_maps>
        if (abs(vSnowLocal.w) > 0.5) {
          float theta = atan(vSnowLocal.y, vSnowLocal.x);
          float sectorTheta = floor(theta / (PI / 3.0)) * (PI / 3.0) + (PI / 6.0);
          vec2 spine = vec2(cos(sectorTheta), sin(sectorTheta));
          vec2 perp = vec2(-spine.y, spine.x);
          float along = dot(vSnowLocal.xy, spine);
          float across = dot(vSnowLocal.xy, perp);

          float bevelAcross = clamp(across * 36.0, -1.0, 1.0) * 0.42;
          float bevelAlong = sin(along * 34.0) * 0.16;
          vec3 localFacetN = normalize(vec3(perp * bevelAcross + spine * bevelAlong, vSnowLocal.w));

          vec3 cRight = normalize(vCrystalRight);
          vec3 cUp = normalize(vCrystalUp);
          vec3 cFront = normalize(vCrystalFront);
          normal = normalize(localFacetN.x * cRight + localFacetN.y * cUp + localFacetN.z * cFront);
        }
        `
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */`
        #include <emissivemap_fragment>
        vec3 snowViewDir = normalize(vViewPosition);
        float fresnelFacet = pow(1.0 - clamp(abs(dot(normal, snowViewDir)), 0.0, 1.0), 2.3);
        float isEdgeWall = 1.0 - abs(vSnowLocal.w);
        float radialTip = smoothstep(0.16, 0.50, length(vSnowLocal.xy));

        vec3 reflDir = reflect(-snowViewDir, normal);
        float glintPrimary = pow(max(dot(reflDir, normalize(vec3(0.32, 0.44, 0.84))), 0.0), 42.0);
        float glintSecondary = pow(max(dot(reflDir, normalize(vec3(-0.46, 0.36, 0.81))), 0.0), 34.0);
        float coatGlint = pow(max(dot(reflect(-snowViewDir, nonPerturbedNormal), normalize(vec3(0.28, 0.52, 0.81))), 0.0), 56.0);

        vec3 iceRimTint = mix(vec3(0.45, 0.78, 1.0), vec3(0.88, 0.96, 1.0), radialTip);
        totalEmissiveRadiance += iceRimTint * fresnelFacet * (0.28 + 0.38 * isEdgeWall);
        totalEmissiveRadiance += vec3(0.95, 0.98, 1.0) * (glintPrimary * 1.9 + coatGlint * 1.5);
        totalEmissiveRadiance += vec3(0.68, 0.88, 1.0) * (glintSecondary * 1.25);
        `
      );
  }, []);

  useFrame((_, delta) => {
    const mesh = meshRef.current;
    if (!mesh) return;

    const dt = Math.min(delta, 0.05);
    const raw = useStoryStore.getState().scrollProgress;
    if (smoothProgRef.current === null) {
      smoothProgRef.current = raw;
    } else {
      const alpha = 1 - Math.exp(-dt / 0.18);
      smoothProgRef.current += (raw - smoothProgRef.current) * alpha;
    }
    const p = smoothProgRef.current;

    if (p >= 0.485) {
      mesh.visible = false;
      return;
    }
    mesh.visible = true;

    const slowFactor = 1 - smoothstep(clamp01(p / 0.45));
    const speedMult = 0.04 + 0.96 * slowFactor;

    motionTimeRef.current += dt * speedMult;
    fallAccumRef.current += dt * speedMult;

    const t = motionTimeRef.current;
    const wx = 0.16 + 0.14 * Math.sin(t * 0.42) + 0.05 * Math.sin(t * 1.13 + 1.4);
    windAccumRef.current += wx * dt * speedMult;

    const u = uniformsRef.current;
    u.uMotionTime.value = motionTimeRef.current;
    u.uFallAccum.value = fallAccumRef.current;
    u.uWindAccum.value = windAccumRef.current;
    u.uProgress.value = p;
  });

  if (!geometry) return null;

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, undefined, crystalCount]}
      frustumCulled={false}
      castShadow={false}
      receiveShadow={false}
    >
      <meshPhysicalMaterial
        color="#a9cef5"
        roughness={0.14}
        metalness={0.34}
        clearcoat={1.0}
        clearcoatRoughness={0.04}
        ior={1.65}
        reflectivity={1.0}
        iridescence={0.75}
        iridescenceIOR={1.33}
        iridescenceThicknessRange={[180, 420]}
        envMapIntensity={1.85}
        emissive="#8cd6ff"
        emissiveIntensity={0.04}
        side={THREE.FrontSide}
        onBeforeCompile={handleBeforeCompile}
        customProgramCacheKey={crystalCacheKey}
      />
    </instancedMesh>
  );
}

// ───────────────────────────────────────────────────────────────────────────
//  Tier 2: 650 Distant Atmospheric Bokeh Flakes (GPU-wrapped Points)
// ───────────────────────────────────────────────────────────────────────────
function SnowBokehPoints({ bokehCount = BOKEH_COUNT }: { bokehCount?: number }) {
  const pointsRef = useRef<THREE.Points>(null);
  const matRef = useRef<THREE.ShaderMaterial>(null);

  const smoothProgRef = useRef<number | null>(null);
  const motionTimeRef = useRef(0);
  const fallAccumRef = useRef(0);
  const windAccumRef = useRef(0);

  const snowTexture = useMemo(() => {
    if (typeof document !== 'undefined') return createSnowTexture();
    return null;
  }, []);

  useEffect(() => {
    return () => {
      snowTexture?.dispose();
    };
  }, [snowTexture]);

  const { positions, sizes, motions, phases, extras } = useMemo(() => {
    const rand = mulberry32(8472913);
    const pos = new Float32Array(bokehCount * 3);
    const sz = new Float32Array(bokehCount);
    const mot = new Float32Array(bokehCount * 4);
    const ph = new Float32Array(bokehCount * 4);
    const ext = new Float32Array(bokehCount * 2);

    for (let i = 0; i < bokehCount; i++) {
      // Frustum-cone sqrt(u) sampling: zBase in [-22.0, -5.0] (dBase in [15.0, 32.0])
      const dBase = 15.0 + 17.0 * Math.sqrt(rand());
      const zBase = CAMERA_Z - dBase;
      const hx = dBase * TAN_HALF_FOV * MAX_ASPECT + 2.5;
      const hy = dBase * TAN_HALF_FOV + 2.5;

      pos[i * 3] = (rand() * 2 - 1) * hx;
      pos[i * 3 + 1] = (rand() * 2 - 1) * hy;
      pos[i * 3 + 2] = zBase;

      const radius = 0.15 + rand() * 0.19;
      sz[i] = radius;

      mot[i * 4] = 0.35 + Math.pow(radius / 0.34, 1.4) * 1.45;
      mot[i * 4 + 1] = 0.25 + rand() * 0.85;
      mot[i * 4 + 2] = 0.20 + rand() * 0.75;
      mot[i * 4 + 3] = 0.18 + rand() * 0.65;

      ph[i * 4] = rand() * TWO_PI;
      ph[i * 4 + 1] = rand() * TWO_PI;
      ph[i * 4 + 2] = 1.1 + rand() * 2.2;
      ph[i * 4 + 3] = rand() * TWO_PI;

      ext[i * 2] = 0.10 + rand() * 0.30; // swayAmpZ
      ext[i * 2 + 1] = 0.06 + rand() * 0.14; // turbAmp
    }

    return { positions: pos, sizes: sz, motions: mot, phases: ph, extras: ext };
  }, [bokehCount]);

  const shaderArgs = useMemo(() => ({
    uniforms: {
      u_texture: { value: snowTexture },
      u_opacity: { value: 0.70 },
      u_pixelRatio: { value: 1.0 },
      u_motionTime: { value: 0.0 },
      u_fallAccum: { value: 0.0 },
      u_windAccum: { value: 0.0 },
    },
    vertexShader: /* glsl */`
      attribute float a_size;
      attribute vec4 a_motion;
      attribute vec4 a_phase;
      attribute vec2 a_extra;

      uniform float u_pixelRatio;
      uniform float u_motionTime;
      uniform float u_fallAccum;
      uniform float u_windAccum;

      varying float v_depthAtten;
      varying float v_twinkle;

      void main() {
        float dBase = ${CAMERA_Z.toFixed(1)} - position.z;
        float spanX = 2.0 * (dBase * ${TAN_HALF_FOV.toFixed(6)} * ${MAX_ASPECT.toFixed(2)} + 2.5);
        float spanY = 2.0 * (dBase * ${TAN_HALF_FOV.toFixed(6)} + 2.5);
        float halfX = 0.5 * spanX;
        float halfY = 0.5 * spanY;

        float dispX = u_windAccum * 0.55
          + sin(u_motionTime * a_motion.y + a_phase.x) * a_motion.z
          + sin(u_motionTime * a_phase.z + a_phase.w) * a_extra.y;
        float dispY = -a_motion.x * u_fallAccum;

        vec3 wrappedPos = vec3(
          mod(position.x + dispX + halfX, spanX) - halfX,
          mod(position.y + dispY + halfY, spanY) - halfY,
          position.z + cos(u_motionTime * a_motion.w + a_phase.y) * a_extra.x
        );

        vec4 mvPosition = modelViewMatrix * vec4(wrappedPos, 1.0);
        float breath = 1.0 + 0.08 * sin(u_motionTime * a_phase.z * 0.7 + a_phase.w);
        float pxSize = a_size * breath * (460.0 / max(1.0, -mvPosition.z)) * u_pixelRatio;
        gl_PointSize = clamp(pxSize, 1.5 * u_pixelRatio, 26.0 * u_pixelRatio);

        v_depthAtten = mix(0.45, 1.0, smoothstep(32.0, 15.0, -mvPosition.z));
        v_twinkle = 0.70 + 0.30 * sin(u_motionTime * a_phase.z * 1.6 + a_phase.w) * sin(u_motionTime * a_phase.z * 0.7 + a_phase.x);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D u_texture;
      uniform float u_opacity;

      varying float v_depthAtten;
      varying float v_twinkle;

      void main() {
        vec2 uv = gl_PointCoord;
        float dist = distance(uv, vec2(0.5));
        if (dist > 0.5) discard;

        float alpha = 1.0 - smoothstep(0.18, 0.50, dist);
        alpha = pow(alpha, 1.5);
        float coreGlint = smoothstep(0.16, 0.0, dist) * 0.55;

        vec4 tex = texture2D(u_texture, uv);
        vec3 color = mix(vec3(0.68, 0.87, 1.0), vec3(1.0), tex.r * 0.82 + coreGlint);

        gl_FragColor = vec4(color, (alpha * tex.a + coreGlint * 0.6) * u_opacity * v_depthAtten * v_twinkle);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
  }), [snowTexture]);

  useFrame(({ gl }, delta) => {
    const points = pointsRef.current;
    const mat = matRef.current;
    if (!points || !mat) return;

    const dt = Math.min(delta, 0.05);
    const raw = useStoryStore.getState().scrollProgress;
    if (smoothProgRef.current === null) {
      smoothProgRef.current = raw;
    } else {
      const alpha = 1 - Math.exp(-dt / 0.18);
      smoothProgRef.current += (raw - smoothProgRef.current) * alpha;
    }
    const p = smoothProgRef.current;

    const fadeT = clamp01((p - 0.34) / 0.11);
    const targetOp = (1 - smoothstep(fadeT)) * 0.70;
    const u = mat.uniforms;
    const curOp = u.u_opacity.value as number;
    const nextOp = curOp + (targetOp - curOp) * Math.min(1, dt * 4);

    if (p >= 0.46 && nextOp <= 0.002) {
      points.visible = false;
      u.u_opacity.value = 0;
      return;
    }

    points.visible = true;
    u.u_opacity.value = nextOp;
    u.u_pixelRatio.value = gl.getPixelRatio();

    const slowFactor = 1 - smoothstep(clamp01(p / 0.45));
    const speedMult = 0.04 + 0.96 * slowFactor;

    motionTimeRef.current += dt * speedMult;
    fallAccumRef.current += dt * speedMult;

    const t = motionTimeRef.current;
    const wx = 0.16 + 0.14 * Math.sin(t * 0.42) + 0.05 * Math.sin(t * 1.13 + 1.4);
    windAccumRef.current += wx * dt * speedMult;

    u.u_motionTime.value = motionTimeRef.current;
    u.u_fallAccum.value = fallAccumRef.current;
    u.u_windAccum.value = windAccumRef.current;
  });

  return (
    <points ref={pointsRef} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-a_size" args={[sizes, 1]} />
        <bufferAttribute attach="attributes-a_motion" args={[motions, 4]} />
        <bufferAttribute attach="attributes-a_phase" args={[phases, 4]} />
        <bufferAttribute attach="attributes-a_extra" args={[extras, 2]} />
      </bufferGeometry>
      <shaderMaterial ref={matRef} args={[shaderArgs]} />
    </points>
  );
}

// ───────────────────────────────────────────────────────────────────────────
//  Hybrid Two-Tier Snow Layer: Instant Frame-1 Bokeh + Async 3D Crystals
// ───────────────────────────────────────────────────────────────────────────
export default function SnowParticles() {
  return (
    <>
      <SnowBokehPoints />
      <Suspense fallback={null}>
        <SnowCrystals3D />
      </Suspense>
    </>
  );
}
