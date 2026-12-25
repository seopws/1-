// 흑백 점토 재질. 색은 곱하기로만 얹어 근육 결과 음영이 남는다.
import { Color, FrontSide, MeshStandardMaterial, SRGBColorSpace, Vector3, Vector4, type Texture } from 'three';
import type { Anchor, MuscleId } from '@/types';
import type { Rgb } from '@/domain/fatigue';
import { MAX_ANCHORS } from './anchors';
import type { Part } from './model';

export interface BodyUniforms { uFat: { value: number }; uMuscle: { value: number }; uTint: { value: Color }; uGlow: { value: number }; uCount: { value: number }; uAnchor: { value: Vector4[] }; uAnchorTint: { value: Vector4[] }; uAnchorSide: { value: number[] }; uAxis: { value: Vector3 }; uFan: { value: Vector4 }; uE1: { value: Vector3 }; uE2: { value: Vector3 }; uFibre: { value: number } }

/** 부채꼴로 모이는 근육의 결이 모이는 점(왼쪽 기준). 나머지는 근육의 긴 방향을 따른다. */
const FAN: Partial<Record<MuscleId, [number, number, number]>> = {
  chest: [0.145, 0.76, 0.02], chest_upper: [0.145, 0.755, 0.02], delt_front: [0.155, 0.68, 0.01], delt_side: [0.16, 0.675, 0], delt_rear: [0.155, 0.68, -0.01],
  lats: [0.12, 0.77, 0.0], upper_back: [0.12, 0.83, -0.05], traps: [0.12, 0.83, -0.05], glutes: [0.12, 0.44, -0.01], abductors: [0.11, 0.49, 0.0],
};

export function makeMaterial(part: Part, opt: { anchors: boolean; fibre: boolean; fans: boolean }): { material: MeshStandardMaterial; u: BodyUniforms } {
  const fan = opt.fans && part.muscle ? FAN[part.muscle] : undefined;
  // 부채꼴 평면의 두 축. 첫 축이 근육 가운데를 향해 각도가 끊기는 곳이 근육 밖에 놓인다.
  const e1 = fan ? part.center.clone().sub(new Vector3(fan[0] * part.side, fan[1], fan[2])).projectOnPlane(part.flat).normalize() : new Vector3(1, 0, 0);
  const e2 = new Vector3().crossVectors(part.flat, e1);
  const u: BodyUniforms = {
    uFat: { value: 0 }, uMuscle: { value: 0 }, uTint: { value: new Color(1, 1, 1) }, uGlow: { value: 0 }, uCount: { value: 0 },
    uAnchor: { value: Array.from({ length: MAX_ANCHORS }, () => new Vector4()) }, uAnchorTint: { value: Array.from({ length: MAX_ANCHORS }, () => new Vector4(1, 1, 1, 0)) },
    uAnchorSide: { value: new Array(MAX_ANCHORS).fill(0) }, uAxis: { value: part.axis }, uFan: { value: fan ? new Vector4(fan[0] * part.side, fan[1], fan[2], 1) : new Vector4(0, 0, 0, 0) }, uE1: { value: e1 }, uE2: { value: e2 },
    uFibre: { value: opt.fibre && part.kind !== 'still' ? 1 : 0 },
  };
  const colors = !!part.geometry.getAttribute('color');
  const material = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, metalness: 0, map: part.map as Texture | null, normalMap: part.normalMap, vertexColors: colors, side: FrontSide, toneMapped: false });
  // 손바닥과 목덜미에서 속 근육이 피부를 살짝 뚫고 나오는 곳을 가린다.
  if (/skin/i.test(part.name)) { material.polygonOffset = true; material.polygonOffsetFactor = -6; material.polygonOffsetUnits = -900; }
  if (opt.anchors) material.defines = { ...material.defines, BODY_ANCHORS: MAX_ANCHORS };
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', VERT_HEAD).replace('#include <begin_vertex>', VERT_MOVE);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', FRAG_HEAD).replace('#include <color_fragment>', FRAG_COLOR)
      .replace('#include <normal_fragment_maps>', FRAG_NORMAL).replace('#include <aomap_fragment>', FRAG_AO).replace('#include <opaque_fragment>', FRAG_OUT);
  };
  material.customProgramCacheKey = () => `jeolje-body-${opt.anchors ? 'a' : 'm'}`;
  return { material, u };
}

export const linear = (c: Rgb, into = new Color()) => into.setRGB(c[0], c[1], c[2], SRGBColorSpace);

export function setAnchors(u: BodyUniforms, xs: Anchor[], tint: (m: MuscleId) => Rgb, disp: (m: MuscleId) => number) {
  u.uCount.value = xs.length;
  xs.forEach((a, i) => {
    const c = linear(tint(a.muscle));
    u.uAnchor.value[i].set(...a.p, a.r);
    u.uAnchorTint.value[i].set(c.r, c.g, c.b, disp(a.muscle));
    u.uAnchorSide.value[i] = a.side === 'front' ? 1 : a.side === 'back' ? -1 : 0;
  });
}

const ANCHOR_UNIFORMS = `
#ifdef BODY_ANCHORS
uniform int uCount; uniform vec4 uAnchor[BODY_ANCHORS]; uniform vec4 uAnchorTint[BODY_ANCHORS]; uniform float uAnchorSide[BODY_ANCHORS];
float anchorWeight(int i, vec3 p, vec3 n) {
  float d = distance(p, uAnchor[i].xyz) / uAnchor[i].w;
  float w = 1.0 - smoothstep(0.35, 1.0, d);
  float s = uAnchorSide[i];
  return s == 0.0 ? w : w * smoothstep(-0.25, 0.35, n.z * s);
}
#endif`;
const VERT_HEAD = `#include <common>
attribute vec2 aShade;
uniform float uFat; uniform float uMuscle;
varying vec3 vObj; varying vec3 vObjN; varying float vAo;
${ANCHOR_UNIFORMS}`;
const VERT_MOVE = `
vec3 transformed = vec3(position);
{
  float move = uFat + uMuscle;
  #ifdef BODY_ANCHORS
    // 머리·손·발은 움직이지 않는다.
    float body = (1.0 - smoothstep(0.84, 0.88, position.y)) * smoothstep(0.03, 0.08, position.y) * (1.0 - smoothstep(0.15, 0.17, abs(position.x)) * (1.0 - smoothstep(0.5, 0.56, position.y)));
    float grow = 0.0;
    for (int i = 0; i < BODY_ANCHORS; i++) { if (i >= uCount) break; grow = max(grow, uAnchorTint[i].w * anchorWeight(i, position, normal)); }
    move = (uFat + grow) * body;
  #endif
  // 몸 중심선의 얇은 힘줄이 옆으로 오그라들어 뒤쪽 뼈가 비치지 않게 좌우 이동을 줄인다.
  transformed += normalize(normal) * max(move, -aShade.y) * vec3(smoothstep(0.0, 0.02, abs(position.x)), 1.0, 1.0);
}
vObj = position; vObjN = normal; vAo = aShade.x;`;
const FRAG_HEAD = `#include <common>
uniform vec3 uTint; uniform float uGlow; uniform vec3 uAxis; uniform vec4 uFan; uniform vec3 uE1; uniform vec3 uE2; uniform float uFibre;
varying vec3 vObj; varying vec3 vObjN; varying float vAo;
vec3 bodyTint = vec3(1.0);
${ANCHOR_UNIFORMS}
float hash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// 결 방향으로 길게 늘인 잡음. 부채꼴 근육은 모이는 점을 기준으로 퍼진다.
vec3 fibreDir(vec3 p) { return uFan.w > 0.5 ? normalize(p - uFan.xyz) : uAxis; }
float fibre(vec3 p) {
  if (uFan.w > 0.5) {
    vec3 d = p - uFan.xyz; float along = length(d); float ang = atan(dot(d, uE2), dot(d, uE1)) * 0.085;
    return vnoise(vec3(ang * 330.0, along * 7.0, 3.0)) * 0.55 + vnoise(vec3(ang * 760.0, along * 12.0, 9.0)) * 0.45;
  }
  float along = dot(p, uAxis); vec3 q = p - uAxis * along;
  return vnoise(q * 250.0 + uAxis * along * 3.0) * 0.5 + vnoise(q * 560.0 + uAxis * along * 5.0 + 17.0) * 0.5;
}`;
// 원본 색은 밝기만 남긴다. 텍스처의 명암은 그대로 결로 쓰인다.
const FRAG_COLOR = `#include <color_fragment>
float bodyLum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
diffuseColor.rgb = vec3(mix(0.2, 1.0, bodyLum) * 0.54);
bodyTint = uTint;
#ifdef BODY_ANCHORS
  bodyTint = vec3(1.0);
  { float best = 0.0; vec3 n = normalize(vObjN);
    for (int i = 0; i < BODY_ANCHORS; i++) { if (i >= uCount) break;
      vec3 c = uAnchorTint[i].rgb; float w = anchorWeight(i, vObj, n); float k = w * (1.0 - min(c.r, min(c.g, c.b)));
      if (k > best) { best = k; bodyTint = mix(vec3(1.0), c, w); } } }
#endif
diffuseColor.rgb *= bodyTint;`;
const FRAG_NORMAL = `#include <normal_fragment_maps>
float bodyFib = 0.5;
if (uFibre > 0.0) {
  // 멀리서 결이 화소보다 촘촘해지면 옅게 해 자글거리지 않게 한다.
  float fade = uFibre * (1.0 - smoothstep(0.0016, 0.006, length(fwidth(vObj))));
  vec3 on = normalize(vObjN); vec3 across = cross(fibreDir(vObj), on); float al = length(across);
  if (al > 0.05) {
    across /= al;
    float hi = fibre(vObj + across * 0.0011); float lo = fibre(vObj - across * 0.0011);
    bodyFib = mix(0.5, (hi + lo) * 0.5, fade);
    normal = normalize(normal - normalize((viewMatrix * vec4(across, 0.0)).xyz) * (hi - lo) * 0.95 * fade * smoothstep(0.05, 0.3, al));
  }
}`;
const FRAG_AO = `float bodyAo = mix(0.05, 1.0, smoothstep(0.03, 0.78, clamp(vAo, 0.0, 1.0)));
float groove = mix(0.74, 1.08, smoothstep(0.24, 0.6, bodyFib));
if (uFibre <= 0.0) groove = 1.0;
reflectedLight.indirectDiffuse *= bodyAo; reflectedLight.directDiffuse *= mix(0.2, 1.0, bodyAo) * groove;
reflectedLight.directSpecular *= bodyAo * groove;`;
const FRAG_OUT = `outgoingLight += bodyTint * (1.0 - min(bodyTint.r, min(bodyTint.g, bodyTint.b))) * uGlow * (0.4 + 0.6 * bodyAo);
#include <opaque_fragment>`;
