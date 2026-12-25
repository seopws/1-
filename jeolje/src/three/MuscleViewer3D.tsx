// 3D 인체. 통계 탭에 들어올 때만 불러온다.
import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, type ComponentRef, type Ref } from 'react';
import { AdditiveBlending, Color, Group, Mesh, NoToneMapping, Raycaster, ShaderMaterial, Vector2, Vector3 } from 'three';
import type { Rgb } from '@/domain/fatigue';
import type { Anchor, MuscleId } from '@/types';
import { mirrored } from './anchors';
import { linear, makeMaterial, setAnchors, type BodyUniforms } from './material';
import type { LoadedModel } from './model';

export type View = 'front' | 'left' | 'back' | 'right';
/** 몸의 왼쪽이 +X다. 방위각은 +Z에서 +X 쪽으로 잰다. */
const AZIMUTH: Record<View, number> = { front: 0, left: Math.PI / 2, back: Math.PI, right: -Math.PI / 2 };
const TARGET = new Vector3(0, 0.5, 0);
const POLAR = Math.PI / 2 - 0.03;
const FOV = 24;

export interface Look {
  /** 부위 색(곱하기). 없으면 흑백 */
  tint: Partial<Record<MuscleId, Rgb>>;
  /** 화면에 쓸 두께 변화. 키를 1로 본 값이고 강조 배율이 이미 곱해져 있다. */
  fat: number; muscle: Partial<Record<MuscleId, number>>;
  glow: number;
}
export interface ViewerHandle { view: (v: View) => void }
export interface PickInfo { muscle: MuscleId | null; point: [number, number, number]; normalZ: number }

export function MuscleViewer3D({ model, mode, anchors, look, ghost, onPick, onLost, ref, marker }: {
  model: LoadedModel; mode: 'mesh' | 'anchor'; anchors: Anchor[]; look: Look; ghost: boolean; onPick: (p: PickInfo | null) => void; onLost: () => void; ref?: Ref<ViewerHandle>; marker?: Anchor | null;
}) {
  return (
    <Canvas dpr={[1, 1.5]} frameloop="demand" flat gl={{ antialias: true, powerPreference: 'default', alpha: false }} camera={{ fov: FOV, near: 0.1, far: 12, position: [0, 0.56, 3] }}
      onCreated={({ gl }) => { gl.setClearColor('#000000', 1); gl.toneMapping = NoToneMapping; }}>
      <ContextGuard onLost={onLost} />
      <Lights />
      <Body model={model} mode={mode} anchors={anchors} look={look} ghost={ghost} />
      {marker && <Marker anchor={marker} />}
      <Picker model={model} onPick={onPick} />
      <Rig ref={ref} />
    </Canvas>
  );
}

function ContextGuard({ onLost }: { onLost: () => void }) {
  const gl = useThree((s) => s.gl);
  const cb = useRef(onLost); cb.current = onLost;
  useEffect(() => {
    const el = gl.domElement;
    const lost = (e: Event) => { e.preventDefault(); cb.current(); };
    el.addEventListener('webglcontextlost', lost);
    // 화면을 떠날 때 라이브러리가 일부러 컨텍스트를 버리는데, 그때는 알리지 않는다.
    return () => el.removeEventListener('webglcontextlost', lost);
  }, [gl]);
  return null;
}

/** 카메라를 따라 도는 조명: 정면 위 키 라이트, 좌우와 뒤쪽 림 라이트 */
function Lights() {
  const g = useRef<Group>(null);
  useFrame(({ camera }) => { if (!g.current) return; g.current.position.copy(TARGET); g.current.quaternion.copy(camera.quaternion); });
  return (
    <>
      <hemisphereLight args={['#ffffff', '#26262a', 0.3]} />
      <group ref={g}>
        <directionalLight position={[0.25, 1.7, 2.1]} intensity={3} />
        <directionalLight position={[-0.6, -0.2, 2.4]} intensity={0.5} />
        <directionalLight position={[2.6, 0.8, -1.6]} intensity={0.8} />
        <directionalLight position={[-2.6, 0.8, -1.6]} intensity={0.8} />
      </group>
    </>
  );
}

function Rig({ ref }: { ref?: Ref<ViewerHandle> }) {
  const { camera, size, invalidate, gl } = useThree();
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const tween = useRef<{ from: number; to: number; p0: number; d0: number; t0: number } | null>(null);
  const placed = useRef(false);
  // 몸 전체가 들어오는 거리
  const fit = useMemo(() => { const t = Math.tan((FOV * Math.PI) / 360); return Math.max(0.54 / t, 0.3 / (t * (size.width / Math.max(1, size.height)))) + 0.1; }, [size.width, size.height]);
  const put = useCallback((az: number, polar: number, dist: number) => {
    camera.position.set(TARGET.x + dist * Math.sin(polar) * Math.sin(az), TARGET.y + dist * Math.cos(polar), TARGET.z + dist * Math.sin(polar) * Math.cos(az));
    camera.lookAt(TARGET); controls.current?.update();
  }, [camera]);
  useEffect(() => {
    if (placed.current) return;
    placed.current = true; put(0, POLAR, fit); invalidate();
  }, [fit, put, invalidate]);
  // 위아래로 밀면 화면이 스크롤되고, 옆으로 밀면 몸이 돌아간다.
  useEffect(() => { gl.domElement.style.touchAction = 'pan-y'; });
  useImperativeHandle(ref, () => ({
    view: (v) => {
      const c = controls.current; if (!c) return;
      const from = c.getAzimuthalAngle();
      let d = (AZIMUTH[v] - from) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
      tween.current = { from, to: from + d, p0: c.getPolarAngle(), d0: c.getDistance(), t0: performance.now() };
      c.enableDamping = false; invalidate();
    },
  }), [invalidate]);
  useFrame(() => {
    const t = tween.current; if (!t) return;
    const k = Math.min(1, (performance.now() - t.t0) / 600); const e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
    put(t.from + (t.to - t.from) * e, t.p0 + (POLAR - t.p0) * e, t.d0 + (fit - t.d0) * e);
    if (k >= 1) { tween.current = null; if (controls.current) controls.current.enableDamping = true; } else invalidate();
  });
  return <OrbitControls ref={controls} target={TARGET} enablePan={false} enableDamping dampingFactor={0.09} rotateSpeed={0.8} minPolarAngle={Math.PI * 0.22} maxPolarAngle={Math.PI * 0.66} minDistance={1.1} maxDistance={fit * 1.25} onStart={() => { tween.current = null; }} />;
}

/** 끌어서 돌린 것은 빼고 짧게 누른 것만 고른다. */
function Picker({ model, onPick }: { model: LoadedModel; onPick: (p: PickInfo | null) => void }) {
  const { gl, camera, scene } = useThree();
  const cb = useRef(onPick); cb.current = onPick;
  useEffect(() => {
    const el = gl.domElement; const ray = new Raycaster(); const v = new Vector2();
    let down: { x: number; y: number; t: number; id: number } | null = null; let multi = false;
    const start = (e: PointerEvent) => { multi = down != null; down = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId }; };
    const end = (e: PointerEvent) => {
      const d = down; down = null;
      if (!d || multi || d.id !== e.pointerId || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6 || e.timeStamp - d.t > 500) return;
      const r = el.getBoundingClientRect();
      v.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(v, camera);
      const targets: Mesh[] = [];
      scene.traverse((o) => { if (o.userData.part != null) targets.push(o as Mesh); });
      const hit = ray.intersectObjects(targets, false)[0];
      cb.current(hit ? { muscle: model.parts[hit.object.userData.part as number].muscle, point: hit.point.toArray().map((x) => Math.round(x * 1000) / 1000) as [number, number, number], normalZ: hit.face?.normal.z ?? 0 } : null);
    };
    const cancel = () => { down = null; };
    el.addEventListener('pointerdown', start); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', cancel);
    return () => { el.removeEventListener('pointerdown', start); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', cancel); };
  }, [gl, camera, scene, model]);
  return null;
}

const share = (m: MuscleId): MuscleId => (m === 'traps' ? 'upper_back' : m);
const WHITE: Rgb = [1, 1, 1];
function Body({ model, mode, anchors, look, ghost }: { model: LoadedModel; mode: 'mesh' | 'anchor'; anchors: Anchor[]; look: Look; ghost: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  const useAnchors = mode === 'anchor';
  const items = useMemo(() => model.parts.map((p) => ({ part: p, ...makeMaterial(p, { anchors: useAnchors, fibre: !p.normalMap && !p.map, fans: model.baked }) })), [model, useAnchors]);
  const ghostMat = useMemo(() => new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
    vertexShader: 'varying float vF; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * normal); vF = 1.0 - abs(dot(n, normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying float vF; void main() { gl_FragColor = vec4(vec3(1.0), 0.05 + 0.55 * pow(vF, 2.5)); }',
  }), []);
  useEffect(() => () => { items.forEach((i) => i.material.dispose()); }, [items]);
  useEffect(() => () => { ghostMat.dispose(); model.dispose(); }, [ghostMat, model]);

  // 목표값으로 부드럽게 다가간다.
  const goal = useMemo(() => {
    const tintOf = (m: MuscleId): Rgb => look.tint[share(m)] ?? WHITE;
    const dispOf = (m: MuscleId) => look.muscle[share(m)] ?? 0;
    return items.map(({ part }) => ({
      fat: part.kind === 'still' && !useAnchors ? 0 : look.fat, muscle: part.muscle && !useAnchors ? dispOf(part.muscle) : 0,
      tint: linear(part.muscle && !useAnchors ? tintOf(part.muscle) : WHITE, new Color()), glow: look.glow, tintOf, dispOf,
    }));
  }, [items, look, useAnchors]);
  const list = useMemo(() => mirrored(anchors), [anchors]);
  useEffect(() => { invalidate(); }, [goal, list, ghost, invalidate]);
  useFrame((_, dt) => {
    const k = 1 - Math.exp(-Math.min(dt, 0.05) * 14); let moving = false;
    items.forEach(({ u }, i) => {
      const g = goal[i];
      const near = (o: { value: number }, to: number, eps: number) => { const d = to - o.value; if (Math.abs(d) < eps) o.value = to; else { o.value += d * k; moving = true; } };
      near(u.uFat, g.fat, 1e-5); near(u.uMuscle, g.muscle, 1e-5); near(u.uGlow, g.glow, 1e-3);
      const c = u.uTint.value; const gap = Math.abs(c.r - g.tint.r) + Math.abs(c.g - g.tint.g) + Math.abs(c.b - g.tint.b);
      if (gap < 0.004) c.copy(g.tint); else { c.lerp(g.tint, k); moving = true; }
      if (useAnchors) setAnchors(u as BodyUniforms, list, g.tintOf, g.dispOf);
    });
    if (moving) invalidate();
  });
  return (
    <group>
      {items.map(({ part, material }, i) => <mesh key={i} geometry={part.geometry} material={material} userData={{ part: i }} dispose={null} />)}
      {ghost && items.filter((x) => x.part.kind !== 'still' || useAnchors).map(({ part }, i) => <mesh key={`g${i}`} geometry={part.geometry} material={ghostMat} renderOrder={2} dispose={null} />)}
    </group>
  );
}

function Marker({ anchor }: { anchor: Anchor }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => { invalidate(); return () => invalidate(); }, [anchor, invalidate]);
  return (
    <group>{[1, -1].map((s) => (
      <mesh key={s} position={[anchor.p[0] * s, anchor.p[1], anchor.p[2]]} renderOrder={3}><sphereGeometry args={[anchor.r, 20, 14]} /><meshBasicMaterial color="#ffd60a" wireframe transparent opacity={0.35} depthTest={false} /></mesh>
    ))}</group>
  );
}
