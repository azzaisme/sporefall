import {cuticleMap} from "./cuticle"
import {visibility} from './occlusion'
import {animal,flower,wings} from "./fauna"
import {rescueShip,transmitter} from "./hardware"
import {lathe} from "./sculpt"
import {curiosity,mascot} from "./curios";
import {oddities} from "./collection.ts";
import {realms} from "./outer.ts";
import {indexFaces} from "./shards.ts"
import {fruitGeometry} from "./fruit"
import { sunDirection, sunLayer, installSunLayer } from "./sunlight";
import { shoulder, heights, sizes, exposed } from "./armour.ts";
import { segments, mineralColors } from "./fracture.ts";
import * as pc from "playcanvas";
import { random } from "./rules.ts";
import {V,v,up,X,Z,tau,add,sub,mul,unit,cross,rotation,type Vec} from "./vectors.ts"
export * from "./vectors.ts"
export const cyan = 0x45fff1,
  pink = 0xff357d,
  gold = 0xffb449,
  white = 0xf5fcff,
  ink = 0x192339,
  bone = 0xffe4c4;
export const colors = [
    0x403747, 0x337d93, 0x93453e, 0x683d72, 0x903577, 0x575482, 0x9898aa,0x417c8f,0x9a4827,...realms.map(r=>r.ground),
  ],
  caps = [0xc52386, 0x16e7d2, 0xff8435, 0xff285a, 0xfb39c5, 0xffe6bf, 0xffb25c,0x53ebbb,0xff6933,...realms.map(r=>r.hue)];
import {strataMap,skyProbe} from "./strata"
let gear:pc.ShaderMaterial,scatter:pc.ShaderMaterial,crossing:pc.ShaderMaterial
export function lodMaterial(blend:boolean){return blend?crossing:mat}
let shared: pc.ShaderMaterial[];
let app: pc.Application,
  mat: pc.ShaderMaterial,
  membrane:pc.ShaderMaterial,plume:pc.ShaderMaterial,creature: pc.ShaderMaterial,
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
 uniform vec4 feet[2]; uniform float thrust; uniform float unfurl; uniform vec4 pose; uniform float rupture;uniform vec4 gait; uniform float crawl; uniform mat4 matrix_model; uniform mat4 matrix_viewProjection;
 varying vec3 wingBase; varying float openness; varying vec3 n,p; varying vec4 c; varying vec3 local;
 #ifdef CRYSTAL
 uniform vec4 mineralWear[3];
 varying float fracture;
 #endif
 void main(){surface=aSurface;local=aPosition;wingBase=aPosition;
 openness=1.;
 if(surface.y<=-10.&&surface.y>=-11.){
   openness=-surface.y-10.;
   surface.y=clamp(local.y/2.1,0.,1.);
 }
 #ifdef CRYSTAL
 int shard=int(surface.y*.5);
 surface.y-=float(shard)*2.;
 fracture=mineralWear[shard/4][shard%4];
 if(fracture>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
 #endif
 #ifdef SOLAR_PASS
 // Ground and drifting spores share the scenery batches. Clip all three
 // vertices together before rasterisation, keeping the solid scenery.
 if(surface.x==8.||surface.x==6.){gl_Position=vec4(2.,2.,2.,1.);return;}
 #endif
 if(surface.x==-8.){
   float freeEnd=aSurface.y*aSurface.y;
   float phase=dot(local.xz,vec2(6.,9.));
   local.xz+=freeEnd*vec2(.006*sin(crawl*.119+phase),.004*cos(crawl*.084+phase));
 }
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
 #ifdef EQUIPMENT
 // Tags are local to the equipment material. Animate the external energy cells
 // in the original draw call, leaving the display and silhouette anchors fixed.
 if(surface.x==-21.) local.x+=sign(local.x)*.035*pose.x;
 if(surface.x==-22.) local.y+=.031*pose.x;
 if(surface.x==-23.) local.z+=.034*pose.x;
 #endif
 #ifdef EXHAUST
 local.y=.19+(local.y-.19)*thrust;
 #endif
 if(surface.x==56.)local.xz*=1.+unfurl*smoothstep(-.16,.59,local.y);
 #ifdef CREATURE
 if(surface.x==82.)local.y+=(.042*sin(crawl*.19+local.z)+.17*gait.z)*smoothstep(.4,2.,abs(local.x));
 if(surface.x==83.){
   float endWeight=1.-smoothstep(.05,2.09,local.y);
   local.x+=endWeight*(.18*sin(crawl*.19-local.y*2.31+local.z*3.)+sign(local.x)*gait.z*.31);
   local.z+=endWeight*.143*cos(crawl*.137-local.y*2.4+local.x);
 }
 if(surface.x>=70.&&surface.x<=75.){
   float root=mod(surface.x-70.,3.);
   float span=max(0.,abs(local.x)-(root==2.?.51:.172));
   float f=crawl*(root==2.?.47:2.86)-root*.72-span*.31;
   local.y+=sin(f)*span*(root==2.?.071:.087);
   local.z+=cos(f)*span*.073;
   local.y+=.041*span*sin(f-.87*span+wingBase.y*3.4);
 }
 #ifdef WING
 if(surface.x==88.){
    float time=crawl*.427+surface.y*6.283;
    local.y+=.15*sin(time*2.1+local.x*.51);
    local.z+=.142*cos(time*1.87);
    local.x+=.083*sin(time*2.31);
 }
 #endif
 if(surface.x==76.)local.z+=gait.z*.361*(1.-smoothstep(.14,.831,local.y));
 if(surface.x==77.)local.z-=gait.y*.104*smoothstep(1.2,1.72,local.y);
 if(surface.x==78.)local.y-=gait.z*.11;
 if(surface.x==79.)local.x*=1.+.47*gait.z*smoothstep(.9,1.5,local.z);
 if(surface.x>=60.&&surface.x<68.){
   int foot=int(surface.x-60.);
   float offset=feet[foot/4][foot%4];
   float w=1.-smoothstep(.05,1.01,local.y);
   float phase=gait.x+3.141593*mod(surface.x+floor(surface.x*.5),2.)+float(foot/2)*.24;
   float lift=max(0.,sin(phase))*gait.y;
   local.y+=offset*w+.238*lift*w;
   local.z+=cos(phase)*.246*w*gait.y;
   local.x*=1.-.32*pose.y*w;
   local.y+=.24*pose.y*w;
 }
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
 // The integer from 100 is the guide arrow index along the geodesic.
 if(surface.x>=100.){
   float pulse=max(0.,cos((surface.x-100.)*.88-crawl*.42));
   c.rgb=mix(c.rgb,vec3(1.,.92,.49),pulse*pulse*pulse*pulse);
 }
 c.rgb+=vec3(1.,.62,.36)*gait.w; c.a+=gait.w*.44;gl_Position=matrix_viewProjection*vec4(p,1.);

 }`,
    // Generate constant lamp indices so drivers can skip unused lights without dynamic array lookups.
    fragmentGLSL: `
 #ifdef SOLAR_PASS
 void main(){gl_FragColor=vec4(1.);}
 #else
 varying vec3 wingBase; varying float openness; varying vec3 n,p; varying vec4 c; varying vec3 local; varying vec2 surface;
 uniform vec3 view_position;uniform vec3 solarDir; uniform vec3 giantDir;uniform vec3 giantTint;
 uniform float crawl;uniform vec2 plateWear;varying float fracture; uniform float lightCount; uniform float vulnerable; uniform float rupture; uniform float beat; uniform float rounds;
 uniform samplerCube reflections;
 #ifdef CRYSTAL
 uniform sampler2D uSceneColorMap;
 uniform mat4 matrix_view;
 #endif
 uniform float debugSurface; uniform float signal;
 uniform float pressure;uniform float lodFade;uniform float tierDetail;
 uniform sampler2D cuticle;uniform sampler2D faults;uniform sampler2D shadowTile;uniform vec4 bakedCenter;
 uniform sampler2D grit;uniform sampler2D contacts;
 uniform vec4 lamps[13];
 uniform vec3 glows[13];
 uniform vec4 flare;uniform vec3 planet;
 // Wrap diffuse light around the sheath and attenuate transmitted light
 // per channel with increasing optical path.
 vec3 tissue(vec3 normal,vec3 viewDir,float thickness,float shadow){
   float nl=dot(normal,solarDir);
   float wrap=max(0.,(nl+.6)*.625);
   float forward=pow(max(0.,dot(-viewDir,solarDir)),5.);
   float path=thickness/(.36+.64*abs(dot(normal,viewDir)));
   vec3 transmit=exp(-vec3(.84,3.2,1.94)*path);
   return shadow*(vec3(.28,.041,.077)*wrap+transmit*vec3(1.,.26,.26)*(.16+max(0.,-nl))*(.36+1.74*forward));
 }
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
 #ifdef EQUIPMENT
 alloy=alloy || (kind<=-21. && kind>=-23.);
 #endif
 bool ground=kind==8.||(kind>=41.&&kind<=43.);bool rock=kind==1.||ground;
 bool organic=kind==-7.||kind==-6.||kind==2.||kind==9.||kind==18.||kind==19.;
 float scale=alloy?1.25:.14;
 vec3 coord=p-(bakedCenter.w>.5?bakedCenter.xyz:planet);
 #ifdef DISTANT
 coord=local;
 #endif
 vec3 t=rock?coord*scale:local*scale;
 vec3 tex=texture2D(grit,t.yz).rgb*w.x+texture2D(grit,t.xz).rgb*w.y+texture2D(grit,t.xy).rgb*w.z;
 vec3 dust=texture2D(grit,t.xz*5.6+t.y*.71, .83).rgb;
 // Leave the original noise in the rupture branch, preserving its
 // clipping schedule. Only damp colour and normal modulation.
 vec3 damageGrain=tex,damageDust=dust;
 if(!rock){
    tex=mix(vec3(.48,.5,.5),tex,alloy?.68:.43);
    dust=mix(vec3(.5),dust,.43);
 }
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
 slope+=(vec3(0.,a.g-.5,a.r-.5)*w.x+vec3(b.r-.5,0.,b.g-.5)*w.y+vec3(f.rg-.5,0.)*w.z)*.31*nearDetail;
 fine=mix(.5,dot(vec3(a.a,b.a,f.a),w),nearDetail);
 layer.b*=mix(1.,dot(vec3(a.b,b.b,f.b),w),nearDetail*.41);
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
 vec3 face=normalize(n);
 vec3 ray=refract(-eye,face,.675);
 vec3 reflection=reflect(-eye,face);
 float grazing=1.-clamp(dot(face,eye),0.,1.);
 float fresnel=.042+.958*pow(grazing,4.);
 vec2 uv=gl_FragCoord.xy/vec2(textureSize(uSceneColorMap,0));
 vec2 bend=(mat3(matrix_view)*(ray+eye)).xy*.28/max(1.,dist);
 vec2 sampleUV=clamp(uv+bend,.002,.998);
 vec4 scene=texture2D(uSceneColorMap,sampleUV);
 if(tierDetail>1.5){
   scene.r=texture2D(uSceneColorMap,sampleUV+bend*.09).r;
   scene.b=texture2D(uSceneColorMap,sampleUV-bend*.09).b;
 }
 // Reject nearer silhouettes at refracted coordinates.
 if(scene.a>1./(1.+dist*.15)+.012)scene=texture2D(uSceneColorMap,uv);
 vec3 through=mix(textureLod(reflections,ray,0.).rgb,scene.rgb,step(.001,scene.a));
 float height=smoothstep(0.,.55,surface.y);
 float path=(1.45-.81*height)*(.86+grazing);
 vec3 inside=local+ray*(.24+.17*path);
 float facet=.5+.5*dot(face,normalize(vec3(.83,.25,.48)));
 vec3 absorption=mix(vec3(3.8,1.85,.52),vec3(3.4,.43,.28),facet);
 vec3 deep=mix(vec3(.042,.008,.26),vec3(.001,.164,.23),facet*facet);
 result=through*exp(-absorption*path)*1.52+deep*(.14+.49*height);
 // Intersect two families of internal planes with the refracted ray.
 vec2 prism=vec2(dot(inside,vec3(1.1,.57,-.76)),dot(inside,vec3(-.76,.91,.56)));
 vec2 cut=abs(fract(prism)-.5);
 // Integrate the thin internal lines over the pixel footprint. Far crystals
 // retain their facets without flashing single-pixel white lines during movement.
 vec2 footprint=max(fwidth(prism),vec2(.0001));
 vec2 beamWidth=vec2(.0106)+footprint*.55;
 vec2 lines=exp(-cut/beamWidth)*(.0106/beamWidth);
 float caustic=max(lines.x,lines.y);
 vec2 split=fract(prism);
 float internal=smoothstep(.12,.84,split.x*split.y);
 vec3 secondary=reflect(ray,normalize(vec3(.56,-.36,.75)));
 vec3 mirror=textureLod(reflections,secondary,0.).rgb;
 result*=.38+.86*split.y;
 result+=internal*(mirror*vec3(.07,.84,1.)+vec3(.018,.36,.69));
 result+=vec3(.084,.008,.31)*pow(1.-split.x,4.)*(1.-split.y);
 result+=vec3(.03,.88,.96)*pow(split.y,18.)*split.x;
 float flash=pow(max(0.,dot(light,reflection)),44.);
 float sweep=.5+.5*sin(inside.y*5.+inside.z*4.-crawl*.19);
 float spark=pow(max(0.,1.-length(fract(inside*8.)-.5)*7.),3.);
 float resolve=1.-smoothstep(.035,.14,max(footprint.x,footprint.y));
 result+=vec3(.25,.95,1.)*(caustic*(.045+.75*sweep*sweep)+spark*9.*resolve);
 // Iridescent bevels reflect the surrounding sky at grazing angles.
 float edgeGlint=pow(max(0.,dot(reflection,normalize(vec3(-.4,.76,.52)))),18.);
 result+=vec3(.73,1.,1.21)*edgeGlint*(.17+1.07*grazing);
 result+=vec3(.42,.07,.9)*pow(1.-facet,4.)*.84;
 result=mix(result,textureLod(reflections,reflection,0.).rgb*1.27+vec3(.04,.52,.8),fresnel);
 result+=vec3(.74,1.,1.)*(flash*4.+pow(grazing,7.)*.86+pow(facet,24.)*.08);
 }
 if(kind==5.)result=c.rgb*(.81+.8*tex.r)+gloss;
 if(kind==-10.){
   float sheen=pow(.5+.5*sin(dot(local,vec3(3.,5.,1.))+crawl*.18+eye.x*8.),6.);
   result=mix(vec3(.018,.24,.48),vec3(.23,1.13,1.46),rim)+vec3(.9,1.,1.)*sheen*1.31;
 }
 if(kind==4.)result+=vec3(.006,.048,.16)*(.27+rim+.19*sin(crawl*.24+local.y*4.));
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
 vec3 axis=normalize(cross(light,vec3(0.,1.,0.)));vec3 q=p-bakedCenter.xyz+n*.043;
 vec2 uv=.5+vec2(dot(q,axis),dot(q,cross(axis,light)))/64.;
 float depth=dot(q,light)+32.052;float mask=0.;
 for(int j=0;j<4;j++){vec2 tap=vec2(j%2,j/2)-.5;float z=dot(texture2D(shadowTile,uv+tap/vec2(textureSize(shadowTile,0))).rg,vec2(63.75,.24902344));mask+=smoothstep(.0,.092,z-depth);}
 occ*=1.-.208*mask*(1.-smoothstep(23.,32.,dist));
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
  { length: 13 },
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
 float fiber=surface.y;
 if(kind==-7.){
   float fibril=sin(atan(local.z,local.x)*43.+4.*sin(local.y*8.)+tex.r*6.);
   float stalk=step(0.,fiber)*(1.-step(1.1,fiber));
   N=normalize(N+(dust-vec3(.5))*.095+stalk*.09*fibril*vec3(n.z,.02,-n.x));
   rough=clamp(.31+.24*tex.r+.08*dust.r+stalk*(.1+.075*fibril),.28,.73);
 }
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
 wear=clamp(.25*scratch+smoothstep(.06,.29,roll)*smoothstep(.42,.76,tex.r),0.,1.);
 metal=mix(c.r>c.b*1.55?.035:(max(c.r,c.b)<.14?.74:.055),.95,wear);
 rough=clamp(.48+.21*(tex.r-.5)+.15*(scratches.a-.5)-.16*wear,.24,.68);
 }
 vec3 base=c.rgb*grain;
 if(alloy)base=mix(base,vec3(.32,.31,.29),wear*.32);
 if(organic)base*=.72+.46*tex.r;
 if(rock){
 vec3 basalt=mix(vec3(.024,.018,.03),min(c.rgb,vec3(.16)),.27);
 base=mix(basalt,vec3(.068,.048,.062),bed*.61);
 base=mix(base,vec3(.095,.085,.123),vein*.62);
 base=mix(base,vec3(.09,.021,.062),oxide*.55);
 base=mix(base,vec3(.33,.103,.018),smoothstep(.64,.88,fine)*oxide*.84);
 base*=cavity*(.5+.61*fine+.26*tex.r+.19*dust.r);
 #ifdef SCATTER
 base*=vec3(.73,.76,.87)*(.32+.68*smoothstep(-.018,.12,local.y));vein+=.14;
 #endif
 rough=mix(.89,.65,vein)*(.92+.13*fine);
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
 if(rock){
   // Damp high spots reflect the warm canopy. Pockets of iron fleck sit
   // along the edges of the old basalt layers, away from deep cavities.
   float fleck=smoothstep(.59,.78,.41*fine+.36*tex.r+.23*dust.r)*smoothstep(.42,.88,bed);
   float canopy=pow(max(0.,dot(R,normalize(vec3(-.56,.61,.5)))),9.);
   tone+=vec3(.32,.083,.019)*fleck*(.24+.76*occ);
   tone+=vec3(.22,.072,.038)*canopy*(.21+.79*vein)*(.22+.78*fine)*occ;
   float bedding=1.-smoothstep(.017,.08,abs(fract(length(coord)*24.+bed*1.7)-.5));
   float face=abs(dot(n,normalize(coord)));
   tone=(tone+lightPool*.016)*(.16+.84*cavity)*(.71+.18*face-.21*bedding*(1.-face));
   tone+=vec3(.25,.034,.06)*pow(1.-cavity,5.)*vein;
 }
 if(organic)tone+=vec3(.41,.032,.134)*pow(max(0.,dot(N,normalize(eye+vec3(-.48,.72,.13)))),28.)*.55;
 if(alloy)tone+=vec3(.22,.29,.46)*pow(max(0.,dot(N,normalize(eye+vec3(-.5,.66,-.29)))),35.)*.44;
 vec3 lit=c.rgb*(1.53+.19*beat)*(.71+tex.r*.51)+rim*.038;
 vec3 result=mix(tone*contact,lit,c.a);
 if(kind>=41.&&kind<=43.){
    float speck=smoothstep(.57,.87,dust.g);
    float glaze=pow(max(0.,dot(N,H)),22.);
    if(kind==41.){
      float frost=smoothstep(.24,.77,tex.b*.55+fine*.22+bed*.32);
      result=mix(result*vec3(.5,1.,1.6),vec3(.48,.76,.94)*(.35+.55*occ),.20*frost*cavity);
      result+=vec3(.28,.82,1.)*(vein*.061+glaze*.3+speck*.056);
    }else if(kind==42.){
      result=result*vec3(1.46,.95,.47)+vec3(.76,.29,.019)*cavity*(pow(vein,2.)*.51+glaze*.62+.085*bed);
    }else{
      result=result*vec3(.67,1.41,.75)+vec3(.28,.46,.09)*(vein*.15+speck*.06);
    }
 }
 // Keep emission and ore out of the stone adjustment. Preserve vein highlights.
 if(rock){
   float charcoal=kind==41.?.386:kind==42.?.68:.554;
   result*=mix(charcoal,1.,smoothstep(.17,.79,max(result.r,result.b))*.63);
   result*=mix(.44,1.12,smoothstep(.06,.96,cavity)*smoothstep(.21,.78,bed)*.66+.34*fine);
   float bedGlow=pow(max(0.,dot(N,normalize(eye+vec3(-.32,.63,-.74)))),26.);
   float cracks=pow(max(0.,1.-cavity),3.);
   result*=.59+.39*bed+.21*vein;
   result+=vec3(.086,.049,.087)*bedGlow*cavity+vec3(.19,.001,.029)*cracks*oxide;
   result+=vec3(.43,.082,.167)*bedGlow*vein*pow(tex.r,4.);
   // Thin mineral inclusions on the high points, lit by the neighbouring colony.
   float silica=smoothstep(.66,.86,dust.r+.17*tex.r)*smoothstep(.26,.8,vein+.44*fine);
   vec3 glint=mix(vec3(.81,.26,.09),vec3(.21,.57,1.2),bed);
   result+=glint*silica*silica*occ*(.11+.61*bedGlow+.39*rim);
   result+=vec3(.09,.018,.062)*pow(max(0.,dot(N,normalize(eye+vec3(.46,.64,-.352)))),14.)*cavity;
 
 
 }
 if(kind==44.){
    vec3 gleam=textureLod(reflections,R,1.6).rgb;
    float edge=pow(1.-abs(dot(N,eye)),5.);
    vec2 subface=vec2(dot(coord,vec3(1.,.61,.3)),dot(coord,vec3(-.3,.67,1.)));
    float cleave=(1.-texture2D(faults,subface*.18).b)*smoothstep(.4,.75,tex.r);
    result=result*.21+vec3(.001,.07,.23)*(.27+tex.r)+vec3(.005,.31,.55)*pow(max(0.,.5+.5*dot(n,normalize(vec3(.4,.6,.21)))),3.);
    vec3 penetration=coord*.56+refract(-eye,normalize(n),.71)*.94;
    vec2 internal=fract(vec2(dot(penetration,vec3(.35,.16,.91)),dot(penetration,vec3(-.54,.61,.57))));
    float foil=abs(internal.x-internal.y);
    float fractureLine=exp(-foil*49.);
    result*=vec3(.19,.61,1.32)*(.38+.78*internal.y+.39*internal.x);
    result+=vec3(.24,.87,1.)*(.94*edge+.74*gloss+.28*cleave+.41*fractureLine+.21*internal.x*internal.y)+gleam*.083;
 }
 if(kind==45.){
    // Layers of amber under the wax, with luminous thin rims.
    vec2 uv=vec2(local.x+.617*local.z+.38*local.y,local.y-.818*local.z);
    vec4 pores=texture2D(cuticle,uv*.243);
    vec4 resinLayer=texture2D(cuticle,uv*.44+pores.rg*.14-refract(-eye,N,.71).xy*.018);
    float wax=clamp(.55*pores.a+.6*resinLayer.a+.27*(1.-resinLayer.b),0.,1.);
    float gleam=pow(max(0.,dot(normalize(N+(pores.rgb-.5)*.15),H)),44.);
    float thin=smoothstep(.095,.71,c.a);
    float edgeWax=pow(clamp(1.-abs(dot(eye,normalize(n))),0.,1.),3.);
    result=mix(result*vec3(.52,.32,.17)*(.49+.73*wax),c.rgb*vec3(.491,.323,.196)*(.36+.87*wax),.44);
    result+=vec3(1.92,.43,.008)*(.037+wax*wax*.46+1.47*edgeWax)*(.21+1.23*thin);
    result+=vec3(1.9,1.04,.16)*(gleam+.18*thin+.38*pow(wax,6.));
 }
 if(kind==46.){
    vec2 marrow=vec2(local.y*.274+local.x*.106,local.z*.45+local.x*.47);
    vec4 pitting=texture2D(faults,marrow);
    float pit=smoothstep(.53,.83,pitting.a+.32*(tex.r-.5));
    result*=vec3(.79,.62,.49)*(.51+.62*pitting.b)*(.87-.7*pit);
    result+=vec3(.31,.55,.044)*(.34*rim+.079*dust.r)*pitting.b;
 }
 if(kind==-7.){
   float mottling=texture2D(cuticle,local.xz*.76+local.y*.17).a;
   float spores=smoothstep(.68,.89,tex.r+.11*dust.r);
   if(fiber>1.2){
     float thin=clamp(fiber-2.,0.,1.);
     float backLight=max(0.,-dot(N,light));
     float forwardScatter=pow(max(0.,dot(-eye,light)),6.);
     float veinAngle=atan(local.z,local.x)+.035*sin(21.*local.y+tex.r);
     float veinPhase=76.*veinAngle+2.3*mottling;
     float veins=mix(.2734,pow(.5+.5*sin(veinPhase),4.),1.-smoothstep(.6,3.,fwidth(veinPhase)));
     float passage=pow(thin,1.56+.61*(1.-backLight))*(.69+.43*mottling)*(1.-.38*veins);
     float solar=(.42+1.46*forwardScatter)*(.24+.76*backLight);
     vec3 filtered=vec3(1.55,.07+.36*thin*thin,.048+.051*thin);

     float pore=texture2D(cuticle,local.xz*4.2+local.y*.5).b;
     result=result*(.24+.48*mottling+.38*tex.r)*(.66+.34*pore)+vec3(.14,.003,.029)*spores;
     result+=vec3(.48,.18,.23)*smoothstep(.73,.91,dust.g)*pore*(.27+.73*backLight);
     result+=vec3(.24,.032,.084)*rim+vec3(.55,.17,.21)*gloss;
     // Warm gill light also leaks through the lip when the sun is behind the viewer.
     result*=vec3(.79,.221,.90)*(.24+.79*mottling);
     float wetness=smoothstep(.86,.998,pore*tex.r+.13*dust.r);
     result+=vec3(1.35,.13,.27)*wetness*(.16+.72*rim);
     result+=filtered*passage*(.138+1.08*solar)+vec3(.57,.028,.095)*thin*rim;
   }else if(fiber<0.){
     float a=atan(local.z,local.x);
     float ridge=88.*a+length(local.xz)*7.;
     float striation=mix(.25,pow(max(0.,cos(ridge)),2.),1.-smoothstep(.7,3.,fwidth(ridge)));
     result=vec3(.12,.008,.012)*(.46+.59*tex.r)+vec3(1.3,.31,.012)*striation*smoothstep(1.,2.,-fiber);
   }else{
     float thread=pow(max(fiber,0.),3.)*smoothstep(.31,.69,tex.r);
     result=result*(.68+.63*tex.r)+vec3(.235,.024,.062)*rim;
     result+=vec3(.51,.034,.008)*thread*(.5+.5*sin(local.y*10.+local.z*4.));
   }
 }
 if(kind==-8.){
   float bead=smoothstep(.26,.44,c.g);
   float sparkle=pow(max(0.,dot(N,normalize(eye+light))),12.);
   result=c.rgb*(.49+.58*fiber+bead*.84)+vec3(.48,.086,.15)*rim;
   result+=vec3(1.,.78,.52)*(sparkle+bead*.36*rim);
 }
 if(kind==-6.){
   float back=.5-.5*dot(N,light);
   float edge=pow(clamp(fiber,0.,1.),2.);
   float thinTip=edge*edge*edge*edge;
   vec3 amber=c.rgb*vec3(1.58,.76,.5)*(.66+.58*tex.r);
   // A translucent crest catches the light. The thick root stays in shadow.
   result=amber*(.023+edge*(1.81+.71*back+.08*beat))+vec3(.22,.037,.003)*edge*rim+vec3(.38,.26,.053)*smoothstep(.78,.99,edge)*pow(c.g,2.);
   result+=vec3(1.34,.58,.12)*thinTip*(.38+.78*back)*(.4+.6*tex.r);
 }
 if(kind==9.){
  float folds=smoothstep(.29,.81,tex.r+.07*tex.g);
  float skin=texture2D(cuticle,local.xz*.83+local.y*.29).a;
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
 if(kind==-11.||kind==-12.){
   float branch=surface.y;
   float facing=clamp(dot(n,normalize(coord)),0.,1.);
   float pulse=pow(.5+.5*sin(3.4*branch-crawl*.23),9.);
   // Longitudinal striations, dark pits, thin luminous marrow.
   vec2 tissueUV=vec2(branch*.45,c.a*.17+.021*sin(4.3*branch));
   vec3 skin=texture2D(cuticle,tissueUV).rgb;
   float fibre=sin(c.a*43.+branch*2.6+skin.r*1.8+tex.g*2.);
   float grain=kind==-12.?(.43+.7*tex.r):(.32+.46*skin.b+.29*tex.g+.16*fibre);
   vec3 fleshy=normalize(N+.16*(skin-.5)+.1*(dust-.5));
   float wet=pow(max(0.,dot(fleshy,normalize(eye+light))),42.);
   float shine=pow(max(0.,dot(fleshy,normalize(eye+vec3(-.48,.72,.13)))),32.);
   float width=clamp(surface.x-kind,.003,.44);
   float scatterDepth=width*(.5+.54*skin.b);
   float path=scatterDepth*7.5;
   // Light travels farther through the red tissue. At grazing angles the
   // optical path grows, while the thin rim still catches the backlight.
   float through=max(0.,dot(-fleshy,light));
   float phaseLobe=pow(max(0.,dot(light,-eye)),5.);
   vec3 diffusion=exp(-vec3(7.,23.,15.)*scatterDepth/(.48+.52*abs(dot(eye,fleshy))));
   vec3 scatterLight=diffusion*vec3(1.,.265,.178)*(.12+.81*through+.49*phaseLobe)*occ;
   float living=kind==-12.?smoothstep(.09,.25,c.g):1.-smoothstep(.014,.067,width);
   float sap=.74+.26*sin(branch*3.25-crawl*.14+skin.r);
   vec3 radiance=mix(vec3(1.,.022,.185),vec3(1.,.27,.071),smoothstep(.13,.45,c.g));
   result=c.rgb*grain*(.31+vec3(1.12,.62,.51)*d*occ+.56*lightPool)*(.47+.53*facing);
   result+=tissue(fleshy,eye,path,occ)*(.12+.25*facing)*(.33+c.r)*grain;
   result+=scatterLight*(.24+.54*c.r)*(.35+.65*facing);
   result+=radiance*(.024+1.28*living*living)*(.54+.46*facing)*sap*(.45+.55*c.r);
   result+=vec3(.18,.008,.05)*exp(-width*16.)*pulse;
   result+=vec3(.92,.019,.26)*c.r*(.054+pulse*.37)*(.24+.76*facing)*grain;
   result*=vec3(.72,.245,.555)*(.28+.79*grain);result+=vec3(.95,.46,.36)*wet*occ+vec3(.26,.124,.17)*shine*grain+rim*vec3(.064,.016,.03);
 }
 if(kind==17.)result+=vec3(.018,.08,.34)*(.82+.18*sin(crawl*.42)+rim);
 if(kind==-9.||kind==-2.||kind==7.||(kind==0.&&surface.y>1.)){
   float path=.17+.56*(1.-c.a)+.21*tex.r;
   result+=tissue(N,eye,path,occ)*(.38+.31*rim);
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
 float seam=.14+.55*damageGrain.r+.16*damageDust.r+.06*sin(local.y*9.+local.x*4.)-rupture;
 if(seam<0.) discard;
 result+=vec3(1.,.14,.025)*(1.-smoothstep(.0,.095,seam));
 }
 #endif
 #endif
 #ifdef WING
 // The deformation is evaluated from the undeformed wing at the vertex.
 vec2 uvWing=vec2(abs(wingBase.x)+wingBase.z*.18,wingBase.y);
 vec2 warp=sin(uvWing.yx*vec2(8.,6.3)+uvWing*1.74)*vec2(.153,.22);
 vec2 tile=uvWing*vec2(4.75,8.86)+warp+vec2(.037*sin(uvWing.x*16.),.081*cos(uvWing.y*12.));
 vec2 grid=vec2(1.,1.732);
 vec2 aa=mod(tile,grid)-.5*grid,bb=mod(tile+.5*grid,grid)-.5*grid;
 vec2 nearCell=abs(dot(aa,aa)<dot(bb,bb)?aa:bb);
 float side=max(nearCell.x,dot(nearCell,vec2(.5,.866)));
 float wall=abs(side-.5);
 float aaWidth=max(.007,fwidth(side)*.79);
 float band=(1.-smoothstep(.0,.018+aaWidth,wall))*min(1.,.038/aaWidth);
 float resin=kind>72.5?1.:band*(1.-smoothstep(7.,19.,dist));
 // Distinct optical paths for the clear window, rim and raised resin.
 vec3 filmN=normalize(n);
 if(dot(filmN,eye)<0.)filmN=-filmN;
 float tiltFilm=1.-clamp(dot(filmN,eye),0.,1.);
 vec4 optic=texture2D(cuticle,uvWing*.81);
 float blush=smoothstep(.31,1.62,uvWing.x);
 float bend=.5+.5*cos(uvWing.x*6.8-uvWing.y*11.+optic.g+.54*optic.r);
 float glow=exp(-wall*23.)*(1.-smoothstep(8.,21.,dist));
 float lilac=blush*(.29+.56*bend)+.12*tiltFilm;
 vec3 film=mix(vec3(1.,.24,.003),vec3(.72,.074,.34),lilac);
 float amberRoot=1.-smoothstep(.18,.98,uvWing.x);
 float gleam=pow(max(0.,dot(filmN,normalize(eye+light))),26.);
 vec3 pigment=film*(.43+.39*optic.a+.67*amberRoot)+vec3(1.,.429,.009)*glow*.63;
 pigment+=vec3(1.46,.84,.39)*(gleam*.39+.61*resin);
 pigment+=vec3(.63,.16,.84)*tiltFilm*blush*bend;
 float coverage=.138+.139*optic.a+.158*amberRoot+.09*tiltFilm+.088*glow+.47*resin;
 if(kind>72.5){
   pigment=mix(vec3(.64,.009,.089),vec3(2.46,.93,.381),.096+.46*tiltFilm+.31*gleam+.78*c.a*c.a);
   coverage=.94;
 }
 if(kind==88.){
   float blink=.5+.5*sin(surface.y*28.+crawl*.714);
   pigment=vec3(2.9,1.36,.19);
   coverage=blink*blink*.78*(1.-smoothstep(5.,9.,dist));
 }
 if(debugSurface==0.){gl_FragColor=vec4(pigment,min(.985,coverage));return;}
 #endif
 #ifdef CREATURE
 if(kind!=17.&&kind!=53.&&kind>=0.){
   vec2 uv=vec2(local.x+.46*local.z,local.y+.57*local.z);
   vec4 shellMap=texture2D(cuticle,uv*.72);
   vec3 bump=normalize(n+vec3(shellMap.rg-.5,tex.r-.5)*.29);
   float edge=pow(max(0.,1.-abs(dot(eye,bump))),2.);
   float crown=pow(max(0.,dot(bump,normalize(eye+vec3(.22,.68,-.72)))),24.);
   float polish=pow(max(0.,dot(bump,normalize(eye+vec3(-.68,.73,-.11)))),47.);
   float fleck=smoothstep(.52,.79,dust.r)*smoothstep(.45,.8,shellMap.a);
   float visibility=clamp(openness,0.,1.);
   vec2 growth=uv*1.72+vec2(tex.r,tex.g)*.028;
   vec4 facets=texture2D(cuticle,growth);
   float cracked=.53*(1.-facets.b)+.47*(1.-shellMap.b);
   float polishMask=smoothstep(.6,.85,facets.a+.117*tex.r);
   vec3 fractureN=normalize(bump+.37*vec3(facets.rg-.5,(dust.r-.5)*.37));
   float edgeGlow=pow(max(0.,dot(fractureN,normalize(eye+vec3(.88,.74,-.6)))),32.);
   float cavityGlow=smoothstep(.52,.91,cracked)*polishMask;
   float socket=.09+.91*pow(visibility,1.65);
   vec4 grainMap=texture2D(cuticle,uv*vec2(2.27,1.76)+shellMap.rg*.023);
   float variation=.674+.141*shellMap.b+.24*grainMap.a+.083*tex.r;
   float bevel=pow(max(0.,1.-abs(dot(eye,normalize(n)))),3.);
   float tilt=clamp(dot(bump,normalize(vec3(.61,.66,-.38)))*.5+.5,0.,1.);
   vec3 kicker=mix(vec3(.18,.42,.95),vec3(1.9,.53,.21),tilt);
   float grazing=pow(.5+.5*dot(normalize(n),normalize(solarDir-eye*.48)),4.);
   float enamel=pow(max(0.,dot(bump,normalize(eye+normalize(vec3(-.48,.64,.32))))),76.);
   float lum=smoothstep(.15,.87,c.a);
   result*=mix(variation*socket,1.,lum);
   result+=vec3(.93,.38,.129)*(crown*.63+fleck*.061)*socket+vec3(.42,.57,1.)*polish*.61*socket;
   result+=kicker*(.53*bevel+.086*edge+.41*grazing+enamel*.33)*visibility;
   result+=c.rgb*(.32*edge+.48*crown)*visibility;
   float hard=smoothstep(.02,.16,c.b+c.r+c.g);
   float surfaceLight=(.51+.49*visibility)*hard;
   result*=mix(1.,.68+.48*facets.a+.32*tex.r-.28*cracked,hard);
   result+=surfaceLight*(vec3(.83,.33,.079)*cavityGlow*.49+vec3(.79,.47,.63)*edgeGlow*(.21+.86*polishMask));
   if(kind==9.){
     if(c.a<.4){
        float deposit=smoothstep(.36,.77,shellMap.a+.16*tex.r);
        result=result*vec3(.053,.31,.88)*(.25+.65*deposit)+vec3(.01,.27,.72)*pow(deposit,4.)*polishMask+vec3(.02,.29,.67)*rim;
     }else result=result*vec3(1.81,.52,.088)+vec3(.85,.117,.003)*bevel;
   }
   // Pigment is continuous across each shield. Smooth the material
   // transitions too, otherwise the red channel cuts bands through gradients.
   if(kind==2.){
     float pollen=smoothstep(.8,.94,c.r)*smoothstep(.085,.17,c.g)*(1.-smoothstep(.018,.042,c.b))*smoothstep(.75,.85,c.a);
     result+=vec3(2.1,.71,.06)*c.a*pollen;
     float warm=smoothstep(.048,.112,c.g)*smoothstep(.32,.5,c.r);
     result+=vec3(.86,.24,.004)*min(c.a,1.)*(.28+1.39*cavityGlow+.68*facets.a)*warm;
     float berry=smoothstep(.07,.19,c.r)*(1.-smoothstep(.016,.073,c.g))*smoothstep(.006,.033,c.b);
     result*=mix(vec3(1.),vec3(1.28,.56,.91),berry);
     result+=vec3(.921,.083,.274)*openness*(.25*shellMap.a+.92*bevel)*c.r*berry;
   }
   if(kind==82.){
      float lace=pow(1.-shellMap.b,2.);
      if(c.g>c.b){
        result=result*vec3(.57,1.38,.69)+vec3(.092,.284,.031)*lace*facets.a+vec3(.11,.18,.008)*bevel;
      }
      else result+=vec3(.67,.001,.093)*(.27+lace)*smoothstep(.011,.15,c.a);
   }
   if(kind==83.)result+=vec3(.64,.13,.036)*edge*(.18+.82*facets.a);
   if(kind==80.||kind==81.){
      float rings=sin(uv.y*63.+tex.r*7.+4.*shellMap.r);
      float boneAO=pow(.28+.72*openness,1.31);
      result*=vec3(.95,.83,.62)*(.42+.48*shellMap.b+.16*rings+.24*grainMap.a)*(.56+.74*boneAO);
      result+=vec3(.53,.26,.012)*bevel*boneAO*.26;
      result+=vec3(.93,.71,.48)*(.18*bevel+.16*enamel)*visibility;
   }
 }
 #endif
 if(kind==53.){
   float lens=max(0.,dot(normalize(n),eye));
   float gleam=pow(max(0.,dot(n,normalize(eye+vec3(-.42,.86,.31)))),88.);
   float iris=.5+.5*sin(atan(n.y,n.x)*53.+tex.r*6.);
   float ring=pow(max(0.,1.-abs(lens-.75)*9.),2.);
   float facet=.76+.24*iris+.38*ring;
   result=c.rgb*(.074+2.14*pow(lens,4.)+.19*tex.r)*facet+vec3(.11,.27,.34)*rim+vec3(2.8,2.47,2.16)*gleam;
   if(c.g>c.r&&c.g>c.b)result+=vec3(.31,.42,.22)*pow(lens,11.);
   if(c.r>c.b)result+=vec3(.24,.092,.012)*pow(lens,7.);
 }
 if(kind==53.&&c.r>c.b){
  vec2 q=vec2(abs(wingBase.x)+wingBase.z*.69,wingBase.y)*62.;
  vec2 grid=vec2(1.,1.732);
  vec2 a=mod(q,grid)-.5*grid,b=mod(q+.5*grid,grid)-.5*grid;
  vec2 cell=abs(dot(a,a)<dot(b,b)?a:b);
  float wall=max(cell.x,dot(cell,vec2(.5,.866)));
  float facet=1.-smoothstep(.33,.51,wall);
  float front=clamp(dot(eye,normalize(n)),0.,1.);
  result*=vec3(1.,.66,.37)*(.42+.54*facet+.26*tex.r);
  result+=vec3(.67,.311,.017)*pow(front,8.)*facet;
  result+=vec3(2.66,1.92,.98)*pow(max(0.,dot(eye,normalize(n+vec3(.27,-.23,0.)))),86.);
 
 }
 if(kind==54.||kind==55.){
  vec3 caustic=kind==54.?vec3(.004,.53,1.07):vec3(.329,.001,.993);
  vec3 mirrored=textureLod(reflections,reflect(-eye,n),1.).rgb;
  vec3 s=local+refract(-eye,n,.65)*.19;
  vec2 planes=fract(vec2(s.x*3.+s.z*1.5+s.y*.68,s.y*1.3-s.x*1.85+s.z*3.21));
  float split=abs(planes.x-planes.y);
  float seam=exp(-split*53.);
  float shard=pow(max(0.,dot(normalize(n),normalize(vec3(-.53,.72,.31)))),5.);
  float b=kind==55.?.98:1.57;
  result=(result*.17+caustic*(.044+1.57*rim+.86*gloss+.23*tex.r+.34*planes.y*planes.x+shard+.35*seam)*b+mirrored*.55+vec3(.54,.69,.71)*rim)*(.49+.83*openness);
  result+=vec3(.57,.9,1.)*(.39*seam+.54*shard)*openness;
  if(kind==55.){
    float cut=smoothstep(.16,.94,fract(planes.y*1.73+.18*tex.r));
    result*=vec3(.78,.49,1.06)*(.47+.73*openness);
    result+=vec3(.319,.019,.76)*cut*cut*openness+vec3(1.7,.54,.98)*pow(rim,3.)*seam;
  }
 }
 if(kind==87.){
    float depth=smoothstep(.076,.65,c.a);
    vec3 viewN=normalize(n);
    float edge=pow(1.-abs(dot(viewN,eye)),2.);
    vec2 uvHoney=local.xy*1.5+local.z*.18;
    vec4 mapHoney=texture2D(cuticle,uvHoney);
    float combGleam=pow(max(0.,dot(viewN,normalize(eye+vec3(.53,.56,.16)))),66.);
    vec3 sap=mix(vec3(.38,.035,.001),vec3(1.82,.411,.003),depth);
    float aperture=.18+.82*openness;
    result=aperture*(sap*(.12+mapHoney.a+.44*tex.r)+vec3(1.67,.35,.008)*(edge+.64*pow(1.-mapHoney.b,2.)));
    result+=vec3(2.72,1.58,.56)*(combGleam+.59*edge*depth);
    result+=vec3(1.23,.445,.027)*smoothstep(.191,.269,c.a)*(1.-smoothstep(.286,.422,c.a));
    result*=.61+.69*pow(max(0.,dot(viewN,eye)),2.);
    if(local.y>2.6&&c.a<.262)result*=.31;
 
 }
 if(kind==84.){
  float gold=pow(.5+.5*sin(local.y*44.+24.*tex.r+local.z*6.),6.);
  result+=vec3(.219,.238,.012)*(gold*.82*tex.r+.77*rim);
 }
 if(alloy&&kind==3.){
   vec2 uv=local.xy*.83+local.z*vec2(.73,.28);
   vec3 etch=texture2D(faults,uv*vec2(1.3,3.5)).rgb;
   float grime=(1.-etch.b)*(.24+.55*tex.r);
   float freckle=pow(smoothstep(.55,.86,dust.r),2.);
   float varnish=pow(max(0.,dot(N,normalize(eye+vec3(-.32,.73,.55)))),47.);
   float ao=.16+.84*openness;
   result*=mix((.86-.23*grime-.32*freckle)*ao*ao,1.,smoothstep(.22,.77,c.a));
   result+=vec3(1.,.71,.51)*(.43*varnish+.265*rim+.046*freckle)*ao;
 }
 if(kind==50.){
  float f=fract(atan(local.z,local.x)*2.865+local.y*.32);
  float filament=smoothstep(.89,.98,f);
  vec2 arc=vec2(atan(local.z,local.x)*2.23,local.y*1.81);
  vec4 inner=texture2D(faults,arc+.085*tex.r);
  float spark=pow(1.-inner.b,3.);
  vec2 mesh=abs(fract(vec2(arc.x*1.12+arc.y*1.86,arc.x*1.12-arc.y*1.86))-.5);
  float weave=exp(-min(mesh.x,mesh.y)*35.);
  float pool=exp(-4.7*abs(local.y-.69));
  result=c.rgb*(.065+inner.a*.21+tex.r*.19+filament*.51+signal*.416+1.44*pool+spark*.62)+rim*.15;
  result+=vec3(1.,.39,.045)*pow(max(0.,.5+.5*sin(arc.x*16.+tex.r*3.)),13.)*(pool+.13);
  if(c.r>c.b){
     result*=vec3(1.18,.42,.16)*(.47+.7*inner.a);
     result+=vec3(3.1,1.68,.416)*(weave*.71+spark*.33+smoothstep(.73,.91,dust.r)*inner.a);
  }
 }
 if(kind==86.){
   vec3 hairN=normalize(n);
   float scatter=pow(1.-abs(dot(eye,hairN)),2.);
   float loft=clamp(.5+.5*dot(hairN,normalize(vec3(-.25,.91,.36))),0.,1.);
   float sunward=clamp((local.y-.737)*1.86,0.,1.);
   float fiberLight=(.36+.53*openness)*(.38+.62*loft+.42*sunward);
   result=c.rgb*vec3(1.78,1.196,1.03)*fiberLight;
   result+=vec3(1.4,.321,.123)*(.052+.526*scatter)*(.32+.68*openness)*(.21+.97*sunward);
   result+=vec3(.29,.23,.39)*pow(loft,6.)*openness*sunward;
 }
 if(kind==76.){
    float hot=smoothstep(.21,.45,c.a);
    vec2 q=vec2(abs(local.x)+local.z*.63,local.y)*21.;
    vec2 grid=vec2(1.,1.732);
    vec2 a=mod(q,grid)-.5*grid,b=mod(q+.5*grid,grid)-.5*grid;
    vec2 cell=abs(dot(a,a)<dot(b,b)?a:b);
    float wall=max(cell.x,dot(cell,vec2(.5,.866)));
    float facet=smoothstep(.379,.498,wall);
    float edge=pow(clamp(1.-abs(dot(n,eye)),0.,1.),2.);
    vec3 core=vec3(1.48,.355,.002)*(.296+.51*tex.r+.62*facet+.725*edge);
    result=mix(result*vec3(.54,.16,.125)+vec3(.16,.041,.013)*edge,core,hot);
    result+=vec3(1.56,.54,.024)*hot*(1.-smoothstep(.09,.31,local.y));
 }
 if(kind==78.)result*=vec3(.64,.24,.18);
 if(kind==77.){
    float dew=pow(max(0.,dot(normalize(n),normalize(eye+vec3(-.27,.47,.32)))),78.);
    result=result*vec3(.86,.61,.27)+vec3(1.31,.526,.013)*rim+vec3(3.,2.38,1.63)*dew;
 }
 if(kind==85.){
   float gleam=pow(max(0.,dot(N,normalize(eye+vec3(-.27,.65,.27)))),46.);
   float internal=pow(max(0.,dot(normalize(n),eye)),3.);
   float rind=texture2D(cuticle,local.xy*1.76+local.z*.551).b;
   result=mix(vec3(.46,.027,.009),vec3(1.88,.83,.027),internal)*(.91+tex.r*.31);
   result+=vec3(1.83,.36,.011)*(1.-rind)*.39+vec3(2.17,1.,.46)*gleam+vec3(.41,.031,.004)*rim;
 }
 if(kind==56.){
    float seed=pow(.5+.5*sin(atan(local.x,local.z)*7.+2.*local.y),4.);
    result*=vec3(.75,.56,.69)*(.27+.89*tex.r);
    result+=vec3(1.47,.126,.038)*(seed*.21+rim)*(.23+.75*openness);
 }
 if(kind==51.)result=c.rgb*(.91+2.*signal)+vec3(2.9,1.76,.67)*smoothstep(.71,.998,abs(dot(eye,n)));
 #ifdef EXHAUST
 float jet=smoothstep(-2.26,.17,local.y);
 float core=pow(clamp(abs(dot(eye,n)),0.,1.),4.);
 core*=.38+.94*tex.r+.16*sin(local.y*41.-crawl*4.);
 gl_FragColor=vec4(vec3(.04,1.,.86)*jet*core*(1.63+3.6*jet)*(.92+.08*sin(crawl*2.1+local.y*13.+local.x)),0.);
 return;
 #endif
 // Backlight is driven by the sun in world space. Grazing rays run
 // through the cuticle and thin mineral edges, die off in covered creases.
 if(tierDetail>1.5&&dist<38.){
    vec3 surf=normalize(n);
    vec3 dv=normalize(vec3(.29,.91,-.06)-eye*.57);
    float fres=pow(max(0.,1.-abs(dot(surf,eye))),2.71);
    vec3 sunRim=normalize(light-.23*eye);
    float top=pow(max(0.,dot(surf,dv)),3.);
    float hot=pow(max(0.,dot(surf,sunRim)),2.26);
    float glossEdge=pow(max(0.,dot(surf,normalize(vec3(-.58,.31,.21)-eye*.23))),6.);
    float rimScatter=.17+.83*clamp(dot(-eye,light),0.,1.);
    vec3 edgeFlux=vec3(2.52,1.05,.33)*hot*rimScatter+vec3(.87,.31,.64)*top+vec3(.29,.53,.95)*glossEdge;
    float pass=1.-smoothstep(19.,38.,dist);
    float scale=kind==44.||kind==54.||kind==55.||kind==4.?1.6:kind==45.?1.48:kind==-7.?.76:kind==3.?.26:kind==-11.?.26:rock?.023:.12;
    #ifdef CREATURE
    scale=kind==86.?.24:.66;
    #endif
    float detail=.55+.7*tex.r+.32*dust.g;
    result+=scale*pass*openness*detail*edgeFlux*(.019+1.187*fres);
    if(kind==54.||kind==55.||kind==44.){
       vec2 uv=vec2(dot(local,vec3(1.,-.418,.63)),dot(local,vec3(.51,.91,-.51)));
       vec4 fractureMap=texture2D(faults,uv*vec2(.44,.71)+vec2(tex.r*.083));
       float crack=(1.-fractureMap.b)*(.082+.62*tex.r*tex.r);
       float facetLight=smoothstep(.35,.81,fractureMap.a);
       vec3 glint=kind==45.?vec3(1.75,.676,.166):kind==55.?vec3(.73,.39,1.13):vec3(.26,.95,1.46);
       result*=.59+.61*facetLight+.17*tex.r;
       result+=glint*pass*(.39*crack+.13*facetLight+.29*fres);
    }
    #ifdef CREATURE
    if(kind!=17.&&kind!=53.&&kind!=86.){
      vec2 plateUV=vec2(dot(local,vec3(.8,.2,-.49)),dot(local,vec3(.37,1.,.45)));
      vec4 scaleMap=texture2D(cuticle,plateUV*vec2(3.7,1.85)+tex.r*.062);
      float fleck=pow(smoothstep(.63,.94,dust.r+.06*tex.r),4.);
      float pit=smoothstep(.62,.89,scaleMap.a)*(1.-scaleMap.b);
      vec3 microN=normalize(surf+.42*vec3(scaleMap.rg-.5,dust.r-.5));
      float wet=pow(max(0.,dot(microN,normalize(eye+normalize(vec3(-.43,.79,-.36))))),31.);
      result*=.908+.19*tex.r+.19*(scaleMap.a-.5)-pit*.25;
      result+=openness*(vec3(.91,.55,.36)*fleck*(.026+.25*hot)+vec3(.91,.57,.69)*wet*.146);
    }
    #endif
 }
 if(debugSurface>0.){
    if(debugSurface>2.5){gl_FragColor=vec4(vec3(.0001),1.);return;}
    if(debugSurface>1.5) result=vec3(.16)*(.32+d);
    else result=c.rgb*(.26+vec3(1.3,.82,.65)*d);
    gl_FragColor=vec4(result,1./(1.+dist*.15));return;
 }
 // Keep half-float highlights finite before spatial filtering.
 if(any(isnan(result)))result=c.rgb*.34;
 result=clamp(result,0.,32.);
 if(dist>7.){
  float sunward=max(.0,dot(-eye,light));sunward*=sunward;sunward*=sunward;sunward*=sunward;
  float mist=(dist-7.)/(dist+28.);
  vec3 haze=vec3(.024,.01,.054)+vec3(.15,.046,.007)*sunward;
  result=mix(result,haze,.29*mist);
  result+=vec3(.11,.014,.069)*rim*mist*.39;
 }
 // Broad green bounce and a tighter reflection on edges facing the planet.
 float fill=max(0.,dot(N,giantDir)*.72+.28);
 result+=giantTint*(.002+.026*fill*fill+.045*rim*fill)*(.49+.51*c.rgb);
 #ifdef CRYSTAL
 float facets=texture2D(faults,local.xy*.52+local.z*.36).b;
 result=result*vec3(.69,.87,1.04)+vec3(.008,.16,.23)*(1.-facets)*smoothstep(.31,.68,tex.r);
 float fissure=pow(max(0.,1.-facets),2.);
 vec3 facetN=normalize(n);
 float prismLight=pow(max(0.,dot(facetN,normalize(eye+vec3(-.65,.51,.12)))),16.);
 result+=vec3(.36,.72,1.)*(prismLight+.071*pow(tex.r,3.));
 result=result*vec3(.42,1.16,1.22)*(.48+.756*tex.r)+vec3(.24,.78,.98)*(.27*fissure+.32*rim); result+=vec3(.001,.26,.37)*facets*facets*rim+textureLod(reflections,reflect(-eye,n),0.).rgb*.035+giantTint*.075*pow(max(0.,dot(reflect(-eye,n),giantDir)),9.);
 gl_FragColor=vec4(result,1./(1.+dist*.15));
 #else
 // Compress reflected light and purple haze on backlit silhouettes.
 // Keep close equipment, terrain and emissive gameplay cues readable.
 #ifndef CREATURE
 if(kind==1.&&dist<55.){
   float alignment=dot(-eye,solarDir);
   float eclipse=smoothstep(.981,.995,alignment)*smoothstep(5.,14.,dist);
   result=mix(result,vec3(.0018,.0012,.0027)+min(result,vec3(1.))*.003,eclipse*(1.-smoothstep(29.,55.,dist)));
 }
 #endif
 #ifdef EQUIPMENT
 // Fixed-lens pass draws after world tonemapping. Preserve the same display transfer.
 vec3 suitRGB=clamp((result*(2.51*result+.03))/(result*(2.43*result+.59)+.14),0.,1.);
 gl_FragColor=vec4(mix(12.92*suitRGB,1.055*pow(suitRGB,vec3(1./2.4))-.055,step(.0031308,suitRGB)),1.);
 #else
 gl_FragColor=vec4(result,1./(1.+dist*.15));
 #endif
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
    minFilter:pc.FILTER_LINEAR_MIPMAP_LINEAR, anisotropy:4,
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
  // Draw after the scene grab, preserving the distance channel for Optics.
  crystal.blendState=new pc.BlendState(true)
  crystal.depthWrite=true
  distant=new pc.ShaderMaterial(mat.shaderDesc!);distant.setDefine("DISTANT",true)
  gear=new pc.ShaderMaterial(mat.shaderDesc!);gear.setDefine("EQUIPMENT",true)
  const cuticle=cuticleMap(a.graphicsDevice)
  const faults=strataMap(a.graphicsDevice),probe=skyProbe(a.graphicsDevice)
  crossing=new pc.ShaderMaterial(mat.shaderDesc!);crossing.setDefine("CROSSING",true)
  scatter=new pc.ShaderMaterial({...mat.shaderDesc!,attributes:{...mat.shaderDesc!.attributes,colA:pc.SEMANTIC_ATTR11,colB:pc.SEMANTIC_ATTR12,colC:pc.SEMANTIC_ATTR14,colD:pc.SEMANTIC_ATTR15}})
  scatter.setDefine("SCATTER",true)
  plume=new pc.ShaderMaterial(mat.shaderDesc!);plume.setDefine("EXHAUST",true)
  plume.blendType=pc.BLEND_ADDITIVE;plume.depthWrite=false
  membrane=new pc.ShaderMaterial(mat.shaderDesc!);membrane.setDefine("CREATURE",true)
  membrane.setDefine("WING",true)
  membrane.blendType=pc.BLEND_NORMAL;membrane.depthWrite=false
  // Preserve reciprocal distance in the alpha channel for post processing.
  membrane.alphaWrite=false
  shared=[membrane,plume,crossing,scatter,gear,creature,mat,crystal,distant]
  a.once("destroy",()=>{cuticle.destroy();probe.destroy();texture.destroy();faults.destroy();for(const m of shared)m.destroy()})
  for (const mat of shared) {
    mat.setParameter("solarDir", [
      sunDirection.x,
      sunDirection.y,
      sunDirection.z,
    ]);
    mat.setParameter("feet[0]",new Float32Array(8));mat.setParameter("unfurl",0);mat.setParameter("thrust",1);mat.setParameter("signal",0);mat.setParameter("debugSurface", 0);
    mat.setParameter("vulnerable", 0);
    mat.setParameter("rupture", 0);
    mat.setParameter("plateWear", [0, 0]);
    mat.setParameter("mineralWear[0]",new Float32Array(12));
    mat.setParameter("pose", [0, 0, 0, 0]);
    mat.setParameter("gait", [0, 0, 0, 0]);
    mat.setParameter("grit", texture);mat.setParameter("reflections",probe)
    mat.setParameter("cuticle",cuticle);mat.setParameter("faults",faults);mat.setParameter("lodFade",0)
    mat.setParameter("shadowTile",texture);mat.setParameter("bakedCenter",[0,0,0,0]);
    mat.setParameter("contacts", texture);
    mat.cull = pc.CULLFACE_BACK;
    mat.setParameter("beat", 0);
    mat.update();
  }
}
// Bake static contact footprints once per belt, separate from moving point lights.
export function reviewSurface(mode:number){for(const m of shared)m.setParameter("debugSurface",mode)}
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
const lamps = new Float32Array(52),
  glows = new Float32Array(39);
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
  points.slice(0, 13).forEach(({ p, r, c }, i) => {
    lamps.set([p.x, p.y, p.z, r], i * 4);
    glows.set(c, i * 3);
  });
  for (const mat of shared) {
    mat.setParameter(
      "lightCount",
      Math.min(points.length, [7, 10, 13, 13][quality]),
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
  coarse=false;
  chunks = new Map<number, Shape>();
  constructor(
    private origin?: Vec,
    private cell = 8,
  ) {}
  readonly indices: number[] = [];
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
    if(this.coarse)sides=Math.max(3,Math.ceil(sides*.55))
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
  boulder(o: Vec, r: number, height: number, col: number, seed: number, shale=false) {
    let rings: Vec[][] = [];
    const cnt = shale?12:7;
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
        if(k!==3) continue
        const peak=add(o,up,height)
        if(!shale){this.tri(d,e,peak,up,col,0,1,undefined,true);continue}
        // Cut stepped concentric flakes into the crown of each large slab.
        const point=(i:number,t:number,step:number)=>{
          const p=v().lerp(rings[3][i],peak,t)
          p.y+=height*(step+.068*Math.sin(i*2.7+t*5+seed)+.055*Math.cos(seed+i*5.3))
          return p
        }
        let prev=d,next=e
        for(const [t,h] of [[.13,.082],[.45,.092],[.49,.205],[.79,.147]]){
          const u=point(j,t,h),w=point(q,t,h)
          this.tri(prev,next,u,up,col,0,.87+h,undefined,true)
          this.tri(u,w,next,up,col,0,.92+h,undefined,true)
          prev=u;next=w
        }
        this.tri(prev,next,add(peak,up,height*.17),up,col,0,1,undefined,true)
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
      this.c.push(red, green, blue, 255 * Math.min(1,light));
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
const nonOccluding = new Set(["exhaust","wing",
  "distant",
  "shot",
  "ring",
  "orb",
  "flake",
  "loot",
  "heal",
  "gun", "odd", "part",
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
        type==="wing"?membrane:type==="exhaust"?plume:type === "gun"?gear:type === "enemy"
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
export function fruitMaterial(){return scatter}
// Small integrated parts on springcaps and living actors use the same profile
// as the free-standing colonies. Preserve existing gameplay cue colours.
const attached=new Map<number,ReturnType<typeof fruitGeometry>>()
export function mushroom(g:Shape,o:Vec,u:Vec,h:number,col:number,actor=false){
 const remote=!actor&&h>1,form=actor?2:remote?Math.floor(h*13)%5:0
 const key=form*2+Number(remote)
 if(!attached.has(key))attached.set(key,fruitGeometry(form,remote?3:1))
 const mesh=attached.get(key)!,rot=rotation(u)
 const pos:Vec[]=[],norm:Vec[]=[]
 for(let j=0;j<mesh.p.length;j+=3){
   const read=(a:number[])=>rot.transformVector(v(a[j],a[j+1],a[j+2]))
   pos.push(add(o,read(mesh.p),h));norm.push(read(mesh.n))
 }
 const previous=g.kind
 for(let j=0;j<mesh.index.length;j+=3){
   const a=mesh.index[j],b=mesh.index[j+1],d=mesh.index[j+2]
   if(mesh.uv[a*2]===-8)continue
   const blade=mesh.uv[a*2]===-6,cap=mesh.uv[a*2+1]>1
   g.kind=cap||blade?9:2
   g.tri(pos[a],pos[b],pos[d],norm[a],blade?0xff8517:cap?col:0x63193e,blade?.8:cap?.11:.035,1,[norm[a],norm[b],norm[d]],true)
 }
 g.kind=previous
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
  if(t==="remoteEnemy"){
    t="enemy";g.coarse=true
  }
  if(t==="part"){
    for(let j=0;j<2;j++){
      const at=(a:number)=>v(.448*Math.cos(a)*Math.cos(j*1.571),1+.448*Math.sin(a),.448*Math.cos(a)*Math.sin(j*1.571));
      for(let k=0;k<12;k++){
        g.tube(at(tau*k/12),at(tau*(k+1)/12),.022,.022,k%3?0xd09b59:i,k%3?.25:1,7)
        if(k%3===0)g.orb(at(tau*k/12),.048,.047,0xffefb9,.79)
      }
    }
    for(const s of [-1,1])g.tube(v(0,1),v(0,1+s*.337),.208,.01,i,.92,6);
    g.tube(v(0,.04),v(0,.613),.036,.008,i,.58,6)
  }else if(t==="odd"){mascot(g,i)} else if(t==="spike"){
    for(let j=-1;j<=1;j++) {
      const a=v(j*.26,-.17,0),b=v(j*.54,2.4-Math.abs(j),.14*j);
      g.tube(a,b,.28,.008,i,.57,6);
      g.tube(a,add(a,up,.53),.33,.25,0xf2fbff,.51,6);
    }
  }else if(t==="shelf"){
 const rand=random("shale"+i)
 g.kind=1
 for(let j=0;j<4;j++){
 const r=j? .11+rand()*.37:1
 const o=j?v((rand()-.5)*1.6,-.016,(rand()-.5)*1.6):v()
 g.boulder(o,r,r*(.11+rand()*.15),[0x493d46,0x524748,0x393543,0x77554b][(i+j)%4],rand()*6,j===0)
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
      if (detached && id !== index) continue;
      const first=g.p.length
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
        // Cut away each long corner. Bevels meet across mining stages.
        const out=sub(u,a), inset=(a:Vec,b:Vec)=>v().lerp(a,b,.052)
        const U=inset(u,w),W=inset(w,u),L=inset(l,m),M=inset(m,l)
        const V=inset(u,rim(a,piece.r,k-1)),T=inset(l,rim(b,piece.s,k-1))
        g.tri(U,W,M,out,color,1,1,undefined,true)
        g.tri(U,L,M,out,color,1,1,undefined,true)
        if(piece.tip)g.tri(L,M,tip,out,color,1,1,undefined,true)
        g.kind=-10
        g.tri(V,U,L,out,color,1,1,undefined,true)
        g.tri(V,T,L,out,color,1,1,undefined,true)
        if(piece.tip)g.tri(T,L,tip,out,color,1,1,undefined,true)
        g.kind = detached ? 5 : 4;
        if (detached)
          {g.tri(a,U,W,mul(dir,-1),color,1,1,undefined,true);g.tri(a,V,U,mul(dir,-1),color,1,1,undefined,true)}
        if (!piece.tip && (detached || segments[id + 1].stage <= index))
          {g.tri(b,M,L,dir,color,1,1,undefined,true);g.tri(b,L,T,dir,color,1,1,undefined,true)}
        g.kind = 4;
      }
      if(!detached){
        if(i===0)indexFaces(piece.shard,g.p,first)
        for(let j=first/3*2+1;j<g.uv.length;j+=2)g.uv[j]+=piece.shard*2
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
      lathe(g,v(),[[1.918,.13],[1.982,.27],[2.271,.27],[2.315,.19],[2.315,.13]],0x533844,0,6,a,.389)
      lathe(g,v(),[[2.058,.276],[2.226,.276]],gold,1,6,a+.014,.369)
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
    transmitter(g,t==="beacon");visibility(g,0)
  } else if(t==="wing"){
    g.coarse=i>=20;wings(g,i%20===9)
  } else if(t==="crown"){
    flower(g);visibility(g,2)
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
  } else if(t==="ship"||t==="exhaust"){
    rescueShip(g,t==="exhaust");if(t==="ship")visibility(g,1)
  } else if (t === "carapace") {
    carapace(g, i % 5, Math.floor(i / 5), v());
  } else if (t == "enemy") {
    const strain=Math.floor(i/20),mask=Math.floor((i%20)/5);
    i %= 5;
    if(strain>=5&&strain<=10){
      animal(g,strain,i,mask)
      if(strain===5)mushroom(g,v(0,.925,-.156),up,1.747,0x1569bf,true)
      return g.mesh()
    }
    let c = [0xff660e, 0x9fe920, 0xfd2a88, 0xff9834, 0xff293b][i],
      h = heights[i],
      r = sizes[i];
    const body = [0x762054, 0x344636, 0x772263, 0x5f363a, 0x681035][i],
      shell = i === 3 ? 0xeab885 : body;
    const at = (x: number, y: number, z: number) => v(x * r, h + y * r, z * r);
    const widths = (...a: number[]) => a.map((x) => x * r);
    g.kind=2;
    if(strain===3){
      // Rootcaller — splayed orange pitcher flowers.
      c=0xff7135;
      for(let j=-2;j<=2;j++){
        const base=at(j*.2,.32,-.38),tip=at(j*.54,1.96-.23*Math.abs(j),-.51)
        g.tube(base,tip,r*.14,r*.045,0x8c3727,.13,7)
        for(let k=0;k<5;k++){
          const a=k*tau/5
          g.tube(tip,add(tip,v(.23*Math.cos(a),.42,.23*Math.sin(a)),r),.124*r,.018*r,0xff7917,.82,6)
        }
        g.orb(add(tip,up,.18*r),.12*r,.17*r,0xffdb62,1)
      }
    }else if(strain===4){
      // Veilkeeper — an electric blue fan, dimmed after a plate breaks.
      c=mask?0x4865ac:0x60fcff
      for(let j=-4;j<=4;j++){
        const a=j*.36,b=at(1.63*Math.sin(a),.22+1.63*Math.cos(a),-.47)
        g.tube(at(0,.11,-.31),b,.105*r,.18*r,0x314783,.17,7)
        g.orb(b,.204*r,.18*r,c,mask?.12:1,7)
        if(j>-4)g.tube(at(1.63*Math.sin(a-.36),.22+1.63*Math.cos(a-.36),-.47),b,.038*r,.038*r,c,mask?.08:1,6)
      }
    }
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
    let c = oddities[i-5]?.body ?? [0xb64d17, 0xae2644, 0x168ca5, 0x963957, 0x4a357c][i],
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
      if(i<5)for(let j=0;j<4+i;j++){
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
    if(i<5){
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
    }else curiosity(g,i);
    block(0, 0.143, -0.05, 0.069, 0.052, 0.134, i<5?steel:c);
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
    if(i<5){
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
    }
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
    block(0, 0.095, 0.158, 0.085, 0.012, 0.044, i<5?0x2c2730:c);
    block(0, 0.098, 0.189, 0.081, 0.014, 0.029, c);
    for (let j = 0; j < 3; j++)
      block(0, 0.105, 0.103 - 0.036 * j, 0.028, 0.004, 0.017, oddities[i-5]?.glow??cyan, 0.96);
    if(i>=5){
      const l=oddities[i-5].glow;
      for(const s of [-1,1]){
        block(s*.064,.111,.148,.016,.012,.207,c);
        block(s*.058,.124,.113,.004,.002,.139,l,.71);
        for(let j=0;j<4;j++)block(s*.081,.116,.102-j*.036,.006,.008,.013,steel);
      }
    }
    if(i<5){
    // The three Vanta tools share a readout but carry different salvage modules.
    // Leave a clear window around the crosshair even on the narrow FOV preset.
    if(i===3){
      for(const side of [-1,1]){
        g.kind=-22;
        for(let j=0;j<5;j++){
          const z=-.24-j*.075;
          const point=v(.127*side,.096,z);
          g.orb(point,.053,.055,0x77213e,0,10);
          g.tube(point,v((.149+.008*j)*side,.22-.01*j,z-.085),.047,.004,0xe94893,.29,9);
          g.orb(add(point,up,.034),.022,.023,0xffb651,.92);
        }
        g.kind=3;
        block(.105*side,.063,-.1,.016,.009,.255,0xff4795,.86)
      }
    }else if(i===4){
      g.kind=-21;
      for(const side of [-1,1]){
        for(let j=0;j<3;j++){
          const z=-.25-.128*j;
          const at=(a:number)=>v(side*(.076+.105*Math.sin(a)),.101+.113*Math.cos(a),z-.03*Math.sin(a));
          for(let k=0;k<10;k++){
            const a=k*Math.PI/10,b=(k+1)*Math.PI/10
            g.tube(at(a),at(b),.018,.018,0x633697,0,7);
            g.tube(add(at(a),Z,.015),add(at(b),Z,.015),.006,.006,0xb676ff,.95,6)
          }
          g.orb(at(0),.023,.024,0xd7acff,1)
        }
      }
      g.kind=3;
    }else if (i === 2) {
      // Arc Driver — an open horseshoe of ceramic, with nested electric arcs.
      for(const side of [-1,1]){
        block(side*.102,.071,-.365,.027,.062,.21,0x1d485b);
        for(let k=0;k<3;k++){
          const z=-.395-k*.088;
          g.kind=-21;
          const at=(f:number)=>v(side*(.113+.055*Math.sin(f*Math.PI)-.03*f),.065+.146*f,z-.025*f);
          for(let j=0;j<6;j++){
            const a=at(j/6),b=at((j+1)/6);
            g.tube(a,b,.023,.023,j===4?0x42eaff:0x18899a,j===4?.9:0,8);
            g.tube(add(a,X,side*.021),add(b,X,side*.021),.006,.006,0x77ffff,.95,5);
          }
          g.orb(at(1),.023,.022,0x98ffff,.85);
          g.kind=3;
        }
        block(.118*side,.044,-.275,.012,.026,.154,0x0b3448);
        block(.131*side,.047,-.28,.004,.012,.14,0x56efff,.95);
      }
    } else if(i === 1) {
      // Scatter Drill — staggered chitin fins over a hot amber collection drum.
      for(const side of [-1,1]){
        const x=side*.11;
        g.tube(v(x,.062,-.245),v(x,.062,-.604),.067,.089,0x5c1232,0,14);
        for(let j=0;j<5;j++){
          const z=-.26-j*.067,r=.073+.004*j;
          g.tube(v(x,.062,z),v(x,.062,z-.017),r,r,0xff8725,.84,14);
          g.kind=-22;
          g.tube(v(x,.062,z-.019),v(x,.062,z-.063),r+.014,r,j%2?0x992543:0xc33752,0,14);
          g.tube(v(x,.126,z-.029),v(x+side*.045,.155+.007*j,z-.084),.03,.005,0xe55c64,0,8);
          g.kind=3;
        }
        block(.078*side,.096,-.06,.012,.009,.157,0xff8038,.7);
      }
    } else {
      g.kind=-23;
      for(const side of [-1,1]){
        block(.097*side,.067,-.275,.023,.03,.135,0xb94b1d);
        for(let j=0;j<3;j++)block(.121*side,.071,-.286-j*.039,.003,.015,.018,0xfebF52,.63);
      }
      g.kind=3;
    }
    for (let j = -(i%3); j <= i%3; j++) {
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
  } else if(t==="loot"){
    g.kind=17
    for(let j=0;j<6;j++){
      const rim=(k:number)=>v(Math.cos(k*tau/6)*.88,.02,Math.sin(k*tau/6)*.88)
      const a=rim(j),b=rim(j+1)
      g.tri(a,b,v(.16,1.18,0),a,j%2?0x5eeeff:0x398aff,1,1,undefined,true)
      g.tri(a,b,p(-.83),a,j%2?0x2749ea:0x73caff,1,1,undefined,true)
    }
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
