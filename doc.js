// "What is documented?": colours every surface by the kind of evidence behind it.
import { Color } from 'three';

// 1 plans, 2 shape from the plans with assumed surface, 3 photos, 4 assumed (0 = not marked, treated as assumed)
export const EVIDENCE = ['#3d78c9', '#69c3bd', '#e9b52f', '#d4644a'];
const shared = { docOn: { value: 0 }, docTint: { value: [EVIDENCE[3], ...EVIDENCE].map((c) => new Color(c)) } };
const body = (kind) => `
  if (docOn > 0.5) {
    vec3 tint = docTint[int(${kind} + 0.5)];
    float l = dot(gl_FragColor.rgb, vec3(0.3, 0.55, 0.15));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, pow(tint, vec3(0.4545)) * (0.3 + 0.75 * l), 0.86);
  }`;
const head = 'uniform float docOn; uniform vec3 docTint[5];\n';

// materials of the house: the kind of evidence is stored per point
export function markable(material) {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (s, r) => {
    before.call(material, s, r);
    Object.assign(s.uniforms, shared);
    s.vertexShader = 'attribute float _beleg; varying float vKind;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vKind = _beleg;');
    s.fragmentShader = head + 'varying float vKind;\n' + s.fragmentShader.replace('#include <colorspace_fragment>', '#include <colorspace_fragment>' + body('vKind'));
  };
  material.customProgramCacheKey = () => 'doc' + before.toString();
  return material;
}
// everything else: one kind for the whole material, or an expression of its own
export function markShader(material, kind = '4.0') {
  Object.assign(material.uniforms, shared);
  material.fragmentShader = head + material.fragmentShader.replace('#include <colorspace_fragment>', '#include <colorspace_fragment>' + body(kind));
  return material;
}
export function markPlain(material) {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (s, r) => {
    before.call(material, s, r);
    Object.assign(s.uniforms, shared);
    s.fragmentShader = head + s.fragmentShader.replace('#include <colorspace_fragment>', '#include <colorspace_fragment>' + body('4.0'));
  };
  material.customProgramCacheKey = () => 'plain' + before.toString();
  return material;
}
export const showEvidence = (on) => { shared.docOn.value = on ? 1 : 0; };
