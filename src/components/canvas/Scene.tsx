'use client';
import { memo, Suspense, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer, PerformanceMonitor } from '@react-three/drei';
import SnowParticles from './SnowParticles';
import CherryBlossomParticles from './CherryBlossomParticles';
import { useStoryStore } from '@/store/useStoryStore';
import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────
//  Sky colour palette — 7-stop gradient synced to story beats
// ─────────────────────────────────────────────────────────────
interface ColorStop {
  t: THREE.Color;
  at: number;
}

const SKY_STOPS: ColorStop[] = [
  { t: new THREE.Color('#08101f'), at: 0.00 },
  { t: new THREE.Color('#111e35'), at: 0.20 },
  { t: new THREE.Color('#1c1430'), at: 0.42 },
  { t: new THREE.Color('#7a3852'), at: 0.58 },
  { t: new THREE.Color('#f0b8c8'), at: 0.72 },
  { t: new THREE.Color('#eeb4c8'), at: 0.85 },
  { t: new THREE.Color('#e8a5bc'), at: 1.00 },
];

const WINTER_AMB = new THREE.Color('#1d2e4f');
const SPRING_AMB = new THREE.Color('#fff0e0');
const WINTER_SUN = new THREE.Color('#dcf0ff');
const SPRING_SUN = new THREE.Color('#ffe8b0');
const WINTER_RIM = new THREE.Color('#7cc8ff');
const SPRING_RIM = new THREE.Color('#ffe0a0');

const INITIAL_BG_ARGS: [string] = ['#08101f'];
const INITIAL_FOG_ARGS: [string, number] = ['#08101f', 0.032];
const ENV_BG_ARGS: [string] = ['#04091a'];

function sampleSky(t: number, out: THREE.Color): THREE.Color {
  t = Math.min(1, Math.max(0, t));
  for (let i = 1; i < SKY_STOPS.length; i++) {
    const prev = SKY_STOPS[i - 1];
    const curr = SKY_STOPS[i];
    if (t <= curr.at) {
      const local = (t - prev.at) / (curr.at - prev.at);
      const s = local * local * (3 - 2 * local);
      out.lerpColors(prev.t, curr.t, s);
      return out;
    }
  }
  out.copy(SKY_STOPS[SKY_STOPS.length - 1].t);
  return out;
}

// ─────────────────────────────────────────────────────────────
//  Local Procedural HDR Studio IBL — high-contrast Lightformers
//  over deep midnight sapphire backdrop for crisp crystal glints
// ─────────────────────────────────────────────────────────────
const ProceduralEnvironment = memo(function ProceduralEnvironment() {
  return (
    <Environment resolution={128} frames={1} background={false} environmentIntensity={1.25}>
      <color attach="background" args={ENV_BG_ARGS} />
      {/* Intense moonlight / key specular highlight */}
      <Lightformer
        form="rect"
        intensity={14.0}
        color="#ffffff"
        scale={[2.4, 2.4, 1]}
        position={[5, 6, 7]}
        target={[0, 0, 0]}
      />
      {/* Crisp zenith pinpoint sparkle */}
      <Lightformer
        form="circle"
        intensity={18.0}
        color="#e6f7ff"
        scale={[1.5, 1.5, 1]}
        position={[-3, 7, 6]}
        target={[0, 0, 0]}
      />
      {/* Narrow overhead cyan horizon reflection band */}
      <Lightformer
        form="rect"
        intensity={6.5}
        color="#c8ebff"
        scale={[14, 1.4, 1]}
        position={[0, 9, 1]}
        rotation={[Math.PI / 2, 0, 0]}
      />
      {/* Cool sapphire-silver rim kicker */}
      <Lightformer
        form="rect"
        intensity={7.5}
        color="#88c8ff"
        scale={[2.5, 10, 1]}
        position={[-8, 2, -3]}
        target={[0, 0, 0]}
      />
      {/* Soft rose-violet horizon prism accent */}
      <Lightformer
        form="rect"
        intensity={4.5}
        color="#f0b8ff"
        scale={[12, 1.2, 1]}
        position={[4, -3, -7]}
        target={[0, 0, 0]}
      />
    </Environment>
  );
});

// ─────────────────────────────────────────────────────────────
//  EnvironmentManager — manages background, fog & lights via refs
// ─────────────────────────────────────────────────────────────
const EnvironmentManager = memo(function EnvironmentManager() {
  const bgColorRef = useRef<THREE.Color>(null);
  const fogRef = useRef<THREE.FogExp2>(null);
  const skyScratchRef = useRef(new THREE.Color('#08101f'));

  const ambientRef = useRef<THREE.AmbientLight>(null);
  const dirRef = useRef<THREE.DirectionalLight>(null);
  const fillRef = useRef<THREE.DirectionalLight>(null);
  const rimRef = useRef<THREE.DirectionalLight>(null);

  const smoothProgRef = useRef<number | null>(null);

  useFrame((_, delta) => {
    const raw = useStoryStore.getState().scrollProgress;
    const dt = Math.min(delta, 0.05);

    if (smoothProgRef.current === null) {
      smoothProgRef.current = raw;
    } else {
      const alpha = 1 - Math.exp(-dt / 0.18);
      smoothProgRef.current += (raw - smoothProgRef.current) * alpha;
    }
    const p = smoothProgRef.current;

    // Single sky evaluation shared between background and exponential fog
    const sky = sampleSky(p, skyScratchRef.current);
    bgColorRef.current?.copy(sky);

    if (fogRef.current) {
      fogRef.current.color.copy(sky);
      fogRef.current.density = THREE.MathUtils.lerp(0.032, 0.012, Math.min(1, p / 0.75));
    }

    if (ambientRef.current) {
      ambientRef.current.color.lerpColors(WINTER_AMB, SPRING_AMB, Math.min(1, p / 0.8));
      ambientRef.current.intensity = THREE.MathUtils.lerp(0.25, 0.85, Math.min(1, p / 0.8));
    }

    if (dirRef.current) {
      dirRef.current.color.lerpColors(WINTER_SUN, SPRING_SUN, Math.min(1, p / 0.75));
      dirRef.current.intensity = THREE.MathUtils.lerp(1.15, 1.10, Math.min(1, p / 0.75));
      const elevation = THREE.MathUtils.lerp(0.45, 1.0, Math.min(1, p / 0.8));
      dirRef.current.position.set(2.5, elevation * 5, 3.5);
    }

    if (fillRef.current) {
      fillRef.current.intensity = THREE.MathUtils.lerp(0.18, 0.5, Math.min(1, p / 0.8));
    }

    if (rimRef.current) {
      rimRef.current.color.lerpColors(WINTER_RIM, SPRING_RIM, Math.min(1, p / 0.75));
      rimRef.current.intensity = THREE.MathUtils.lerp(0.55, 0.40, Math.min(1, p / 0.75));
    }
  });

  return (
    <>
      <color attach="background" ref={bgColorRef} args={INITIAL_BG_ARGS} />
      <fogExp2 attach="fog" ref={fogRef} args={INITIAL_FOG_ARGS} />

      <ambientLight ref={ambientRef} color="#1d2e4f" intensity={0.25} />

      <directionalLight
        ref={dirRef}
        color="#dcf0ff"
        intensity={1.15}
        position={[2.5, 2.25, 3.5]}
        castShadow={false}
      />

      <directionalLight
        ref={fillRef}
        color="#b8d4f0"
        intensity={0.18}
        position={[-3, 2, -2]}
      />

      <directionalLight
        ref={rimRef}
        color="#7cc8ff"
        intensity={0.55}
        position={[0, 1.5, -5]}
      />
    </>
  );
});

const MemoSnowParticles = memo(SnowParticles);
const MemoCherryBlossomParticles = memo(CherryBlossomParticles);

// ─────────────────────────────────────────────────────────────
//  Scene
// ─────────────────────────────────────────────────────────────
export default function Scene() {
  const [dpr, setDpr] = useState<[number, number]>([1, 2]);
  const pauseCanvas = useStoryStore(s => s.isWishModalOpen && !s.isWishDawnSky);

  return (
    <div className="fixed inset-0 w-full h-full pointer-events-none z-0">
      <Canvas
        frameloop={pauseCanvas ? 'never' : 'always'}
        camera={{ position: [0, 0, 10], fov: 55, near: 0.1, far: 80 }}
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
        }}
        dpr={dpr}
      >
        <PerformanceMonitor
          flipflops={3}
          onDecline={() => setDpr([1, 1])}
          onIncline={() => setDpr([1, 2])}
        />
        <EnvironmentManager />
        <ProceduralEnvironment />
        <Suspense fallback={null}>
          <MemoSnowParticles />
        </Suspense>
        <Suspense fallback={null}>
          <MemoCherryBlossomParticles />
        </Suspense>
      </Canvas>
    </div>
  );
}
