import { atmosphere, planetFor } from "./planet.ts";
import { Sunlight, sunDirection, sunRadius, sunTint } from "./sunlight";
import * as pc from "playcanvas";
import { random } from "./rules.ts";

// A direction-mapped star field: each surface orientation sees a different sky.
function stellarNoise(device: pc.GraphicsDevice) {
  const tex = new pc.Texture(device, {
    width: 1024,
    height: 1024,
    format: pc.PIXELFORMAT_RGBA8,
    mipmaps: true,
  });
  const p = tex.lock() as Uint8Array,
    rand = random("Coronal ridge");
  for (let i = 0; i < 1024 * 1024; i++) {
    p[i * 4] = rand() * 255;
    p[i * 4 + 1] = rand() * 255;
    p[i * 4 + 2] = rand() > 0.99918 ? 105 + rand() * 150 : 0;
    p[i * 4 + 3] = 255;
  }
  tex.unlock();
  return tex;
}
const sky = `
varying vec2 vUv0;

uniform sampler2D stars;
uniform vec3 starDirection;
uniform vec3 starTint;
uniform float quality;
uniform vec3 skyX;
uniform vec3 skyY;
uniform vec3 skyZ;
uniform float motion;
float noise(vec2 p){return texture2D(stars,p/1024.).r;}
float cloud(vec2 p){
 vec2 z=p;
 float a=.0;
 for(int i=0;i<6;i++){if(quality<.5&&i==3)break; a+=abs(noise(z)-.49)*exp2(-.67*float(i));z=mat2(1.7,1.3,-1.3,1.7)*z+13.;}
 return a;
}
${atmosphere}
vec3 space(vec3 r){
 // Sample directions directly. No angular cut at the rear meridian or poles.
 vec2 q=vec2(r.x+.43*r.z,r.y-.24*r.z)*vec2(5.,6.);
 float haze=cloud(q*1.62);
 float ridges=cloud(q*3.8+vec2(haze*3.,haze*1.3));
 float band=exp(-abs(r.y+.65*r.x*r.z-.09+.32*(haze-.58))*4.4);
 vec3 gas=mix(vec3(.34,.044,.23),vec3(.09,.12,.52),.5+.5*sin(q.x+q.y+2.*haze));
 vec3 col=vec3(.046,.045,.083)+gas*band*(.10+2.27*pow(abs(ridges-.23),3.))*haze+vec3(.086,.061,.129)*exp(-abs(r.y+.13+.09*(haze-.5))*5.);
 // Blend orthogonal fields by projected area to keep pinpoints round at the horizon.
 vec3 w=r*r; w*=w; w/=dot(w,vec3(1.));
 vec3 t=r*.96;
 float s=dot(w,vec3(texture2D(stars,t.zy).b,texture2D(stars,t.xz).b,texture2D(stars,t.xy).b));
 float s2=texture2D(stars,q*.087+.33).b;
 col+=vec3(.62,.76,1.)*s*(.85+band*.98)+vec3(1.,.85,.91)*s2*s2*.98;
 vec3 sun=starDirection;
 float d=length(r-sun);
 vec2 local=(r.xy-sun.xy)*21.;
 float a=atan(local.y,local.x);
 float fire=d<.29?cloud(local*3.+motion*.06):.53;
 float corona=exp(-max(0.,d-.067)*12.);
 col+=starTint*(.11/(d*5.+.32)+corona*(.28+.54*fire))+vec3(.74,.13,.045)*exp(-abs(d-.074)*100.)*fire;
 if(d<.115){
 float plasma=cloud(local*8.+vec2(fire*2.,motion*.13));
 float edge=${sunRadius}+.002*sin(a*14.+motion)*plasma+.003*(fire-.55);
 for(int j=0;j<4;j++){
 float angle=a+float(j)*1.59+motion*.028;
 float loop=length(vec2(cos(angle)*d-.063,sin(angle)*d*.71));
 col+=vec3(1.,.39,.09)*exp(-abs(loop-.013-.002*fire)*1160.);
 }
 float body=1.-smoothstep(edge-.002,edge+.001,d);
 col=mix(col,vec3(1.38,.25+.77*plasma,.038+.48*pow(plasma,2.6))+vec3(1.13,.72,.28)*pow(d/.067,6.),body);
 col+=vec3(1.,.45,.08)*smoothstep(.66,.93,plasma)*corona;
 }
 return giant(r,col);
}
void main(){
 vec2 p=vUv0*2.-1.;
 vec3 rgb=space(normalize(skyZ+p.x*skyX+p.y*skyY));gl_FragColor=vec4(rgb*rgb*.71,0.);
}`;
const display=`
uniform float film;
vec3 displayRGB(vec3 x){
 x=max(vec3(0.),x);
 vec3 aces=clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
 vec3 neutral=x/(x+.72);
 vec3 y=mix(neutral,aces,film);
 return mix(12.92*y,1.055*pow(y,vec3(1./2.4))-.055,step(.0031308,y));
}`;
const composite = `
${display}
varying vec2 vUv0;
uniform sampler2D sceneTex;
uniform float quality;
uniform vec2 pixel;
void main(){
 vec4 src=texture2D(sceneTex,vUv0);
 vec2 p=vUv0*2.-1.;

 if(quality<.5){
 gl_FragColor=vec4(displayRGB(src.rgb),1.);return;
 }
 if(src.a<.002){gl_FragColor=vec4(src.rgb,0.);return;}
 // Estimate short contact shadows from paired logarithmic depth taps.
 float ao=0.;
 if(src.a>.27&&quality>.75){
 vec2 dir=vec2(1.,.0);
 for(int i=0;i<5;i++){if(quality<1.5&&i==3)break;
 vec2 off=dir*pixel*(2.+float(i)*1.9);
 float a=texture2D(sceneTex,vUv0+off).a-src.a;
 float b=texture2D(sceneTex,vUv0-off).a-src.a;
 ao+=smoothstep(.005,.052,a+b)*(1.-smoothstep(.07,.19,max(abs(a),abs(b))));
 dir=mat2(.36,-.93,.93,.36)*dir;
 }}
 gl_FragColor=vec4(src.rgb*(1.-ao*.09),1.);
}`;
const down = `
varying vec2 vUv0;
uniform sampler2D sceneTex;
uniform vec2 pixel;
uniform float threshold;
void main(){
 vec3 c=vec3(0.);
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
 vec3 s=texture2D(sceneTex,vUv0+vec2(float(i),float(j))*pixel).rgb;
 float m=max(s.r,max(s.g,s.b));
 c+=s*mix(1.,smoothstep(.74,1.62,m),threshold);
 }
 gl_FragColor=vec4(c/9.,1.);
}`;
const finish = `
${display}
varying vec2 vUv0;
uniform sampler2D sceneTex;
uniform sampler2D nearBloom;
uniform sampler2D wideBloom;
uniform vec2 pixel;
vec3 tent(sampler2D t,vec2 d){
 return .25*(texture2D(t,vUv0+d).rgb+texture2D(t,vUv0-d).rgb+texture2D(t,vUv0+vec2(d.x,-d.y)).rgb+texture2D(t,vUv0+vec2(-d.x,d.y)).rgb);
}
void main(){
 vec3 c=texture2D(sceneTex,vUv0).rgb;
 vec3 blur=tent(sceneTex,pixel*.72);
 vec3 light=tent(nearBloom,pixel*3.2)*.22+tent(wideBloom,pixel*10.)*.35;
 vec2 uv=vUv0*2.-1.;
 float vig=1.-.086*dot(uv,uv);
 c=mix(c,blur,smoothstep(.21,.64,length(blur-c))*.41);
 c+=min(light,vec3(2.))*.38;
 gl_FragColor=vec4(displayRGB(c*vig),1.);
}`;
export class Optics extends pc.PostEffect {
  private passes: pc.Shader[];
  private targets: pc.RenderTarget[] = [];
  private skyMaterial: pc.ShaderMaterial;
  planet = planetFor("VANTA-07");
  readonly sunlight: Sunlight;
  quality = 2;
  time = 0;
  film=1;
  bloom=true;
  ao=true;
  hdr:boolean;
  private format:number;
  constructor(
    app: pc.Application,
    private cam: pc.Entity,
  ) {
    const d = app.graphicsDevice;
    super(d);
    const hdr=d.getRenderableHdrFormat([pc.PIXELFORMAT_RGBA16F],true)
    this.hdr=!!hdr
    this.format=hdr??pc.PIXELFORMAT_RGBA8
    this.sunlight = new Sunlight(app, cam);
    this.passes = [composite, down, finish].map((s, i) =>
      pc.createShaderFromCode(
        d,
        pc.PostEffect.quadVertexShader,
        s,
        "SporeOptics" + i,
        { aPosition: pc.SEMANTIC_POSITION },
      ),
    );
    // Opaque terrain draws first. The sky fills untouched pixels at far
    // depth before the transparent world layer draws the mineral faces.
    const material = (this.skyMaterial = new pc.ShaderMaterial({
      uniqueName: "OrbitalSky",
      attributes: { aPosition: pc.SEMANTIC_POSITION },
      vertexGLSL: `attribute vec3 aPosition;varying vec2 vUv0;
      void main(){vUv0=aPosition.xy*.5+.5;gl_Position=vec4(aPosition.xy,1.,1.);}`,
      fragmentGLSL: sky,
    }));
    material.depthWrite = false;
    material.depthFunc = pc.FUNC_LESSEQUAL;
    material.cull = pc.CULLFACE_NONE;
    const mesh = new pc.Mesh(d);
    mesh.setPositions([-1, -1, 0, 3, -1, 0, -1, 3, 0]);
    mesh.update();
    const node = new pc.Entity("Orbital sky");
    app.root.addChild(node);
    const mi = new pc.MeshInstance(mesh, material, node);
    mi.cull = false;
    node.addComponent("render", {
      layers: [pc.LAYERID_SKYBOX],
      castShadows: false,
      meshInstances: [mi],
    });
    const noise = stellarNoise(d);
    material.setParameter("stars", noise);
    material.setParameter("starDirection", [
      sunDirection.x,
      sunDirection.y,
      sunDirection.z,
    ]);
    material.setParameter("starTint", sunTint);
    app.on("prerender", this.updateSky, this);
    app.once("destroy", () => {
      for(const t of this.targets){t.destroyTextureBuffers();t.destroy()}
      noise.destroy();
      material.destroy();
    });
  }
  private updateSky() {
    const material = this.skyMaterial;
    const sy = Math.tan((this.cam.camera!.fov * Math.PI) / 360);
    const dir = (v: pc.Vec3, s: number) => [v.x * s, v.y * s, v.z * s];
    material.setParameter(
      "skyX",
      dir(this.cam.right, (sy * this.device.width) / this.device.height),
    );
    material.setParameter("skyY", dir(this.cam.up, sy));
    material.setParameter("skyZ", dir(this.cam.forward, 1));
    material.setParameter("motion", this.time);
    material.setParameter("quality", this.quality);
    material.setParameter("giantDir", this.planet.direction);
    material.setParameter("giantBands", this.planet.bands);
    material.setParameter("giantTint", this.planet.tint);
  }
  render(input: pc.RenderTarget, output: pc.RenderTarget, rect: pc.Vec4) {
    const w = input.width,
      h = input.height;
    if (
      (this.quality === 0 && this.targets.length) ||
      (this.quality !== 0 &&
        (this.targets[0]?.width !== w || this.targets[0]?.height !== h))
    ) {
      this.targets.forEach((t) => {
        t.destroyTextureBuffers();
        t.destroy();
      });
      this.targets =
        this.quality === 0
          ? []
          : [1, 4, 16].map(
              (f) =>
                new pc.RenderTarget({
                  colorBuffer: new pc.Texture(this.device, {
                    width: Math.ceil(w / f),
                    height: Math.ceil(h / f),
                    format:this.format,
                    mipmaps: false,
                    addressU: pc.ADDRESS_CLAMP_TO_EDGE,
                    addressV: pc.ADDRESS_CLAMP_TO_EDGE,
                  }),
                  depth: false,
                }),
            );
    }
    const [full, a, b] = this.targets;
    const set = (k: string, v: unknown) =>
      this.device.scope.resolve(k).setValue(v);
    set("sceneTex", input.colorBuffer);
    set("pixel", [1 / w, 1 / h]);
    set("quality", this.ao?this.quality:.7);
    set("film",this.film)
    if (!this.quality || !this.bloom) {
      set("quality",0);
      this.drawQuad(output, this.passes[0], rect);
      this.sunlight.composite(output, input.colorBuffer);
      return;
    }
    this.drawQuad(full, this.passes[0]);
    set("sceneTex", full.colorBuffer);
    set("pixel", [1.4 / w, 1.4 / h]);
    set("threshold", 1);
    this.drawQuad(a, this.passes[1]);
    set("sceneTex", a.colorBuffer);
    set("pixel", [5.5 / w, 5.5 / h]);
    set("threshold", 0);
    this.drawQuad(b, this.passes[1]);
    set("sceneTex", full.colorBuffer);
    set("pixel", [1 / w, 1 / h]);
    set("nearBloom", a.colorBuffer);
    set("wideBloom", b.colorBuffer);
    this.drawQuad(output, this.passes[2], rect);
    this.sunlight.composite(output, input.colorBuffer);
  }
}
