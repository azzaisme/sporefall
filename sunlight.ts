import * as pc from "playcanvas";

// The sky is directional. Both the sky shader and the light march use these
// values, so translating between worlds cannot introduce solar parallax.
export const sunDirection = new pc.Vec3(0.541, 0.197, -1).normalize();
export const sunRadius = 0.066;
export const sunTint = [1, 0.36, 0.105];
export let sunLayer: pc.Layer;
export function installSunLayer(app: pc.Application) {
  sunLayer = new pc.Layer({
    name: "Solar silhouettes",
    opaqueSortMode: pc.SORTMODE_NONE,
  });
  app.scene.layers.insertOpaque(sunLayer, 0);
  app.scene.layers.insertTransparent(sunLayer, 1);
}

const scatter = (steps: number) => `
varying vec2 vUv0;
uniform sampler2D sunMask;
uniform vec2 sunUV;
uniform float sunR;
uniform float sunAspect;
uniform float sunStrength;
uniform vec3 sunTint;
// Diffraction at the boundary of a still-visible piece of the photosphere.
// Only the small neighbourhood of the sun needs these silhouette samples.
float limb(vec2 uv,vec2 metric){
 float d=length((uv-sunUV)*metric)/sunR;
 if(d>.6)return 0.;
 vec2 offset=.047*sunR/metric;
 float coverage=0.;
 for(int j=0;j<8;j++){
   float a=float(j)*.78539816;
   coverage+=texture2D(sunMask,uv+offset*vec2(cos(a),sin(a))).r;
 }
 coverage*=.125;
 return 4.*coverage*(1.-coverage)*(1.-smoothstep(.37,.6,d));
}
void main(){
 const int STEPS=${steps};
 vec2 delta=(vUv0-sunUV)*(.92/float(STEPS));
 vec2 p=vUv0;
 float keep=1.,light=0.;
 for(int i=0;i<STEPS;i++){
   p-=delta;
   float d=length((p-sunUV)*vec2(sunAspect,1.));
   float disc=1.-smoothstep(sunR*.3,sunR,d);
   light+=disc*(1.-texture2D(sunMask,p).r)*keep;
   keep*=${Math.pow(0.98, 64 / steps)};
 }
 float leak=limb(vUv0,vec2(sunAspect,1.));
 // Sample a fixed radial span of the actual silhouette. A narrow gap
 // in the corona should project a long shaft, even far from the sun.
 vec2 offset=vUv0-sunUV;
 float radius=length(offset*vec2(sunAspect,1.))/sunR;
 vec2 spoke=offset/max(radius,.001);
 vec2 tangent=vec2(-spoke.y/sunAspect,spoke.x*sunAspect);
 float opening=0., shadow=0.;
 for(int i=0;i<12;i++){
   float f=(float(i)+.5)/12.;
   // Integrate across a widening penumbra instead of extruding a pixel
   // of the silhouette all the way to the opposite screen edge.
   float angle=(fract(float(i)*.618034+.17)-.5)*mix(.06,.31,smoothstep(.45,3.8,radius));
   vec2 dir=spoke+tangent*angle;
   opening+=1.-texture2D(sunMask,sunUV+dir*min(radius,.12+.48*f)).r;
   shadow+=texture2D(sunMask,sunUV+dir*min(radius,.86+1.63*f)).r;
 }
 // The remaining crescent stands out as the solar centre is covered.
 // Average across the disc to avoid a brightness pop at first contact.
 float eclipse=0.;
 for(int i=0;i<12;i++){
   float a=float(i)*2.4;
   vec2 tap=vec2(cos(a)/sunAspect,sin(a))*sqrt((float(i)+.5)/12.);
   eclipse+=texture2D(sunMask,sunUV+tap*sunR*.41).r;
 }
 eclipse=smoothstep(.23,.78,eclipse/12.);
 float path=pow(opening/12.,1.45)*exp(-shadow*.53);
 float shaft=path*smoothstep(.26,.79,radius)*exp(-.44*radius)*(.45+1.73*eclipse)*(1.-smoothstep(2.3,5.1,radius));
 float visible=1.-texture2D(sunMask,vUv0).r;
 float glow=pow(light*(64./float(STEPS))/12.,1.4);
 vec3 rays=sunTint*visible*(glow*(.14+.13*path)*smoothstep(.32,.77,radius)+1.62*shaft*smoothstep(.32,.6,radius));
 gl_FragColor=vec4((rays+leak*sqrt(sunTint)*1.8)*sunStrength,1.);
}`;
const composite = `
varying vec2 vUv0;
uniform sampler2D sunRays;
uniform sampler2D solarScene;
uniform vec2 sunUV;
uniform float sunR;
uniform float sunAspect;
void main(){
 float radial=length((vUv0-.5)*vec2(sunAspect,1.))*2.;
 float held=mix(.45,1.,smoothstep(.25,1.1,radial));
 // Sky has zero inverse depth. Reject all geometry, including planets
 // omitted from the mask, and soften shaft edges across the light cone.
 float sky=1.-smoothstep(.001,.012,texture2D(solarScene,vUv0).a);
 vec2 rel=(vUv0-sunUV)*vec2(sunAspect,1.);
 vec2 crossRay=vec2(-rel.y/sunAspect,rel.x)*.022*smoothstep(.5,2.,length(rel)/sunR);
 vec3 light=texture2D(sunRays,vUv0).rgb*.4;
 light+=.24*(texture2D(sunRays,vUv0-crossRay).rgb+texture2D(sunRays,vUv0+crossRay).rgb);
 light+=.06*(texture2D(sunRays,vUv0-2.*crossRay).rgb+texture2D(sunRays,vUv0+2.*crossRay).rgb);
 // Permit edge diffraction only within the photosphere.
 float rim=1.-smoothstep(.39,.58,length(rel)/sunR);
 gl_FragColor=vec4(light*held*max(sky,rim),1.);
}`;

export function projectSun(view: pc.Entity, aspect: number) {
  const z = view.forward.dot(sunDirection);
  if (z <= 0) return null;
  // Invert the same skyX, skyY, skyZ basis used to look up the sun.
  const scale = 0.5 / (z * Math.tan((view.camera!.fov * Math.PI) / 360));
  const x = 0.5 + (view.right.dot(sunDirection) * scale) / aspect;
  const y = 0.5 + view.up.dot(sunDirection) * scale;
  const off = Math.max(-x, x - 1, -y, y - 1);
  if (off >= 0.5) return null;
  return {
    x,
    y,
    r: 2.4 * sunRadius * scale,
    strength: 0.52 * (1 - 2 * Math.max(0, off)),
    aspect,
  };
}

export class Sunlight {
  private maskCamera = new pc.Entity("Solar mask");
  private mask?: pc.RenderTarget;
  private rays?: pc.RenderTarget;
  ultra = false;
  private marches = new Map<number, pc.Shader>();
  private add?: pc.Shader;
  private ready = false;
  // Test the whole stellar disc against the horizon without drawing any planet
  // into the mask. A fully hidden star cannot illuminate the back of a world.
  worlds: readonly { c: pc.Vec3; r: number }[] = [];
  private aboveHorizon() {
    const eye = this.view.getPosition();
    for (const { c, r } of this.worlds) {
      const x = c.x - eye.x,
        y = c.y - eye.y,
        z = c.z - eye.z;
      const along =
        x * sunDirection.x + y * sunDirection.y + z * sunDirection.z;
      if (along <= 0) continue;
      const miss = Math.sqrt(
        Math.max(0, x * x + y * y + z * z - along * along),
      );
      if (miss + along * sunRadius < r - 0.72) return false;
    }
    return true;
  }
  private sun: ReturnType<typeof projectSun> = null;
  enabled = false;
  readonly draws = { mask: 0, rays: 0, composite: 0 };
  constructor(
    private app: pc.Application,
    private view: pc.Entity,
  ) {
    app.root.addChild(this.maskCamera);
    this.maskCamera.addComponent("camera", {
      enabled: false,
      layers: [sunLayer.id],
      priority: view.camera!.priority - 1,
      clearColor: new pc.Color(0, 0, 0, 1),
      clearDepthBuffer: false,
      aspectRatioMode: pc.ASPECT_MANUAL,
    });
    this.maskCamera.camera!.setShaderPass("solar");
    app.on("prerender", this.prepare, this);
    app.scene.on(
      pc.EVENT_POSTRENDER_LAYER,
      (camera: pc.CameraComponent, layer: pc.Layer) => {
        if (camera === this.maskCamera.camera && layer === sunLayer && !this.ready) {
          this.ready = true;
          this.draws.mask++;
        }
      },
    );
    app.once("destroy", () => {
      this.release();
      for (const shader of this.marches.values()) shader.destroy();
      this.add?.destroy();
    });
  }
  private release() {
    for (const rt of [this.mask, this.rays])
      if (rt) {
        rt.destroyTextureBuffers();
        rt.destroy();
      }
    this.mask = this.rays = undefined;
  }
  private prepare() {
    this.ready = false;
    const d = this.app.graphicsDevice,
      main = this.view.camera!,
      cam = this.maskCamera.camera!;
    const w = main.renderTarget?.width ?? d.width,
      h = main.renderTarget?.height ?? d.height;
    this.sun =
      this.enabled && w > 0 && h > 0 ? projectSun(this.view, w / h) : null;
    if (this.sun && !this.aboveHorizon()) this.sun = null;
    if (!this.sun) {
      cam.enabled = false;
      return;
    }
    const divider = this.ultra ? 2 : 4;
    const width = Math.max(1, Math.ceil(w / divider)),
      height = Math.max(1, Math.ceil(h / divider));
    if (this.mask?.width !== width || this.mask.height !== height) {
      this.release();
      const target = (name: string) =>
        new pc.RenderTarget({
          name,
          depth: false,
          samples: 1,
          colorBuffer: new pc.Texture(d, {
            name,
            width,
            height,
            format: pc.PIXELFORMAT_RGBA8,
            mipmaps: false,
            minFilter: pc.FILTER_LINEAR,
            magFilter: pc.FILTER_LINEAR,
            addressU: pc.ADDRESS_CLAMP_TO_EDGE,
            addressV: pc.ADDRESS_CLAMP_TO_EDGE,
          }),
        });
      this.mask = target("Solar mask");
      this.rays = target("Solar rays");
      cam.renderTarget = this.mask;
    }
    // Copy at prerender, after simulation and all camera animation. No damping.
    this.maskCamera.setPosition(this.view.getPosition());
    this.maskCamera.setRotation(this.view.getRotation());
    cam.projection = main.projection;
    cam.horizontalFov = main.horizontalFov;
    cam.fov = main.fov;
    cam.orthoHeight = main.orthoHeight;
    cam.nearClip = main.nearClip;
    cam.farClip = main.farClip;
    cam.aspectRatio = this.sun.aspect;
    cam.enabled = true;
  }
  composite(output: pc.RenderTarget, scene: pc.Texture) {
    const sun = this.sun;
    if (!this.ready || !sun || !this.mask || !this.rays) return;
    this.ready = false;
    const d = this.app.graphicsDevice;
    const shader = (source: string, name: string) =>
      pc.createShaderFromCode(d, pc.PostEffect.quadVertexShader, source, name, {
        aPosition: pc.SEMANTIC_POSITION,
      });
    const steps = this.ultra ? 96 : 64;
    let march = this.marches.get(steps);
    if (!march) {
      march = shader(scatter(steps), "Solar scattering " + steps);
      this.marches.set(steps, march);
    }
    this.add ??= shader(composite, "Solar composite");
    const set = (k: string, v: unknown) => d.scope.resolve(k).setValue(v);
    set("sunMask", this.mask.colorBuffer);
    set("sunUV", [sun.x, sun.y]);
    set("sunR", sun.r);
    set("sunAspect", sun.aspect);
    set("sunTint", sunTint);
    set("sunStrength", sun.strength);
    d.setBlendState(pc.BlendState.NOBLEND);
    pc.drawQuadWithShader(d, this.rays, march);
    this.draws.rays++;
    set("sunRays", this.rays.colorBuffer);
    set("solarScene", scene);
    d.setBlendState(pc.BlendState.ADDBLEND);
    pc.drawQuadWithShader(d, output, this.add);
    d.setBlendState(pc.BlendState.NOBLEND);
    this.draws.composite++;
  }
  stats() {
    return {
      ...this.draws,
      sun: this.sun,
      width: this.mask?.width,
      height: this.mask?.height,
      active: this.maskCamera.camera!.enabled,
    };
  }
}
