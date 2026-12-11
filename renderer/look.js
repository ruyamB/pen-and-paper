// Camera/light "looks" and the post-processing pass (grade, bloom, vignette, grain, edge blur, glitch, sepia).
import * as THREE from "three";

export const LOOKS = {
  virtual: { light: { hemi: 1, sun: 1, fill: 1 }, post: { contrast: 1.05, saturation: 1.1, vignette: 0.2, grain: 0.01, bloom: 0.25 }, cam: { orbit: 0.22 } },
  soft: { light: { hemi: 1.25, sun: 0.45, fill: 1.3 }, post: { contrast: 0.88, saturation: 0.92, tint: [1.05, 1.0, 0.92], lift: [0.012, 0.009, 0.005], vignette: 0.32, bloom: 0.55, edgeBlur: 0.85, grain: 0.012 }, cam: { orbit: 0.08 } },
  harsh: { light: { hemi: 0.42, sun: 1.9, fill: 0.35, side: true }, post: { contrast: 1.35, saturation: 0.8, tint: [0.94, 1.0, 1.07], vignette: 0.6, grain: 0.05, bloom: 0.1 }, cam: { handheld: 0.022 } },
  noir: { light: { hemi: 0.3, sun: 2.0, fill: 0.15, side: true }, post: { contrast: 1.5, saturation: 0, vignette: 0.7, grain: 0.07, bloom: 0.15 }, cam: { handheld: 0.012 } },
  neon: { light: { hemi: 0.45, sun: 0.5, fill: 0.3, hemiColor: "#7a5cff", rims: true }, post: { contrast: 1.15, saturation: 1.35, bloom: 0.8, vignette: 0.45, tint: [1.02, 0.95, 1.08], grain: 0.02 }, cam: { orbit: 0.12 } },
};

const BASE = { contrast: 1, saturation: 1, vignette: 0, grain: 0, bloom: 0, edgeBlur: 0, sepia: 0, glitch: 0, scan: 0, exposure: 1, tint: [1, 1, 1], lift: [0, 0, 0] };
export const postFor = (look) => ({ ...BASE, ...(LOOKS[look] || LOOKS.virtual).post });

const FRAG = `
uniform sampler2D tDiffuse; uniform vec2 res; uniform float time, contrast, saturation, vignette, grain, bloom, sepia, edgeBlur, glitch, scan, exposure;
uniform vec3 tint, lift; varying vec2 vUv;
vec3 ring(vec2 uv, float r){ vec3 c=vec3(0.); for(int i=0;i<8;i++){ float a=float(i)*0.785398; c+=texture2D(tDiffuse, uv+vec2(cos(a),sin(a))*r/res).rgb; } return c/8.; }
void main(){
  vec2 uv=vUv;
  if(glitch>0.){ float f=floor(time*14.); float band=floor(uv.y*28.); float n=fract(sin(band*91.7+f*13.1)*43758.5); if(n<glitch*0.45) uv.x+=(fract(n*7.3)-0.5)*0.12*glitch; }
  vec3 c=texture2D(tDiffuse,uv).rgb;
  if(glitch>0.){ c.r=texture2D(tDiffuse,uv+vec2(0.007*glitch,0.)).r; c.b=texture2D(tDiffuse,uv-vec2(0.007*glitch,0.)).b; }
  float eb=edgeBlur*smoothstep(0.16,0.5,abs(vUv.y-0.5));
  if(eb>0.001) c=mix(c, ring(uv,5.)*0.4+ring(uv,11.)*0.6, eb);
  if(bloom>0.){ vec3 b=(ring(uv,9.)+ring(uv,20.)+ring(uv,34.))/3.; c+=max(b-vec3(0.75),0.)*bloom*2.; }
  c*=exposure;
  c=0.18*pow(max(c,vec3(0.))/0.18, vec3(contrast));
  float l=dot(c,vec3(0.2126,0.7152,0.0722));
  c=mix(vec3(l),c,saturation)*tint+lift;
  if(sepia>0.) c=mix(c, vec3(l*1.1,l*0.82,l*0.55)*1.15, sepia);
  vec2 d=vUv-0.5; c*=1.-vignette*smoothstep(0.2,0.75,length(d*vec2(1.15,0.85)));
  if(scan>0.) c*=1.-scan*0.45*step(0.5,fract(vUv.y*res.y*0.2));
  float g=fract(sin(dot(vUv*res+time*61.3,vec2(12.9898,78.233)))*43758.5453); c+=(g-0.5)*grain*(0.3+l);
  gl_FragColor=vec4(max(c,vec3(0.)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Post {
  constructor(R, W, H) {
    this.R = R;
    this.rt = new THREE.WebGLRenderTarget(W, H, { samples: 4, type: THREE.HalfFloatType });
    const u = { tDiffuse: { value: this.rt.texture }, res: { value: new THREE.Vector2(W, H) }, time: { value: 0 } };
    for (const [k, v] of Object.entries(BASE)) u[k] = { value: Array.isArray(v) ? new THREE.Vector3(...v) : v };
    this.u = u;
    this.mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }", fragmentShader: FRAG, depthTest: false, depthWrite: false });
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat));
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  set(p, time) {
    for (const [k, v] of Object.entries(p)) { if (!this.u[k]) continue; Array.isArray(v) ? this.u[k].value.set(...v) : (this.u[k].value = v); }
    this.u.time.value = time;
  }
  render(world, cam) {
    this.R.setRenderTarget(this.rt); this.R.clear(); this.R.render(world, cam);
    this.R.setRenderTarget(null); this.R.clear(); this.R.render(this.scene, this.cam);
  }
}

// light changes for a look, applied on top of the set's base lighting (set.base = [hemi, sun])
export function applyLookLights(look, set, fill, world, subjPos) {
  const L = (LOOKS[look] || LOOKS.virtual).light;
  set.hemi.intensity = set.base[0] * L.hemi;
  set.sun.intensity = set.base[1] * L.sun;
  set.hemi.color.set(L.hemiColor || set.baseHemiColor);
  fill.intensity *= L.fill;
  if (L.side) { set.sun.position.set(subjPos.x + 12, subjPos.y + 6, subjPos.z + 3); set.sun.target.position.copy(subjPos); }
  if (L.rims) {
    for (const [c, x] of [["#ff3dbb", -7], ["#29e0ff", 7]]) { const l = new THREE.PointLight(c, 90, 22, 1.4); l.position.set(subjPos.x + x, subjPos.y + 4, subjPos.z - 4); world.add(l); }
  }
}
