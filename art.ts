import { sunDirection, sunLayer, installSunLayer } from "./sunlight";
import { shoulder, heights, sizes, exposed } from "./armour.ts";
import { segments, mineralColors } from "./fracture.ts";
import * as pc from "playcanvas";
import { random } from "./rules.ts";
export const V = pc.Vec3,
  v = (x = 0, y = 0, z = 0) => new V(x, y, z),
  up = v(0, 1),
  X = v(1),
  Z = v(0, 0, 1),
  tau = Math.PI * 2;
export type Vec = pc.Vec3;
export const add = (a: Vec, b: Vec, k = 1) => a.clone().addScaled(b, k),
  sub = (a: Vec, b: Vec) => a.clone().sub(b),
  mul = (a: Vec, k: number) => a.clone().mulScalar(k),
  unit = (a: Vec) => a.clone().normalize(),
  cross = (a: Vec, b: Vec) => v().cross(a, b),
  rotation = (a: Vec) => new pc.Quat().setFromDirections(up, a);
export const cyan = 0x45fff1,
  pink = 0xff357d,
  gold = 0xffb449,
  white = 0xf5fcff,
  ink = 0x192339,
  bone = 0xffe4c4;
export const colors = [
    0x403747, 0x337d93, 0x93453e, 0x683d72, 0x903577, 0x575482, 0x9898aa,0x417c8f,0x9a4827,
  ],
  caps = [0xc52386, 0x16e7d2, 0xff8435, 0xff285a, 0xfb39c5, 0xffe6bf, 0xffb25c,0x53ebbb,0xff6933];
import {strataMap,skyProbe} from "./strata"
let gear:pc.ShaderMaterial,scatter:pc.ShaderMaterial,crossing:pc.ShaderMaterial
export function lodMaterial(blend:boolean){return blend?crossing:mat}
let shared: pc.ShaderMaterial[];
let app: pc.Application,
  mat: pc.ShaderMaterial,
  creature: pc.ShaderMaterial,
  crystal: pc.ShaderMaterial,
  distant: pc.ShaderMaterial;
export function init(a: pc.Application) {
  app = a;
  installSunLayer(app);
  mat = new pc.ShaderMaterial({
    uniqueName: "Basalt",
    attributes: {
      aPosition: pc.SEMANTIC_POSITION,
      aColor: pc.SEMANTIC_COLOR,
      aSurface: pc.SEMANTIC_TEXCOORD0,
      aNormal: pc.SEMANTIC_NORMAL,
    },
    vertexGLSL: `
 #ifdef SCATTER
 attribute vec4 colA,colB,colC,colD;
 #endif
 attribute vec2 aSurface; varying vec2 surface; attribute vec3 aPosition; attribute vec3 aNormal; attribute vec4 aColor;
 uniform vec4 pose; uniform float rupture;uniform vec4 gait; uniform float crawl; uniform mat4 matrix_model; uniform mat4 matrix_viewProjection;
 varying vec3 n,p; varying vec4 c; varying vec3 local;
 void main(){surface=aSurface;local=aPosition;
 #ifdef SOLAR_PASS
 // Ground and drifting spores share the scenery batches. Clip all three
 // vertices together before rasterisation, keeping the solid scenery.
 if(surface.x==8.||surface.x==6.){gl_Position=vec4(2.,2.,2.,1.);return;}
 #endif
 if(surface.x==-2.)local.xz*=1.+.041*sin(crawl*.18+local.y*1.8);
 if(surface.x==35.)local.y+=min(0.,local.y)*(.21*sin(crawl*1.9+local.x));
 if(surface.x==7.){
 float lift=smoothstep(.4,2.8,local.y);
 local.xz*=1.+.14*lift*sin(crawl*.28+local.y);
 local.y+=.09*lift*cos(crawl*.28);
 }
 if(surface.x==6.){
 float a=crawl*.066+dot(local,vec3(.71,.155,.33));
 local+=vec3(.125*sin(a),.18*cos(a*.91),.19*sin(a*.41));}
 #ifdef CREATURE
 // Pose channels follow simulation events. Keep the contact roots fixed.
 if(surface.x==34.){
   local.y-=pose.x*.19;
   local.z-=pose.x*.085;
 }else if(surface.x==9.){
   float inflate=pose.z*smoothstep(1.8,2.38,local.y);
   local.xz*=1.+.14*inflate;
   local.y+=.08*inflate;
 }else if(surface.x==7.){
   float flare=pose.z*smoothstep(1.72,3.65,local.y);
   local.xz*=1.+.27*flare;
   local.y-=.38*flare;
 }
 if(surface.x>=10.&&surface.x<16.){
 float fold=smoothstep(.0,.56,rupture)*(1.-smoothstep(.0,.79,local.y));
 local.x*=1.-.42*fold;local.y+=.62*fold;
 float distal=1.-smoothstep(.03,.77,local.y);
 float front=step(.05,local.z);
 local.x*=1.-.38*pose.y*distal;
 local.y+=.53*pose.y*distal;
 local.z-=pose.y*.31*distal;
 local.z+=front*distal*pose.z*.24;
 float phase=surface.x*3.14159+gait.x;
 float weight=(1.-smoothstep(.04,.89,local.y))*gait.y;
 local.y+=max(0.,sin(phase))*.22*weight;
 local.z+=cos(phase)*.32*weight;
 local.x+=sign(local.x)*.1*sin(phase)*weight;
 }else if(surface.x==16.){
 local.x*=1.+pose.x*.57;
 local.y-=pose.x*.14;
 local.z+=pose.x*.12;
 }
 #endif
 #ifdef SCATTER
 mat4 transform=mat4(colA,colB,colC,colD);
 #else
 mat4 transform=matrix_model;
 #endif
 p=(transform*vec4(local,1.)).xyz;n=normalize(mat3(transform)*aNormal);c=aColor;
 c.rgb=mix(c.rgb/12.92,pow((c.rgb+.055)/1.055,vec3(2.4)),step(.04045,c.rgb));
 // The integer above 35 is the guide arrow index along the geodesic.
 if(surface.x>=36.){
   float pulse=max(0.,cos((surface.x-36.)*.88-crawl*.42));
   c.rgb=mix(c.rgb,vec3(1.,.92,.49),pulse*pulse*pulse*pulse);
 }
 c.rgb+=vec3(1.,.62,.36)*gait.w; c.a+=gait.w*.44;gl_Position=matrix_viewProjection*vec4(p,1.);
 #ifdef EQUIPMENT
 gl_Position.z=gl_Position.z*.25-gl_Position.w*.75;
 #endif
 }`,
    // Generate constant lamp indices so drivers can skip unused lights without dynamic array lookups.
    fragmentGLSL: `
 #ifdef SOLAR_PASS
 void main(){gl_FragColor=vec4(1.);}
 #else
 varying vec3 n,p; varying vec4 c; varying vec3 local; varying vec2 surface;
 uniform vec3 view_position;uniform vec3 solarDir; uniform vec3 giantDir;uniform vec3 giantTint;
 uniform float crawl;uniform vec2 plateWear;uniform float fracture; uniform float lightCount; uniform float vulnerable; uniform float rupture; uniform float beat; uniform float rounds;
 uniform samplerCube reflections;
 uniform float pressure;uniform float lodFade;uniform float tierDetail;
 uniform sampler2D faults;uniform sampler2D shadowTile;uniform vec4 bakedCenter;
 uniform sampler2D grit;uniform sampler2D contacts;
 uniform vec4 lamps[10];
 uniform vec3 glows[10];
 uniform vec4 flare;uniform vec3 planet;
 void main(){
 #if defined(DISTANT) || defined(CROSSING)
 if(lodFade!=0.){
  float threshold=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
  if(lodFade>0.?threshold<lodFade:threshold>=-lodFade)discard;
 }
 #endif
 vec3 eye=normalize(view_position-p);
 float dist=distance(view_position,p);
 vec3 light=solarDir;
 vec3 w=n*n;w=w*w*abs(n);w/=max(.001,w.x+w.y+w.z);
 float kind=floor(surface.x+.5);
 bool alloy=kind==3.;
 bool ground=kind==8.;bool rock=kind==1.||ground;
 bool organic=kind==2.||kind==9.||kind==18.||kind==19.;
 float scale=alloy?1.25:.14;
 vec3 coord=p-(bakedCenter.w>.5?bakedCenter.xyz:planet);
 #ifdef DISTANT
 coord=local;
 #endif
 vec3 t=rock?coord*scale:local*scale;
 vec3 tex=texture2D(grit,t.yz).rgb*w.x+texture2D(grit,t.xz).rgb*w.y+texture2D(grit,t.xy).rgb*w.z;
 vec3 dust=texture2D(grit,t.xz*5.6+t.y*.71).rgb;
 float strata=smoothstep(.09,.59,tex.r*.78+tex.b*.22);
 vec3 N=normalize(n+(tex-.5)*(rock?.62:alloy?.078:.15)+(dust-.5)*.11);
 float cavity=1.,bed=.5,oxide=0.,vein=0.,fine=.5;
 if(rock){
 vec3 pos=coord*.185;
 #ifdef SCATTER
 pos=local*.143+vec3(.29,.12,.44);
 #endif
 vec4 A=texture2D(faults,pos.zy),B=texture2D(faults,pos.xz),C=texture2D(faults,pos.xy);
 vec4 layer=A*w.x+B*w.y+C*w.z;
 vec3 slope=vec3(0.,A.g-.5,A.r-.5)*w.x+vec3(B.r-.5,0.,B.g-.5)*w.y+vec3(C.rg-.5,0.)*w.z;
 if(tierDetail>1.5&&dist<17.){
 vec3 q=pos*4.31;
 vec4 a=texture2D(faults,q.zy),b=texture2D(faults,q.xz),f=texture2D(faults,q.xy);
 float nearDetail=1.-smoothstep(6.,17.,dist);
 slope+=(vec3(0.,a.g-.5,a.r-.5)*w.x+vec3(b.r-.5,0.,b.g-.5)*w.y+vec3(f.rg-.5,0.)*w.z)*.44*nearDetail;
 fine=mix(.5,dot(vec3(a.a,b.a,f.a),w),nearDetail);
 layer.b*=mix(1.,dot(vec3(a.b,b.b,f.b),w),nearDetail*.62);
 }
 N=normalize(n+.84*(slope-n*dot(n,slope))+(tex-.5)*.09);
 cavity=.25+.75*layer.b;bed=layer.a;
 float patchiness=.47+.23*sin(coord.x*.96+sin(coord.z*1.3))+.16*sin(coord.z*1.84+coord.y*2.1)+.28*(bed-.5)+.29*(tex.r-.5);
 oxide=smoothstep(.54,.74,patchiness);vein=smoothstep(.67,.82,bed+.16*(fine-.5));
 }
 float d=max(0.,dot(N,light)),rim=pow(1.-clamp(abs(dot(N,eye)),0.,1.),3.);
 float gloss=pow(max(0.,dot(N,normalize(eye+light))),alloy?39.:organic?34.:16.);
 #ifdef CRYSTAL
 vec3 result=c.rgb*.16;
 if(kind==4.){
 vec3 refracted=refract(-eye,n,.69);
 vec3 inside=local+refracted*.24;
 float facet=.5+.5*dot(n,normalize(vec3(.87,.31,.29)));
 float edge=pow(max(0.,1.-abs(dot(n,eye))),3.);
 vec3 layers=texture2D(faults,inside.xy*.98+inside.z*.45).bgr;
 float cut=abs(fract(dot(inside,vec3(.92,1.48,-.73))+.076*tex.r)-.5);
 float seam=exp(-cut*88.);
 float core=exp(-abs(dot(inside,vec3(1.,.113,.54)))*42.);
 float speck=smoothstep(.81,.96,dust.b)*smoothstep(.56,.81,tex.r);
 float windowBand=fract(inside.y*.81+inside.x*.42+.082*tex.r);
 float depth=(.009+.19*pow(facet,4.)+.034*layers.g+.035*surface.y)*(.54+smoothstep(.39,.53,windowBand));
 vec3 reflection=reflect(-eye,n);
 float glint=pow(max(0.,dot(reflection,light)),32.);
 result=mix(vec3(.008,.009,.08),c.rgb,depth)*(.14+1.02*layers.x)*(.36+1.24*layers.z);
 result+=c.rgb*(core*1.35+seam*.34+speck*2.8+edge*.37);
 result+=vec3(.01,.15,.33)*smoothstep(.18,.67,layers.z);
 result+=vec3(.6,.9,1.)*pow(max(0.,1.-abs(windowBand-.48)*2.),90.)*(.24+edge);
 result+=vec3(.12,.57,.86)*pow(layers.z,7.)+vec3(.69,.89,1.)*pow(abs(dot(refracted,light)),32.)*.55;
 result+=vec3(.65,.83,1.)*(glint*2.5+pow(facet,12.)*.47+edge*.29);
 result*=.36+.74*smoothstep(.0,.39,surface.y);
 }
 if(kind==5.)result=c.rgb*(.62+.72*tex.r)+gloss;
 if(kind==4. && fracture>0.){
 // Object-space branching seams stay attached as the camera moves.
 float seam=local.y+.31*local.x-.22*local.z+.065*abs(sin(local.x*14.+local.z*10.))+.028*abs(sin(local.z*35.-local.x*29.));
 float distToCut=abs(fract(seam*1.92+.18)-.5)*.52;
 float branch=abs(fract((local.x+.45*local.y+.13*sin(local.y*9.+local.z*3.))*2.2)-.5)*.45;
 float gap=min(distToCut,branch+.18*max(0.,distToCut-fracture*.16));
 float crack=1.-smoothstep(.005,.012+.012*fracture,gap);

 result=mix(result,vec3(.016,.008,.09),crack);
 float pulse=.5+.5*sin(crawl*1.3-local.y*6.);
 result+=c.rgb*pow(fracture,2.)*(.4+.7*pulse)*exp(-gap*38.);
 result+=vec3(1.,.92,.74)*(1.5+.7*pulse)*(1.-smoothstep(.001,.005+.003*fracture,gap))*fracture;
 }
 #else
 float grain=alloy?.93+.12*tex.b:rock?.32+.64*strata+.3*dust.r:.7+.53*tex.r;
 vec3 sun=vec3(1.,.54,.22),rose=vec3(1.,.125,.52);
 float bounce=0.;float occ=1.;float contact=1.;vec3 radial=normalize(p-planet);
 vec3 lightPool=vec3(0.);
 #ifndef DISTANT
 if(bakedCenter.w>0.&&tierDetail>.5&&dist<32.){
 vec3 axis=normalize(cross(light,vec3(0.,1.,0.)));vec3 q=p-bakedCenter.xyz+n*.061;
 vec2 uv=.5+vec2(dot(q,axis),dot(q,cross(axis,light)))/64.;
 float depth=dot(q,light)+32.087;float mask=0.;
 for(int j=0;j<4;j++){vec2 tap=vec2(j%2,j/2)-.5;float z=dot(texture2D(shadowTile,uv+tap/1024.).rg,vec2(63.75,.24902344));mask+=smoothstep(.0,.144,z-depth);}
 occ*=1.-.189*mask*(1.-smoothstep(23.,32.,dist));
 }
 if(ground && radial.y>.57){
  vec2 uv=(p.xz-planet.xz)/24.+.5;
  vec2 border=abs(uv-.5);
  vec3 garden=texture2D(contacts,uv).rgb*smoothstep(.57,.76,radial.y)*(1.-smoothstep(.46,.5,max(border.x,border.y)));
  contact*=1.-garden.r;
  occ*=1.-.87*garden.g;
  bounce=garden.b;
 }
 if(dist<23.){
${Array.from(
  { length: 10 },
  (_, j) => `if(lightCount>float(${j})){
 vec3 delta=lamps[${j}].xyz-p;
 float radius=lamps[${j}].w;
 float dis=length(delta);
 if(rock&&radius>.01){
 float y=dot(radial,delta);
 float planar=length(delta-radial*y);
 contact*=1.-.74*(1.-smoothstep(radius*.17,radius*1.67,planar))*smoothstep(.04,.34,y)*(1.-smoothstep(radius*2.5,radius*5.,y));
 }
 float along=max(0.,dot(delta,light));
 float off=length(delta-light*along);
 float shadow=(1.-smoothstep(radius*.32+.001,radius*1.33+.14*along+.003,off))*smoothstep(.1,.7,along);
 occ*=1.-.74*shadow*step(.01,radius);
 float wrap=max(0.,dot(N,delta)/max(.01,dis));
 lightPool+=glows[${j}]*(rock?(.13+1.1*wrap):(.07+.79*wrap))/(1.+dis*dis*(rock?.74:1.24));
 }
`,
).join("")}
 vec3 flash=flare.xyz-p;lightPool+=sun*(alloy?.23:1.)*flare.w/(.24+dot(flash,flash));
 }
 lightPool+=vec3(1.16,.214,.061)*bounce;
 #endif
 float rough=rock?.68:organic?.34+.32*tex.r:.55;
 float metal=0.,wear=0.;
 if(alloy){
 vec3 bevel=abs(normalize(n));
 #ifdef EQUIPMENT
 bevel=abs(normalize(cross(dFdx(local),dFdy(local))));
 #endif
 float roll=1.-max(bevel.x,max(bevel.y,bevel.z));
 vec2 uv=local.zy+vec2(local.x*.61,local.x*.19);
 vec4 scratches=texture2D(faults,uv*vec2(1.64,8.23));
 float scratch=(1.-scratches.b)*smoothstep(.57,.85,tex.r);
 wear=clamp(.6*scratch+smoothstep(.06,.29,roll)*smoothstep(.42,.76,tex.r),0.,1.);
 metal=mix(c.r>c.b*1.55?.055:.63,.95,wear);
 rough=clamp(.48+.21*(tex.r-.5)+.15*(scratches.a-.5)-.16*wear,.24,.68);
 }
 vec3 base=c.rgb*grain;
 if(alloy)base=mix(base,vec3(.32,.31,.29),wear*.72);
 if(organic)base*=.72+.46*tex.r;
 if(rock){
 vec3 basalt=mix(vec3(.026,.023,.034),c.rgb,.33);
 base=mix(basalt,vec3(.107,.083,.075),bed*.61);
 base=mix(base,vec3(.137,.128,.154),vein*.62);
 base=mix(base,vec3(.144,.028,.098),oxide*.8);
 base=mix(base,vec3(.33,.103,.018),smoothstep(.64,.88,fine)*oxide*.84);
 base*=cavity*(.5+.61*fine+.26*tex.r+.19*dust.r);
 #ifdef SCATTER
 base*=vec3(.73,.76,.87)*(.32+.68*smoothstep(-.018,.12,local.y));vein+=.14;
 #endif
 rough=mix(.86,.39,vein)*(.92+.13*fine);
 }
 float nv=max(.04,abs(dot(N,eye)));
 vec3 H=normalize(light+eye);
 float nh=max(0.,dot(N,H)),vh=max(0.,dot(eye,H));
 float a2=rough*rough*rough*rough;
 float den=nh*nh*(a2-1.)+1.;
 float D=a2/(3.14159*den*den+.00001);
 float k=(rough+1.)*(rough+1.)*.125;
 vec3 f0=mix(vec3(.04),base,metal);
 vec3 F=f0+(1.-f0)*pow(max(0.,1.-vh),5.);
 vec3 spec=F*D/(4.*mix(nv,1.,k)*mix(d,1.,k));
 vec3 R=reflect(-eye,N);
 vec3 env=(tierDetail>.5?textureLod(reflections,R,rough*5.).rgb*4.:vec3(.08,.13,.22))+giantTint*.42*pow(max(0.,dot(R,giantDir)),4.);
 vec3 sky=vec3(.37,.34,.52);
 vec3 tone=base*(sky+lightPool*1.24)+((1.-F)*(1.-metal)*base*.3183+spec)*vec3(4.6,2.28,1.18)*d*occ;
 tone+=env*(f0+(.38-f0)*rim)*(1.-rough*.55);
 tone+=vec3(.18,.009,.062)*pow(max(0.,dot(N,normalize(vec3(-.9,.18,-.5)))),5.)*(organic?.8:.12);
 tone+=rim*vec3(.059,.021,.105)*(.42+d);
 if(rock)tone=(tone+lightPool*.018)*(.33+.67*cavity);
 if(organic)tone+=vec3(.41,.032,.134)*pow(max(0.,dot(N,normalize(eye+vec3(-.48,.72,.13)))),28.)*.55;
 if(alloy)tone+=vec3(.22,.29,.46)*pow(max(0.,dot(N,normalize(eye+vec3(-.5,.66,-.29)))),35.)*.44;
 vec3 lit=c.rgb*(1.53+.19*beat)*(.71+tex.r*.51)+rim*.038;
 vec3 result=mix(tone*contact,lit,c.a);
 if(kind==9.){
  float folds=smoothstep(.29,.81,tex.r+.07*tex.g);
  float skin=texture2D(faults,local.xz*.83+local.y*.29).a;
  folds*=.61+.69*skin;
  float gill=smoothstep(.48,.97,c.a);
  float wrap=clamp(.52-.48*dot(N,light),.0,1.);
  vec3 tissue=result*(.28+.84*folds)+vec3(.27,.01,.06)*rim;
  tissue+=vec3(.56,.22,.31)*gloss*(.2+folds);
  tissue+=vec3(.54,.075,.12)*smoothstep(.77,.96,tex.r)*.31;
  vec3 transmission=c.rgb*vec3(1.85,1.12,.6)*(.69+.53*folds)*(.62+.57*wrap+.14*beat)+vec3(.25,.026,.001)*rim;
  result=mix(tissue,transmission,gill);
 }
 if(kind==-4.){
  float facing=.5+.5*dot(n,normalize(vec3(.83,.41,.56)));
  result=c.rgb*(.09+.87*facing*facing)+vec3(.018,.09,.19)*rim;
 }
 if(kind==-3.){
   float cylinder=atan(local.x,local.z);
   float filament=pow(max(0.,sin(cylinder*16.+3.*sin(local.y*6.+crawl*.05))),14.);
   result=c.rgb*(.08+filament*.33+tex.r*tex.r*.86+.46*rim)+vec3(.29,.49,.63)*gloss;
 }
 if(kind==-2.)result*=1.+.17*beat;
 if(kind==0.&&surface.y>1.){
   float t=fract(surface.y-crawl*(.004+.001*pressure));
   float pulse=exp(-t*25.)*smoothstep(0.,.014,t);
   result+=vec3(1.75,.044,.79)*pulse*(1.+pressure*.45);
 }
 if(kind>=20.&&kind<34.){
 int digit=int(kind>26.5?mod(rounds,10.):floor(rounds*.1));
 int mask=digit==0?119:digit==1?36:digit==2?93:digit==3?109:digit==4?46:digit==5?107:digit==6?123:digit==7?37:digit==8?127:111;
 int segment=int(mod(kind-20.+.1,7.));
 result=((mask>>segment)&1)==1?(rounds<5.?vec3(1.,.17,.08):vec3(.11,.96,1.)):vec3(.01,.06,.095);
 }
 #ifdef CREATURE
 if(vulnerable>0.&&rupture==0.){
 float reveal=vulnerable>1.5?smoothstep(2.08,2.34,local.y):.62*rim+.55*c.a;
 result+=vec3(1.,.61,.09)*reveal;
 }
 if(kind==18.||kind==19.){
 float wear=kind==18.?plateWear.x:plateWear.y;
 if(wear>.01){
 float split=local.y+.36*local.x+.18*local.z+.054*abs(sin(local.x*22.+local.z*19.));
 float seam=abs(fract(split*3.7)-.5);
 result*=1.-.4*wear;
 result+=vec3(.04,1.,.86)*smoothstep(.0,.48,wear)*(1.-smoothstep(.018,.04+wear*.052,seam));
 }
 }
 if(kind==17.)result=c.rgb*(1.15+.32*beat)+vec3(.0,.29,.21)*rim;
 if(rupture>0.){
 float seam=.14+.55*tex.r+.16*dust.r+.06*sin(local.y*9.+local.x*4.)-rupture;
 if(seam<0.) discard;
 result+=vec3(1.,.14,.025)*(1.-smoothstep(.0,.095,seam));
 }
 #endif
 #endif
 if(dist>7.){
  float sunward=max(.0,dot(-eye,light));sunward*=sunward;sunward*=sunward;sunward*=sunward;
  float mist=(dist-7.)/(dist+28.);
  vec3 haze=vec3(.046,.021,.095)+vec3(.15,.046,.007)*sunward;
  result=mix(result,haze,.29*mist);
  result+=vec3(.11,.014,.069)*rim*mist*.39;
 }
 // Broad green bounce and a tighter reflection on edges facing the planet.
 float fill=max(0.,dot(N,giantDir)*.72+.28);
 result+=giantTint*(.002+.026*fill*fill+.045*rim*fill)*(.49+.51*c.rgb);
 #ifdef CRYSTAL
 result+=textureLod(reflections,reflect(-eye,n),1.).rgb*.63+giantTint*.18*pow(max(0.,dot(reflect(-eye,n),giantDir)),9.);
 gl_FragColor=vec4(result,1./(1.+dist*.15));
 #else
 // Compress reflected light and purple haze on backlit silhouettes.
 // Keep close equipment, terrain and emissive gameplay cues readable.
 #ifndef CREATURE
 if(kind==1. || kind==2.){
   float alignment=dot(-eye,solarDir);
   float eclipse=smoothstep(.976,.995,alignment)*smoothstep(1.5,4.,dist);
   result=mix(result,vec3(.0018,.0012,.0027)+min(result,vec3(1.))*.003,eclipse);
 }
 #endif
 gl_FragColor=vec4(result,1./(1.+dist*.15));
 #endif
 }
 #endif
`,
  });
  const texture = new pc.Texture(a.graphicsDevice, {
    width: 512,
    height: 512,
    format: pc.PIXELFORMAT_RGBA8,
    mipmaps: true,
  });
  const data = texture.lock() as Uint8Array,
    rand = random("grit"),
    noise = Float32Array.from({ length: 512 * 512 }, rand);
  function sample(x: number, y: number, f: number) {
    x /= f;
    y /= f;
    let i = Math.floor(x),
      j = Math.floor(y),
      u = x - i,
      t = y - j;
    let at = (a: number, b: number) =>
      noise[((a * f) % 512) + ((b * f) % 512) * 512];
    return (
      (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - t) +
      (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * t
    );
  }
  for (let i = 0; i < 512 * 512; i++) {
    let x = i % 512,
      y = i >> 9,
      k =
        sample(x, y, 2) * 0.28 +
        sample(x, y, 8) * 0.28 +
        sample(x, y, 32) * 0.28 +
        noise[i] * 0.16;
    data[4 * i] = Math.min(255, Math.max(0, (k - 0.25) * 500));
    data[4 * i + 1] = rand() * 255;
    data[4 * i + 2] = noise[i] * 255;
    data[4 * i + 3] = 255;
  }
  texture.unlock();
  // Only enemies dissolve. Keeping discard off static surfaces enables early depth rejection.
  creature = new pc.ShaderMaterial(mat.shaderDesc!);
  creature.setDefine("CREATURE", true);
  crystal = new pc.ShaderMaterial(mat.shaderDesc!);
  crystal.setDefine("CRYSTAL", true);
  crystal.depthWrite=true
  distant=new pc.ShaderMaterial(mat.shaderDesc!);distant.setDefine("DISTANT",true)
  gear=new pc.ShaderMaterial(mat.shaderDesc!);gear.setDefine("EQUIPMENT",true)
  const faults=strataMap(a.graphicsDevice),probe=skyProbe(a.graphicsDevice)
  crossing=new pc.ShaderMaterial(mat.shaderDesc!);crossing.setDefine("CROSSING",true)
  scatter=new pc.ShaderMaterial({...mat.shaderDesc!,attributes:{...mat.shaderDesc!.attributes,colA:pc.SEMANTIC_ATTR11,colB:pc.SEMANTIC_ATTR12,colC:pc.SEMANTIC_ATTR14,colD:pc.SEMANTIC_ATTR15}})
  scatter.setDefine("SCATTER",true)
  shared=[crossing,scatter,gear,creature,mat,crystal,distant]
  a.once("destroy",()=>{probe.destroy();texture.destroy();faults.destroy();for(const m of shared)m.destroy()})
  for (const mat of shared) {
    mat.setParameter("solarDir", [
      sunDirection.x,
      sunDirection.y,
      sunDirection.z,
    ]);
    mat.setParameter("vulnerable", 0);
    mat.setParameter("rupture", 0);
    mat.setParameter("plateWear", [0, 0]);
    mat.setParameter("fracture", 0);
    mat.setParameter("pose", [0, 0, 0, 0]);
    mat.setParameter("gait", [0, 0, 0, 0]);
    mat.setParameter("grit", texture);mat.setParameter("reflections",probe)
    mat.setParameter("faults",faults);mat.setParameter("lodFade",0)
    mat.setParameter("shadowTile",texture);mat.setParameter("bakedCenter",[0,0,0,0]);
    mat.setParameter("contacts", texture);
    mat.cull = pc.CULLFACE_BACK;
    mat.setParameter("beat", 0);
    mat.update();
  }
}
// Bake static contact footprints once per belt, separate from moving point lights.
export function contactMap(data: Uint8Array) {
  const tex = new pc.Texture(app.graphicsDevice, {
    width: 256,
    height: 256,
    format: pc.PIXELFORMAT_RGBA8,
    mipmaps: true,
    addressU: pc.ADDRESS_CLAMP_TO_EDGE,
    addressV: pc.ADDRESS_CLAMP_TO_EDGE,
  });
  (tex.lock() as Uint8Array).set(data);
  tex.unlock();
  return tex;
}
export function beat(n: number) {
  for (const material of shared) material.setParameter("beat", n);
}
const lamps = new Float32Array(40),
  glows = new Float32Array(30);
export function planetLight(direction: number[], tint: number[]) {
  for (const m of shared) {
    m.setParameter("giantDir", direction);
    m.setParameter("giantTint", tint);
  }
}
export function illuminate(
  points: { p: Vec; r: number; c: number[] }[],
  muzzle: Vec,
  intensity: number,
  clock: number,
  rounds: number,
  center: Vec,
  quality = 2,pressure=0,
) {
  lamps.fill(0);
  glows.fill(0);
  points.slice(0, 10).forEach(({ p, r, c }, i) => {
    lamps.set([p.x, p.y, p.z, r], i * 4);
    glows.set(c, i * 3);
  });
  for (const mat of shared) {
    mat.setParameter(
      "lightCount",
      Math.min(points.length, [4, 7, 10, 10][quality]),
    );
    mat.setParameter("tierDetail",quality);mat.setParameter("pressure",pressure)
    mat.setParameter("planet", [center.x, center.y, center.z]);
    mat.setParameter("rounds", rounds);
    mat.setParameter("crawl", clock * 12);
    mat.setParameter("lamps[0]", lamps);
    mat.setParameter("glows[0]", glows);
    mat.setParameter("flare", [muzzle.x, muzzle.y, muzzle.z, intensity]);
  }
}
export class Shape {
  // Planet geometry spans the entire horizon. Separate local batches let the
  // camera reject distant terrain and flora before vertex processing.
  chunks = new Map<number, Shape>();
  constructor(
    private origin?: Vec,
    private cell = 8,
  ) {}
  private indices: number[] = [];
  kind = 0;
  uv: number[] = [];
  link?:{a:Vec,b:Vec,start:number,end:number};
  // Rings share a continuous frame around each curved stem, spine and limb.
  sweep(
    points: Vec[],
    radii: number[],
    colors: number[],
    light: number | number[] = 0,
    sides = 7,
    flute = 0.035,
  ) {
    let x: Vec | undefined,
      prev: Vec[] = [],
      norms: Vec[] = [];
    for (let i = 0; i < points.length; i++) {
      const axis = unit(
        sub(
          points[Math.min(i + 1, points.length - 1)],
          points[Math.max(i - 1, 0)],
        ),
      );
      x = x
        ? unit(add(x, axis, -x.dot(axis)))
        : unit(cross(axis, Math.abs(axis.y) > 0.9 ? Z : up));
      const z = cross(axis, x),
        ring: Vec[] = [],
        nn: Vec[] = [];
      for (let j = 0; j < sides; j++) {
        const ang = (tau * j) / sides + 0.13 * i,
          normal = add(mul(x, Math.cos(ang)), z, Math.sin(ang));
        nn.push(normal);
        ring.push(
          add(
            points[i],
            normal,
            radii[i] * (1 + flute * Math.sin(ang * 5 + i * 0.4)),
          ),
        );
      }
      if (i)
        for (let j = 0; j < sides; j++) {
          const k = (j + 1) % sides,
            col = colors[(i - 1) % colors.length],
            l =
              typeof light == "number" ? light : light[(i - 1) % light.length];
          this.tri(prev[j], prev[k], ring[k], nn[j], col, l, 1, [
            norms[j],
            norms[k],
            nn[k],
          ]);
          this.tri(prev[j], ring[k], ring[j], nn[j], col, l, 1, [
            norms[j],
            nn[k],
            nn[j],
          ]);
        }
      prev = ring;
      norms = nn;
    }
    return this;
  }
  meteor(o:Vec,r:number,h:number,col:number,id:number){
    const variant=id%13
    const spin=new pc.Quat().setFromEulerAngles(variant*37,variant*71,variant*53)
    const point=(j:number,k:number)=>{
      const a=j*tau/7,t=k*Math.PI/5
      const notch=.95+.19*Math.cos(a*3+id+t)+.19*Math.sin(a*2-t*3+variant)
      const y=Math.cos(t)*h
      return add(o,spin.transformVector(v(r*Math.sin(t)*Math.cos(a)*notch+y*.28,y,r*Math.sin(t)*Math.sin(a)*(.75+.13*Math.cos(a*3+id)))))
    }
    for(let j=0;j<7;j++)for(let k=0;k<5;k++){
      const a=point(j,k),b=point(j+1,k),c=point(j+1,k+1),d=point(j,k+1)
      this.tri(a,b,c,sub(a,o),col,0,.92,undefined,true)
      this.tri(a,c,d,sub(c,o),col,0,1,undefined,true)
    }
    if(r>.74){const a=variant*2.4;this.orb(add(o,v(Math.sin(a),.32,Math.cos(a)),r*.69),r*.37,h*.52,0x564341,0,5)}
    return this
  }
  boulder(o: Vec, r: number, height: number, col: number, seed: number) {
    let rings: Vec[][] = [];
    const cnt = 7;
    for (let k = 0; k < 4; k++) {
      let row: Vec[] = [];
      for (let j = 0; j < cnt; j++) {
        let a = (j * tau) / cnt + 0.047 * k + seed,
          rr =
            r *
            [.88,1,.94,.84][k] *
            (0.88 + 0.21 * Math.sin(seed * 12 + j * 21 + k * 0.47));
        row.push(
          add(
            o,
            v(
              rr * Math.cos(a) - k * 0.065 * r,
              height *
                ([-.94,.12,.71,.88][k] +
                  0.12 * Math.cos(a * 3.4 + seed) +
                  0.09 * Math.sin(a)),
              rr * Math.sin(a),
            ),
          ),
        );
      }
      rings.push(row);
    }
    for (let k = 1; k <= 3; k++)
      for (let j = 0; j < cnt; j++) {
        let q = (j + 1) % cnt,
          a = rings[k - 1][j],
          b = rings[k - 1][q],
          d = rings[k][j],
          e = rings[k][q];
        this.tri(a, b, d, sub(a, o), col, 0, 0.45 + k * 0.16,undefined,true);
        this.tri(b, d, e, sub(b, o), col, 0, 0.48 + k * 0.16,undefined,true);
        if (k === 3) this.tri(d, e, add(o, up, height), up, col,0,1,undefined,true);
      }
    return this;
  }

  p: number[] = [];
  n: number[] = [];
  c: number[] = [];
  tri(
    a: Vec,
    b: Vec,
    c: Vec,
    out: Vec,
    color: number,
    light = 0,
    k = 1,
    normals?: Vec[],
    closed = false,
  ) {
    if (this.origin) {
      const x = Math.floor((a.x - this.origin.x) / this.cell + 0.5);
      const y = Math.floor((a.y - this.origin.y) / this.cell + 0.5);
      const z = Math.floor((a.z - this.origin.z) / this.cell + 0.5);
      const key = x + 32 * y + 1024 * z;
      let chunk = this.chunks.get(key);
      if (!chunk) {
        chunk = new Shape();
        this.chunks.set(key, chunk);
      }
      chunk.kind = this.kind;chunk.link=this.link;
      chunk.tri(a, b, c, out, color, light, k, normals, closed);
      return;
    }
    if (a.equals(b) || a.equals(c) || b.equals(c)) return;
    const n = unit(cross(sub(b, a), sub(c, a)));
    const flip = n.dot(out) < 0,
      first = this.p.length / 3;
    if (flip) n.mulScalar(-1);
    // Open sheets such as fins, petals and gills remain visible from both sides.
    if (!flip || !closed) this.indices.push(first, first + 1, first + 2);
    if (flip || !closed) this.indices.push(first, first + 2, first + 1);
    let j = 0;
    const red = Math.min(255, (color >> 16) * k),
      green = Math.min(255, ((color >> 8) & 255) * k),
      blue = Math.min(255, (color & 255) * k);
    for (const t of [a, b, c]) {
      this.uv.push(this.kind, this.link?(t.distance(this.link.a)<t.distance(this.link.b)?this.link.start:this.link.end):Math.min(1, Math.max(0, t.y / 2.1)));
      this.p.push(t.x, t.y, t.z);
      const nn = normals ? normals[j++] : n;
      this.n.push(nn.x, nn.y, nn.z);
      this.c.push(red, green, blue, 255 * light);
    }
  }
  tube(a: Vec, b: Vec, r: number, s: number, col: number, l = 0, h = 7) {
    let axis = unit(sub(b, a)),
      x = unit(cross(axis, Math.abs(axis.y) > 0.95 ? Z : up)),
      z = cross(axis, x);
    const dir = (i: number) =>
      add(mul(x, Math.cos((i * tau) / h)), z, Math.sin((i * tau) / h));
    for (let i = 0; i < h; i++) {
      let u = dir(i),
        w = dir(i + 1),
        A = add(a, u, r),
        B = add(a, w, r),
        C = add(b, w, s),
        D = add(b, u, s),
        o = add(u, w);
      this.tri(A, B, C, o, col, l, 0.93 + (i % 3) * 0.04, undefined, true);
      if (s) this.tri(A, D, C, o, col, l, 1, undefined, true);
      this.tri(a, A, B, mul(axis, -1), col, l, 1, undefined, true);
      if (s) this.tri(b, C, D, axis, col, l, 1, undefined, true);
    }
    return this;
  }
  orb(o: Vec, r: number, y: number, col: number, l = 0, h = 8) {
    let pt = (i: number, j: number) => {
      let t = (i * tau) / h,
        f = (j * Math.PI) / 4;
      return add(
        o,
        v(
          r * Math.sin(f) * Math.cos(t),
          y * Math.cos(f),
          r * Math.sin(f) * Math.sin(t),
        ),
      );
    };
    for (let i = 0; i < h; i++)
      for (let j = 0; j < 4; j++) {
        let a = pt(i, j),
          b = pt(i + 1, j),
          c = pt(i + 1, j + 1),
          d = pt(i, j + 1);
        if (j) this.tri(a, b, c, sub(c, o), col, l, 1, undefined, true);
        if (j < 3) this.tri(a, c, d, sub(d, o), col, l, 1, undefined, true);
      }
    return this;
  }
  ring(o: Vec, r: number, w: number, c: number, h = 22) {
    for (let i = 0; i < h; i++) {
      let p = (j: number) =>
        add(o, v(r * Math.cos((j * tau) / h), 0, r * Math.sin((j * tau) / h)));
      this.tube(p(i), p(i + 1), w, w, c, 1, 4);
    }
    return this;
  }
  mesh() {
    let m = new pc.Mesh(app.graphicsDevice);
    m.setPositions(this.p);
    m.setUvs(0, this.uv);
    m.setNormals(this.n);
    m.setColors32(this.c);
    m.setIndices(this.indices);
    m.update();
    return m;
  }
}
const nonOccluding = new Set([
  "distant",
  "shot",
  "ring",
  "orb",
  "flake",
  "loot",
  "heal",
  "gun",
]);
export function entity(mesh: pc.Mesh, parent = app.root, type = "") {
  let e = new pc.Entity();
  parent.addChild(e);
  e.addComponent("render", {
    castShadows: false,
    layers: nonOccluding.has(type)
      ? [pc.LAYERID_WORLD]
      : [pc.LAYERID_WORLD, sunLayer.id],
    meshInstances: [
      new pc.MeshInstance(
        mesh,
        type === "gun"?gear:type === "enemy"
          ? creature
          : type === "ore" || type === "chip"
            ? crystal
            : type === "distant"
              ? distant
              : mat,
        e,
      ),
    ],
  });
  return e;
}
export function cluster(mesh:pc.Mesh,parent:pc.Entity,matrices:number[],bounds:pc.BoundingBox){
 const d=app.graphicsDevice,e=entity(mesh,parent,"distant")
 const mi=e.render!.meshInstances[0];mi.material=scatter
 const vb=new pc.VertexBuffer(d,pc.VertexFormat.getDefaultInstancingFormat(d),matrices.length/16,{data:new Float32Array(matrices).buffer})
 mi.setInstancing(vb,true);mi.setCustomAabb(bounds)
 e.once("destroy",()=>vb.destroy())
 return mi
}
export function mushroom(
  g: Shape,
  o: Vec,
  u: Vec,
  h: number,
  col: number,
  detail = false,
) {
  const x = unit(cross(u, Math.abs(u.x) > 0.9 ? Z : X)),
    z = cross(u, x);
  const form=Math.abs(Math.floor(h*79+o.x*7+o.z*9))%5
  const twist=form*1.257
  if (detail) {
    const old = g.kind;
    g.kind = 2;
    const at = (a: number, y: number, r: number) =>
      add(
        add(
          add(o, u, y * h),
          x,
          h * (r * Math.cos(a) + (0.055+.012*form) * Math.sin(y * 6 + 0.1)),
        ),
        z,
        h * (r * Math.sin(a) + y * 0.085),
      );
    g.sweep(
      [-0.08, 0.05, 0.22, 0.43, 0.62, 0.76, 0.91].map((y) => at(0, y, 0)),
      [0.121, 0.096, 0.061, 0.048, 0.052, 0.069, 0.13].map((r) => r * h),
      [0x351130, 0x591844, 0x722456, 0x92235c, 0xa3325c, 0xda3a53],
      0.06,
      16,
      0.11,
    );
    g.kind = 9;
    let m = 36;
    for (let j = 0; j < m; j++) {
      let a = (tau * j) / m,
        b = (tau * (j + 1)) / m;
      function point(t: number, k: number) {
        let radius =
          [0.058, 0.22, 0.36, 0.415, 0.43, 0.395, 0.32, 0.18, 0.002][k] *
          (1+.052*Math.sin(5*t+twist)+.041*Math.cos(8*t)+.016*Math.sin(13*t))*(.96+.026*form);
        let y =
          [0.73, 0.845, 0.887, 0.865, 0.89, 0.953, 1.02, 1.057+.017*form, 1.069+.019*form][k] +
          radius *
            (0.047 * Math.sin(t * 7) +
              0.177 * Math.sin(t + twist) +
              0.083 * Math.cos(t * 3+twist)+.018*Math.sin(t*16));
        return add(
          add(add(at(0, 1, 0), u, (y - 1) * h), x, Math.cos(t) * radius * h),
          z,
          Math.sin(t) * radius * h,
        );
      }
      function normal(t: number, k: number) {
        const f = [2.26, 1.92, 1.5, 0.89, 0.23, -0.61, -1, -1.28, -1.55][k];
        return add(
          mul(u, -Math.sin(f)),
          add(mul(x, Math.cos(t)), z, Math.sin(t)),
          Math.cos(f),
        );
      }
      for (let k = 0; k < 8; k++) {
        let A = point(a, k),
          B = point(b, k),
          C = point(b, k + 1),
          D = point(a, k + 1),
          na = normal(a, k),
          nb = normal(b, k),
          nc = normal(b, k + 1),
          nd = normal(a, k + 1);
        let color = [
            0xcf270c,
            0x922012,
            0x891029,
            0xff4681,
            col,
            col,
            col,
            0x89276b,
          ][k],
          emissive = [.84,.64,.48,.31,.035,.018,.012,.008][k];
        g.tri(A, B, C, na, color, emissive, 1, [na, nb, nc]);
        g.tri(A, D, C, na, color, emissive, 1, [na, nd, nc]);
      }
      let positions = [
        at(a - 0.33, 0.68, 0.056),
        add(point(a,1),u,-.022*h),
        add(point(a,2),u,-.015*h),
        point(a, 3),
      ];
      g.sweep(
        positions,
        [.003, 0.009, 0.006, 0.001].map((r) => r * h),
        j % 2 ? [0xda2b21, 0xfe5811, 0xfa711b] : [0xff4512, 0xffb123, 0xff7322],
        0.95,
        4,
      );
      const crest=add(positions[1],u,-.019*h)
      g.tri(positions[0],crest,positions[1],x,0xcf4419,.77)
      g.tri(positions[1],positions[2],crest,x,0xee6912,.84)
      if(j%2===0)g.sweep([positions[1],add(point((a+b)*.5,2),u,-.013*h),point((a+b)*.5,3)],[.009*h,.006*h,.001*h],[0xff7122,0xff9438],.91,4)
      if((j+form)%7===0){
        const end=add(point(a,3),u,-h*(.036+.02*(j%4)))
        g.tube(point(a,3),end,h*.003,h*.001,0xf66396,.31,4)
        g.orb(end,h*.006,h*.01,0xff9b84,.68,5)
      }
      if (j % 5 === 0) {
        let t = a + 0.42;
        g.sweep(
          [
            at(a, 0.035, 0.33),
            at(a, 0.09, 0.122),
            at(t, 0.23, 0.051),
            at(t + 0.23, 0.46, 0.046),
            at(a, 0.63, 0.052),
            point(a, 1),
          ],
          [0.001, 0.032, 0.017, 0.012, 0.009, 0.002].map((r) => r * h),
          [0x8a215b, 0xcb246c, 0x9f2d58, 0xe33c4b, 0xff623a],
          0.21,
          5,
        );
        g.orb(point(a, 6), h * 0.022, h * 0.015, 0xff99a4, 0.63, 6);
      }
      if (j % 9 == 1)
        g.sweep(
          [
            point(a, 2),
            at(a, 0.73, 0.26),
            at(a + 0.3, 0.54, 0.195),
            at(a + 0.62, 0.45, 0.24),
          ],
          [0.009 * h, 0.008 * h, 0.004 * h, 0.001 * h],
          [0xff6c27, 0xf53b5b, 0xfb56b4],
          0.66,
          5,
        );
    }
    g.kind = old;
    return;
  }
  let p = add(add(o, u, h), x, h * 0.077),
    q = add(p, u, -h * 0.16),
    mid = add(add(o, u, h * 0.45), x, -h * 0.05);
  g.tube(add(o, u, -0.19), mid, h * 0.107, h * 0.054, 0x60204e, 0, 7)
    .tube(mid, q, h * 0.054, h * 0.088, 0xbb3766, 0.16)
    .tube(q, p, h * 0.079, h * 0.35, 0x992231, 0.45, 12);
  let m = h>2.2?14:10;
  function rim(i: number, r: number, y: number) {
    let a = (tau * i) / m,
      R = r * h * (1 + 0.085 * Math.cos(5 * a+twist) + 0.04 * Math.sin(3 * a));
    return add(
      add(add(p, x, Math.sin(a) * R), z, Math.cos(a) * R),
      u,
      h * (y + 0.026 * Math.sin(4 * a) + 0.063 * Math.cos(a+twist)),
    );
  }
  for (let i = 0; i < m; i++) {
    let a = rim(i, 0.42, -0.047),
      b = rim(i + 1, 0.42, -0.047),
      c = rim(i, 0.34, 0.065),
      d = rim(i + 1, 0.34, 0.065),
      e = add(p, u, (.1+.02*(form%3)) * h);
    g.tri(a, b, c, u, col, 0.31, 0.86 + 0.13 * Math.sin(i));
    g.tri(b, d, c, u, col, 0.22);
    g.tri(c, d, e, u, col, 0.21);
    g.tri(a, b, q, mul(u, -1), i % 2 ? 0xe75516 : 0xb1431c, 0.71);
    if (h>2.2 && i%2===0) {
      let k = rim(i, 0.24, -0.104);
      g.tube(a, k, 0.009 * h, 0.014 * h, 0xff8d16, 0.97, 4).tube(
        k,
        q,
        0.014 * h,
        0.011 * h,
        0xffd34a,
        1,
        4,
      );
      g.tube(a, b, 0.011 * h, 0.011 * h, 0xff4f98, 0.7, 4);
      if (i % 3 == 0) {
        let t = rim(i, 0.053, -0.38);
        g.tube(k, t, h * 0.023, 0.008 * h, 0xf74959, 0.55, 4);
      }
      if (i % 4 == 0)
        g.orb(rim(i, 0.28, 0.099), 0.026 * h, 0.019 * h, 0xff9c81, 0.88, 5);
    }
  }
}
// Build the same ridged shell at its shoulder and around the debris pivot.
function carapace(g: Shape, i: number, slot: number, o: Vec) {
  const r = sizes[i],
    sign = slot ? 1 : -1,
    normal = unit(v(sign * 0.62, 0.39, 1)),
    x = unit(cross(up, normal)),
    y = cross(normal, x);
  const point = (a: number, b: number, c: number) =>
    add(add(add(o, x, a * r), y, b * r), normal, c * r);
  const shell = [0xbe4677, 0x818e42, 0xb43591, 0xe2a66a, 0xc22a52][i];
  const ring = Array.from({ length: 8 }, (_, k) => {
    const angle = (k * tau) / 8;
    return point(
      0.43 * Math.cos(angle),
      0.46 * Math.sin(angle),
      k % 2 ? 0.015 : -0.055,
    );
  });
  const tip = point(sign * 0.05, 0.06, 0.34),
    back = point(0, 0, -0.17);
  for (let k = 0; k < 8; k++) {
    const a = ring[k],
      b = ring[(k + 1) % 8];
    g.tri(a, b, tip, normal, k % 2 ? shell : 0x59213c, 0.08);
    g.tri(b, a, back, mul(normal, -1), 0x38142e, 0.03);
    g.tube(a, b, 0.025 * r, 0.025 * r, 0xffbf81, 0.34, 4);
  }
  g.sweep(
    [
      point(-sign * 0.22, 0.14, 0.16),
      tip,
      point(sign * 0.32, 0.46, [0.33, 0.3, 0.5, 0.38, 0.56][i]),
    ],
    [0.07 * r, 0.135 * r, 0.004 * r],
    [shell, 0xffbe81],
    0.12,
    6,
  );
}

export function model(t: string, i = 0) {
  let g = new Shape(),
    p = (y: number) => v(0, y);
  g.kind = t == "rock" ? 1 : t == "gun" ? 3 : t == "ore" ? 4 : 2;
  if(t==="shelf"){
 const rand=random("shale"+i)
 g.kind=1
 for(let j=0;j<4;j++){
 const r=j? .11+rand()*.37:1
 const o=j?v((rand()-.5)*1.6,-.016,(rand()-.5)*1.6):v()
 g.boulder(o,r,r*(.11+rand()*.15),[0x493d46,0x524748,0x393543,0x77554b][(i+j)%4],rand()*6)
 }
 g.kind=2
 const hue=[0xff6fa1,0xffc372,0xeb418e][i%3]
 for(let j=0;j<9;j++){
 const a=j*.5+i,o=v(Math.cos(a)*.87,-.03,Math.sin(a)*.87),top=add(o,v(.05*rand(),.11+rand()*.25,.09*rand()))
 if(j%3===0){g.tube(o,top,.014,.006,0xbd4357,.33,4);g.orb(top,.021+.025*rand(),.024,hue,.87,5)}
 else g.tri(o,add(o,X,.059),top,Z,j%2?0xb92562:0xe28133,.19)
 }
 }else if (t === "flake") {
    g.tube(p(-0.22), p(0.05), 0.008, 0.123, 0x611746, 0.05, 4).tube(
      p(0.05),
      p(0.18),
      0.123,
      0.003,
      i,
      0.95,
      4,
    );
  } else if (t === "ore" || t === "chip") {
    g.kind = 4;
    const detached = t === "chip",
      color = mineralColors[i % 3],
      index = Math.floor(i / 3);
    for (const [id, piece] of segments.entries()) {
      if (detached ? id !== index : piece.stage <= index) continue;
      const a = v(...piece.base),
        b = v(...piece.end),
        axis = unit(b);
      const pivot = detached ? mul(add(a, b), 0.5) : v();
      a.sub(pivot);
      b.sub(pivot);
      // Shared oblique split planes let the broken edges mate exactly.
      const dir = unit(sub(b, a)),
        x = unit(cross(dir, Math.abs(dir.y) > 0.95 ? Z : up)),
        z = cross(dir, x);
      const rim = (center: Vec, r: number, k: number) => {
        const angle = (tau * k) / 6,
          radial = add(mul(x, Math.cos(angle)), z, Math.sin(angle));
        const phase = (center.y + pivot.y) * 11;
        return add(
          add(center, radial, r*(1+.078*Math.cos(3*angle+dir.x*11))),
          dir,
          r * (0.51 * Math.sin(angle + phase) + 0.17 * Math.cos(angle * 3)),
        );
      };
      const tip = add(add(b, axis, piece.tip),x,piece.tip*.16);
      for (let k = 0; k < 6; k++) {
        const u = rim(a, piece.r, k),
          w = rim(a, piece.r, k + 1),
          m = rim(b, piece.s, k + 1),
          l = rim(b, piece.s, k);
        const out = sub(u, a);
        g.tri(u, w, m, out, color, 1, 0.93 + (k % 3) * 0.04, undefined, true);
        g.tri(u, l, m, out, color, 1, 1, undefined, true);
        if (piece.tip) g.tri(l, m, tip, out, color, 1, 1, undefined, true);
        g.kind = detached ? 5 : 4;
        if (detached)
          g.tri(a, u, w, mul(dir, -1), color, 1, 1, undefined, true);
        if (!piece.tip && (detached || segments[id + 1].stage <= index))
          g.tri(b, m, l, dir, color, 1, 1, undefined, true);
        g.kind = 4;
      }
      if(piece.tip){
 const edge=rim(b,piece.s,1)
 g.kind=5;g.tube(edge,tip,.009,.002,white,.93,3);g.kind=4
 }
 if(!detached&&piece.base[1]<0){
 g.kind=1;g.boulder(a,piece.r*1.67,.32,0x372c48,id*.41);g.kind=4
 }
    }
  } else if (t == "rock") {
    g.boulder(p(0.3), 1.52, 1.7, 0x3f3344, 0.43)
      .boulder(v(0.83, 0.16, 0.54), 0.91, 1, 0x59465a, 1.26)
      .tube(v(-0.8), v(-0.45, 2.6), 0.62, 0.32, 0x434963, 0, 5);
  } else if (t == "pad") {
    mushroom(g, v(), up, 0.95, gold);
    g.kind=3
    for(let j=0;j<16;j++){
      const a=j*tau/16, at=(r:number,y:number,t=a)=>v(r*Math.sin(t),y,r*Math.cos(t))
      g.tube(at(2.03,-.26),at(2.03,.17),.28,.215,ink,0,7)
       .tube(at(2.17,.18),at(2.17,.18,a+.35),.132,.132,j%2?0x68483f:0x303044,0,6)
       .tube(at(2.16,.306),at(2.16,.306,a+.21),.035,.022,gold,.83,5)
      if(j%4===0)g.sweep([at(.45,.31),at(1.21,.134,a+.24),at(1.97,.213)],[.1,.064,.085],[0xb95820,ink],0,7)
    }
    g.ring(p(0.21), 2.3, 0.065, gold).ring(p(0.27), 1.95, 0.025, white);
    for (let y of [1.3, 1.68])
      for (let s of [-1, 1])
        g.tube(v(s * 0.45, y), p(y + 0.28), 0.08, 0.08, gold, 1);
  } else if (t == "terminal" || t == "beacon") {
    let c = t == "terminal" ? cyan : gold;
    g.kind=3
    for(let j=0;j<14;j++){
      const a=j*tau/14, at=(r:number,y:number,t=a)=>v(r*Math.sin(t),y,r*Math.cos(t))
      for(const y of [.51,1.64,1.88]){
        g.tube(at(.72,y),at(.72,y,a+.414),.108,.108,j%4?0x484856:0x93532c,0,8)
        g.tube(at(.81,y),at(.848,y),.031,.026,j%3?ink:gold,j%3?0:.58,6)
      }
      g.tube(at(.87,-.18),at(.77,.42),.155,.092,0x393848,0,6)
      if(j%2===0)g.tube(at(.786,.53),at(.72,1.64),.032,.046,ink,0,6)
      if(j%3===0)g.sweep([at(.83,.49),at(1.1,.37),at(1.35,.09),at(1.51,-.11,a+.27)],[.075,.063,.067,.11],[0xe5752a,0x423344],0,8)
    }
    g.tube(p(-0.2), p(0.32), 1.2, 0.96, ink)
      .tube(p(0.32), p(1.9), 0.7, 0.54, 0x405169, 0, 6)
      ;g.kind=-3
      g.tube(p(.6),p(1.57),.75,.716,c,.37,28)
      g.kind=3;g
      .ring(p(2), 0.65, 0.06, c)
      .tube(p(2), p(10), 0.039, 0.014, c, 1);
    for (let s of [-1, 1])
      g.tube(v(0.77 * s), v(0.82 * s, 2.5), 0.12, 0.12, bone);
  } else if (t === "crown") {
    g.orb(v(), 0.32, 0.4, 0xff8214, 1, 12);
    g.orb(v(0, 0.1, 0.21), 0.16, 0.17, 0xffffa6, 1, 8);
    for (let k = 0; k < 7; k++) {
      const a = (k * tau) / 7,
        dir = v(Math.sin(a), 0, Math.cos(a));
      g.sweep(
        [
          p(-0.43),
          add(p(-0.1), dir, 0.37),
          add(p(0.26), dir, 0.33),
          add(p(0.53), dir, 0.12),
        ],
        [0.025, 0.095, 0.051, 0.003],
        [0x47103f, 0xec2a61, 0xffcc45],
        0.27,
        6,
      );
    }
  } else if (t == "heart" || t == "husk") {
    if (t === "heart") g.kind = 7;
    for (let j = 0; j < 10; j++) {
      const phase = (j * tau) / 10;
      const limb = (s: number, y: number, r: number) =>
        v(Math.sin(phase + s) * r, y, Math.cos(phase + s) * r);
      g.sweep(
        [
          limb(0.7, -0.21, 4.5),
          limb(0.2, 0.16, 2.8),
          limb(-0.1, 0.32, 1.75),
          limb(-0.38, 0.75, 1.03),
          limb(-0.31, 1.43, 1.06),
          limb(0, 2.09, 1.29),
          limb(0.31, 2.75, 0.92),
          limb(0.5, 3.14, 0.32),
          limb(0.65, 3.67, 0.18),
        ],
        [0.005, 0.11, 0.203, 0.24, 0.165, 0.106, 0.134, 0.07, 0.018],
        [
          0x5f0f39, 0x961339, 0x7a123d, 0x451032, 0x6c1438, 0x942854, 0x6d0e3d,
          0xcb2357,
        ],
        0.04,
        8,
      );
      if (t == "heart") {
        g.orb(
          limb(0.1, 2.51, 1.11),
          0.175,
          0.36,
          j % 2 ? 0xbd164d : 0x812160,
          0.23,
          11,
        );
        g.sweep(
          [
            limb(0.23, 0.17, 2.82),
            limb(-0.14, 0.49, 1.8),
            limb(-0.42, 0.85, 1.19),
            limb(-0.37, 1.45, 1.17),
            limb(0, 2.13, 1.38),
          ],
          [0.007, 0.033, 0.036, 0.021, 0.005],
          [0xfb2a76, 0xff366c, 0xff471c],
          0.89,
          5,
        );
      }
    }
    if (t == "heart") {
      g.kind=-2
      for(let j=0;j<6;j++){
       const a=j*tau/6,at=(y:number,r:number,t=a)=>v(Math.sin(t)*r,y,Math.cos(t)*r)
       g.sweep([at(.58,.22),at(1.14,.57),at(1.84,.79),at(2.32,.63),at(2.91,.28)],[.14,.37,.46,.34,.046],[0x791034,0xff3430,0xff6843,0xae1445],.55,11)
       g.sweep([at(.13,1.76,a-.31),at(.69,.94),at(1.61,1.27,a+.12),at(2.48,.98,a+.26),at(3.31,.14)],[.026,.115,.072,.139,.014],[0x460c39,0x801334],.048,8)
      }
      g.orb(p(1.81), 1.04, 1.3, 0xff270d, 0.76, 20);
      for (let i = 0; i < 11; i++) {
        let a = (i * tau) / 11;
        g.orb(
          v(
            Math.sin(a) * 0.97,
            1.79 + 0.33 * Math.sin(4 * a),
            Math.cos(a) * 0.97,
          ),
          0.166,
          0.27,
          0xffb138,
          1,
          8,
        );
      }
      g.ring(p(0.13), 2.88, 0.02, pink, 44);
    }
  } else if (t == "ship") {
    // Rescue cradle. A pressurised cabin sits above the docking collar.
    g.kind = 3;
    const ceramic = 0xced5df,
      frame = 0x24304a;
    g.tube(p(1.21), p(2.1), 1.58, 2.52, frame, 0, 16)
      .tube(p(2.1), p(3.13), 2.55, 2.33, ceramic, 0, 16)
      .tube(p(3.13), p(3.88), 2.34, 1.43, frame, 0, 16)
      .tube(p(3.88), p(4.14), 1.47, 1.08, ceramic, 0, 16)
      .ring(p(1.24), 1.59, 0.057, cyan, 32)
      .ring(p(3.13), 2.36, 0.037, 0xff8535, 32);
    for (let k = 0; k < 16; k++) {
      const port = (angle: number, r: number, y: number) =>
        v(Math.cos(angle) * r, y, Math.sin(angle) * r);
      const angle = (tau * k) / 16;
      g.tube(
        port(angle, 2.57, 2.08),
        port(angle, 2.35, 3.13),
        0.069,
        0.084,
        frame,
        0,
        5,
      );
      g.tube(
        port(angle + 0.059, 2.05, 3.37),
        port(angle + 0.334, 2.05, 3.37),
        0.101,
        0.101,
        k % 4 ? cyan : gold,
        0.86,
        6,
      );
    }
    for (const side of [-1, 1])
      for (const end of [-1, 1]) {
        const at = (y: number) => v(2.25 * side, y, 1.58 * end);
        g.tube(p(2.26), at(2.5), 0.38, 0.48, frame)
          .tube(at(0.86), at(2.89), 0.53, 0.64, 0xee661d, 0, 10)
          .tube(at(2.88), at(3.38), 0.65, 0.41, ceramic, 0, 10)
          .tube(at(0.58), at(1.45), 0.52, 0.59, frame, 0, 10);
        for (const y of [0.64, 0.93, 1.31, 2.71])
          g.ring(at(y), 0.57, 0.049, y < 1 ? cyan : gold, 10);
        g.tube(at(0.59), at(0.29), 0.45, 0.29, 0x86ffff, 1, 10);
        g.kind = 35;
        g.tube(at(0.31), at(-1.4), 0.307, 0.008, 0x21d5ff, 1, 8);
        g.kind = 3;
      }
  } else if (t === "carapace") {
    carapace(g, i % 5, Math.floor(i / 5), v());
  } else if (t == "enemy") {
    const strain=Math.floor(i/20),mask=Math.floor((i%20)/5);
    i %= 5;
    let c = [0xff660e, 0x9fe920, 0xfd2a88, 0xff9834, 0xff293b][i],
      h = heights[i],
      r = sizes[i];
    const body = [0x762054, 0x344636, 0x772263, 0x5f363a, 0x681035][i],
      shell = i === 3 ? 0xeab885 : body;
    const at = (x: number, y: number, z: number) => v(x * r, h + y * r, z * r);
    const widths = (...a: number[]) => a.map((x) => x * r);
    if(strain===1){
      for(let j=-2;j<=2;j++){
        const a=at(j*.21,.41,-.27),b=at(j*.44,1.67-.19*Math.abs(j),-.64)
        g.tube(a,b,.09*r,.22*r,0x269581,.16,8)
        g.orb(b,.24*r,.13*r,0x72ffe4,1.15,9)
      }
    }
    if(strain===2){
      for(let j=0;j<3;j++){
        const y=.49+j*.35,k=r*(1.27-j*.28)
        g.tube(at(0,y,-.23),at(0,y+.36,-.23),k,k-.33*r,0xa94623,.04,12)
        g.tube(at(0,y,-.23),at(0,y+.07,-.23),k,k,0xffb62a,1.25,12)
      }
    }
    g.orb(at(0, -0.13, -0.18), r * 0.91, r * 0.78, 0x210f24, 0, 14);
    for (let side of [-1, 1]) {
      for (let j = 0; j < 3; j++) {
        const z = 0.66 - 0.73 * j,
          s = side * (j == 1 ? 1.15 : 1),
          extent = (i == 2 ? 2.5 : 1.97) - j * 0.06;
        const leg = [
          at(0.53 * s, -0.14, z * 0.61),
          at(0.88 * s, -0.18, z * 0.86),
          at(1.25 * s, 0.19, z * 1.09),
          at(1.47 * s, 0.25, z * 1.27),
          at(1.69 * s, -0.12, z * 1.45),
          v(s * extent * r * 0.95, h * 0.28, z * 1.63 * r),
          v(s * extent * r, 0.01, z * 1.72 * r),
        ];
        g.kind = 10 + j + (side > 0 ? 3 : 0);
        g.sweep(
          leg,
          widths(0.21, 0.135, 0.12, 0.14, 0.115, 0.062, 0.002),
          [0x371126, 0x84204e, 0x9c365f, 0x591e48, 0x390f32, 0xe09775],
          0,
          8,
        );
        for(const k of [1,3,4]){
          const a=leg[k],b=leg[k+1],along=(t:number)=>v().lerp(a,b,t)
          g.sweep([a,along(.21),along(.67),along(.95)],widths(.101,.163,.129,.076),[0x30162b,shell,0x471536],.035,7)
          g.tube(along(.15),along(.214),r*.165,r*.168,0xec4076,.37,6)
        }
        g.orb(leg[3], r * 0.146, r * 0.135, shell, 0.03);
        g.tube(
          leg[3],
          add(leg[3], v(0.07 * s, 0.33, -0.11), r),
          0.093 * r,
          0,
          0xc44a60,
          0.11,
          6,
        );
        g.sweep(
          [leg[2], add(leg[3], up, 0.1 * r), leg[4]],
          widths(0.007, 0.026, 0.003),
          [c],
          0.84,
          4,
        );
        g.kind = 2;
      }
    }
    // Separate overlapping plates, nested sockets and hook-shaped mandibles
    for (let j = 0; j < 3; j++) {
      const z = 0.36 - j * 0.49;
      g.orb(
        at(0, 0.24 - j * 0.055, z),
        r * (0.91 - 0.06 * j),
        r * (0.74 - 0.04 * j),
        j == 0 ? shell : 0x4b1640,
        0.01,
        16,
      );
      for (let side of [-1, 1]) {
        g.sweep(
          [
            at(side * 0.33, 0.46, z + 0.18),
            at(side * 0.78, 0.27, z + 0.09),
            at(side * 0.93, -0.01, z),
            at(side * 1.01, -0.29, z - 0.17),
          ],
          widths(0.15, 0.21, 0.13, 0.003),
          [shell, body, 0x300b32],
          0,
          8,
        );
        g.orb(
          at(side * 0.78, 0.44, z + 0.21),
          r * 0.093,
          r * 0.099,
          c,
          0.98,
          7,
        );
      }
    }
    g.orb(at(0, -0.19, 0.864), r * 0.59, r * 0.64, 0x1c0613, 0, 14);
    g.orb(at(0, -0.27, 1.234), r * 0.31, r * 0.372, 0xb31907, 0.68, 12);
    for (let j = -2; j <= 2; j++) {
      let x = j * 0.115;
      g.sweep(
        [
          at(x, -0.05, 1.52),
          at(x, -0.28, 1.59),
          at(x, -0.53 + 0.11 * Math.cos(j * 3), 1.46),
        ],
        widths(0.024, 0.052, 0.012),
        [0xff9010, 0xffcf31],
        1,
        6,
      );
    }
    for (let j = -4; j <= 4; j++) {
      let x = j * 0.122;
      g.tube(
        at(x, 0.17 - 0.24 * x * x, 1.48 - 0.31 * x * x),
        at(x * 0.96, -0.06 - 0.14 * (j % 2 == 0 ? 1 : 0), 1.55 - 0.45 * x * x),
        0.076 * r,
        0.001,
        0xffd6b4,
        0.19,
        6,
      );
      g.kind = 34;
      g.tube(
        at(x, -0.62 + 0.42 * x * x, 1.39),
        at(x, -0.36 + 0.19 * x * x, 1.54),
        0.062 * r,
        0.003,
        0xffc39c,
        0.22,
        5,
      );
      g.kind = 2;
    }
    for (let side of [-1, 1]) {
      g.kind = 16;
      g.sweep(
        [
          at(side * 0.65, -0.2, 0.82),
          at(side * 0.66, -0.51, 1.04),
          at(side * 0.47, -0.72, 1.33),
          at(side * 0.32, -0.45, 1.6),
        ],
        widths(0.14, 0.19, 0.1, 0.008),
        [body, 0x982a47, 0xffaf85],
        0.1,
        10,
      );
      g.kind = 2;
      for (let [x, y, z, size] of [
        [0.304, 0.394, 1.215, 0.18],
        [0.609, 0.234, 0.998, 0.102],
        [0.534, 0.62, 0.929, 0.088],
        [0.193, 0.803, 0.859, 0.074],
      ]) {
        g.orb(
          at(x * side, y, z),
          size * r * 1.28,
          size * r * 1.35,
          0x47142b,
          0,
          10,
        );
        g.orb(
          at(x * side, y, z + size * 0.75),
          size * r,
          size * r * 0.9,
          c,
          1,
          12,
        );
        g.orb(
          at(x * side, y + 0.19 * size, z + size * 1.59),
          size * r * 0.45,
          size * r * 0.45,
          0xffef90,
          1,
          8,
        );
      }
    }
    for (const slot of [0, 1]) {
      const center = v(...shoulder(i, slot));
      if (!exposed(mask, slot)) {
        g.kind = 18 + slot;
        carapace(g, i, slot, center);
        g.kind = 2;
        continue;
      }
      const normal = unit(v((slot ? 1 : -1) * 0.62, 0.39, 1));
      g.orb(
        add(center, normal, -0.13 * r),
        0.37 * r,
        0.37 * r,
        0x260921,
        0.02,
        12,
      );
      g.kind = 17;
      g.orb(center, 0.274 * r, 0.274 * r, 0x00f5da, 1, 12);
      g.orb(
        add(center, normal, 0.183 * r),
        0.133 * r,
        0.133 * r,
        0xdcffff,
        1,
        9,
      );
      g.kind = 2;
    }
    if (i == 1) mushroom(g, p(h), up, 1.48, c, true);
    if (i === 4) {
      g.kind = 7;
      for (let j = 0; j < 17; j++) {
        const angle = (j * tau) / 17;
        const dir = v(Math.cos(angle), 0, Math.sin(angle));
        const reach = j % 2 ? 1.95 : 1.53;
        const tip = add(p(3.4 + 0.44 * Math.sin(angle * 3)), dir, reach);
        g.sweep(
          [
            add(p(1.42), dir, 0.74),
            add(p(2.1), dir, 1.38),
            tip,
            add(tip, up, 0.49),
          ],
          [0.12, 0.22, 0.085, 0.003],
          [0x451036, 0xac2065, 0xffb55d],
          0.14,
          7,
        );
        g.orb(tip, 0.112, 0.18, 0xff4370, 0.93, 7);
      }
      g.kind = 2;
    }
    if (i == 2 || i == 3 || i == 4)
      for (let j = 0; j < (i == 4 ? 13 : 5); j++) {
        let a = i == 4 ? (j * tau) / 13 : (j - 2) * 0.45;
        const base = v(Math.sin(a), 0, -Math.cos(a));
        g.sweep(
          [
            add(p(h), base, 0.25 * r),
            add(p(h + 0.66 * r), base, 0.83 * r),
            add(p(h + 1.16 * r), base, 1.04 * r),
            add(p(h + 1.55 * r), base, 0.87 * r),
          ],
          widths(0.27, 0.21, 0.125, 0.001),
          [shell, i == 4 ? 0xed2453 : shell, i == 2 ? pink : bone],
          0.24,
          8,
        );
      }
  } else if (t == "gun") {
    let c = [0xb64d17, 0xae2644, 0x168ca5][i],
      steel = 0x827986,
      black = 0x11121f;
    function block(
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      len: number,
      col: number,
      l = 0,
    ) {
      let bevel = Math.min(w, h) * 0.18;
      let ring = [
        [-w + bevel, -h],
        [w - bevel, -h],
        [w, -h + bevel],
        [w, h - bevel],
        [w - bevel, h],
        [-w + bevel, h],
        [-w, h - bevel],
        [-w, -h + bevel],
      ];
      for (let j = 0; j < 8; j++) {
        let r = ring[j],
          s = ring[(j + 1) % 8],
          a = v(x + r[0], y + r[1], z),
          b = v(x + s[0], y + s[1], z),
          d = add(a, Z, -len),
          e = add(b, Z, -len),
          out = v(r[0] + s[0], r[1] + s[1]);
        g.tri(a, b, d, out, col, l, 1, undefined, true);
        g.tri(b, d, e, out, col, l, 1, undefined, true);
        g.tri(a, b, v(x, y, z), Z, col, l, 1, undefined, true);
        g.tri(d, e, v(x, y, z - len), mul(Z, -1), col, l, 1, undefined, true);
      }
    }
    for(const side of [-1,1]){
      for(let j=0;j<8;j++){
        const z=.123-j*.019
        block(.092*side,.031,z,.009,.036,.012,j%3?0x352e3a:c)
        block(.101*side,.033,z,.002,.022,.005,black)
      }
      for(let j=0;j<3;j++){
        const z=.089-j*.04
        block(.041*side,.109,z,.009,.002,.032,0x312b38)
        g.tube(v(.04*side,.109,z),v(.04*side,.113,z),.005,.004,steel,0,6)
      }
      for(let j=0;j<4+i;j++){
        block(side*(.094+i*.009),.043,-.485-j*.026,.012,.04,.016,j%2?c:steel)
      }
    }
    for(let j=0;j<6;j++){
      const k=j*.118,a=v().lerp(v(-.285,-.255,-.058),v(-.173,-.132,-.39),k)
      g.tube(a,add(a,v(.013,.015,-.028)),.123-j*.006,.119-j*.006,j===2?c:0x282132,0,16)
    }
    block(0, 0, 0.14, 0.098, 0.099, 0.76, black);
    block(0, 0.004, 0.18, 0.084, 0.089, 0.24, c);
    block(0, 0.008, -0.055, 0.113, 0.11, 0.18, steel);
    block(0, 0.006, -0.115, 0.116, 0.113, 0.025, black);
    block(0, 0.008, -0.243, 0.108, 0.098, 0.225, c);
    block(0, 0.005, -0.472, 0.096, 0.087, 0.167, steel);
    block(0, 0.106, -0.15, 0.057, 0.024, 0.45, black);
    for (let j = 0; j < 12; j++)
      block(0, 0.13, -0.235 - j * 0.029, 0.054, 0.009, 0.014, 0x485161);
    for (let s of [-1, 1]) {
      block(s * 0.106, 0, -0.27, 0.009, 0.047, 0.18, 0x202135);
      for (let j = 0; j < 7; j++)
        block(s * 0.114, 0.014, -0.28 - j * 0.023, 0.004, 0.026, 0.012, black);
      block(s * 0.113, 0.074, -0.26, 0.005, 0.008, 0.17, cyan, 1);
      block(s * 0.038, 0.151, -0.55, 0.01, 0.025, 0.03, black);
      for (let z of [-0.078, -0.193, -0.53, -0.59])
        g.tube(
          v(s * 0.092, 0.04, z),
          v(s * 0.116, 0.04, z),
          0.009,
          0.009,
          black,
          0,
          6,
        );
    }
    block(0, 0.143, -0.05, 0.069, 0.052, 0.134, steel);
    block(0, 0.143, -0.043, 0.058, 0.045, 0.01, black);
    block(0, 0.145, -0.04, 0.042, 0.026, 0.01, 0x083b49, 0.28);
    // Recessed seven-segment ammo display, individual bolts and carbon ribs.
    block(0, 0.143, -0.038, 0.049, 0.036, 0.007, 0x001422);
    for (let k = 0; k < 2; k++) {
      const x = k ? 0.021 : -0.021;
      for (let j = 0; j < 7; j++) {
        g.kind = 20 + 7 * k + j;
        if (j == 0 || j == 3 || j == 6)
          block(
            x,
            0.143 + (3 - j) * 0.008,
            -0.033,
            0.012,
            0.0022,
            0.006,
            cyan,
            1,
          );
        else
          block(
            x + (j == 2 || j == 5 ? 0.012 : -0.012),
            0.143 + (j < 3 ? 0.012 : -0.012),
            -0.033,
            0.0024,
            0.011,
            0.006,
            cyan,
            1,
          );
      }
    }
    g.kind = 3;
    for (let side of [-1, 1]) {
      block(0.076 * side, 0.069, -0.048, 0.018, 0.022, 0.219, black);
      block(0.076 * side, 0.091, -0.079, 0.013, 0.005, 0.119, c);
      block(0.094 * side, 0.04, -0.32, 0.008, 0.043, 0.16, black);
      for (let j = 0; j < 6; j++) {
        let z = -0.274 - j * 0.029;
        block(0.119 * side, 0.014, z, 0.003, 0.022, 0.017, 0x080918);
        block(
          0.122 * side,
          0.011,
          z,
          0.002,
          0.012,
          0.008,
          j % 3 == 2 ? 0xe96623 : 0x423541,
        );
      }
      for (let j = 0; j < 4; j++) {
        let z = -0.07 - 0.036 * j;
        block(
          0.111 * side,
          0.055,
          z,
          0.012,
          0.037,
          0.026,
          j % 2 ? steel : 0x353646,
        );
        g.tube(
          v(side * 0.123, 0.049, z - 0.013),
          v(side * 0.128, 0.049, z - 0.013),
          0.008,
          0.008,
          0x14131f,
          0,
          6,
        );
      }
    }
    for (let j = 0; j < 5; j++)
      block(-0.034 + j * 0.017, 0.116, -0.296, 0.004, 0.027, 0.015, 0xa2a2ab);
    block(0, 0.157, -0.571, 0.012, 0.009, 0.015, 0xff6435, 0.92);
    g.sweep(
      [
        v(-0.316, -0.32, 0.12),
        v(-0.273, -0.239, -0.12),
        v(-0.211, -0.152, -0.28),
        v(-0.132, -0.101, -0.455),
      ],
      [0.107, 0.116, 0.09, 0.068],
      [0x37293a, 0xd2ad93, black],
      0,
      12,
    );
    for (let j = 0; j < 4; j++) {
      let z = -0.395 - j * 0.046;
      g.sweep(
        [
          v(-0.072, -0.117, z),
          v(-0.133, -0.072, z),
          v(-0.135, -0.024, z - 0.009),
          v(-0.105, 0.013, z - 0.017),
        ],
        [0.032, 0.027, 0.024, 0.017],
        [0x191326, 0x413149, 0x292438],
        0,
        8,
      );
      g.tube(
        v(-0.144, -0.064, z),
        v(-0.148, -0.029, z - 0.007),
        0.018,
        0.017,
        0x6e5660,
        0,
        6,
      );
    }
    block(0, 0.094, 0.146, 0.065, 0.01, 0.171, black);
    for (const s of [-1, 1]) {
      block(s * 0.063, 0.106, 0.144, 0.007, 0.008, 0.172, 0x564c55);
      block(s * 0.067, 0.151, -0.063, 0.005, 0.031, 0.083, 0x222135);
      for (let j = 0; j < 4; j++)
        block(
          s * 0.074,
          0.149,
          -0.073 - j * 0.018,
          0.004,
          0.022,
          0.009,
          j == 0 ? c : black,
        );
      for (const y of [0.108, 0.176])
        g.tube(
          v(s * 0.052, y, -0.037),
          v(s * 0.052, y, -0.033),
          0.004,
          0.004,
          0xa29784,
          0,
          6,
        );
    }
    block(0, 0.095, 0.158, 0.085, 0.012, 0.044, 0x2c2730);
    block(0, 0.098, 0.189, 0.081, 0.014, 0.029, c);
    for (let j = 0; j < 3; j++)
      block(0, 0.105, 0.103 - 0.036 * j, 0.028, 0.004, 0.017, cyan, 0.96);
    for (let j = -i; j <= i; j++) {
      let x = j * 0.064;
      g.tube(
        v(x, 0.016, -0.61),
        v(x, 0.016, -0.88),
        0.047,
        0.041,
        black,
        0,
        10,
      );
      for (let z of [-0.68, -0.76, -0.81])
        g.tube(
          v(x, 0.016, z),
          v(x, 0.016, z - 0.027),
          0.052,
          0.052,
          z == -0.76 ? c : steel,
          0,
          10,
        );
    }
    g.tube(
      v(-0.22, -0.32, 0.07),
      v(-0.116, -0.132, -0.45),
      0.1,
      0.073,
      black,
      0,
      10,
    );
    for (let j = 0; j < 5; j++)
      g.tube(
        v(-0.128, -0.15, -0.32 - j * 0.04),
        v(-0.128, -0.14, -0.35 - j * 0.04),
        0.081,
        0.082,
        0x32304a,
        0,
        10,
      );
  } else if (t == "node" || t == "tendril" || t == "pod") {
    let c = t == "pod" ? 0xcdfa44 : pink;
    g.tube(p(-0.2), p(1), 0.47, 0.22, 0x77365d).orb(p(1), 0.51, 0.72, c, 0.86);
    for (let j = 0; j < 6; j++) {
      let t = (j * tau) / 6;
      let branch = (r: number, y: number, a = 0) =>
        v(r * Math.cos(t + a), y, r * Math.sin(t + a));
      g.sweep(
        [
          branch(0.93, 0, -0.5),
          branch(0.53, 0.48),
          branch(0.58, 1, 0.33),
          branch(0.46, 1.44, 0.51),
          branch(0.11, 1.83, 0.77),
        ],
        [0.04, 0.15, 0.11, 0.07, 0.001],
        [0x4b1735, 0x89205a, 0xbb3e4f],
        0.05,
        7,
      );
      g.orb(branch(0.48, 1.17), 0.118, 0.17, 0xffab43, 0.93);
    }
    for (let j of [-1, 1])
      g.tube(v(j * 0.74), v(j * 0.42, 1.77), 0.19, 0.027, bone);
  } else if (t == "heal") {
    g.tube(p(-0.3), p(0.3), 0.1, 0.1, 0x44ff75, 1).tube(
      v(-0.3),
      v(0.3),
      0.1,
      0.1,
      0x44ff75,
      1,
    );
  } else if (t == "ring") g.ring(v(), 1, 0.034, i || pink);
  else g.orb(v(), 1, 1, i || cyan, 1, 5);
  return g.mesh();
}
