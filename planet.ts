import { random } from "./rules.ts";

// Separate stream so changing the sky never changes encounters or terrain.
export function planetFor(seed: string) {
  const rng = random(seed + "/atmosphere");
  // Anchor the visible limb in the opening 16:9 view. Larger worlds
  // move farther west to keep their right edge clear of the action.
  const limb = 0.735 + (rng() - 0.5) * 0.05;
  const elevation = 0.042 + (rng() - 0.5) * 0.032;
  const radius = 0.313 + rng() * 0.06;
  const west = limb + Math.asin(radius);
  const flat = Math.cos(elevation);
  return {
    direction: [
      -Math.sin(west) * flat,
      Math.sin(elevation),
      -Math.cos(west) * flat,
    ],
    // Angular radius (sine), axial tilt, cloud offset, zonal frequency.
    bands: [radius, (rng() - 0.5) * 1.18, 37 * rng(), 0.86 + 0.39 * rng()],
    tint: [0.12 + 0.29 * rng(), 0.89 + 0.11 * rng(), 0.38 + 0.34 * rng()],
  };
}

export const atmosphere = `
uniform vec3 giantDir;
uniform vec4 giantBands;
uniform vec3 giantTint;
float billow(vec2 p){
 float f=0.,s=.54;
 for(int i=0;i<5;i++){
   f+=s*noise(p);
   p=mat2(1.76,1.08,-1.08,1.76)*p+9.4;
   s*=.49;
   if(quality<.5 && i==2)break;
 }
 return f;
}
vec2 wind(vec2 xy,float z){
 vec2 p=vec2(xy.x,xy.y+.24*xy.x*xy.x-.08*z);
 // Venus-like superrotation. Shear the deck by latitude, then curl the
 // finer filaments around a pair of slowly drifting vortices.
 float phase=giantBands.z;
 p.x+=.14*sin(.021*motion)*(1.+.42*sin(5.*p.y));
 for(int i=0;i<2;i++){
   vec2 center=vec2(i==0?.42:-.32,.35*sin(phase+float(i)*4.));
   vec2 v=(p-center)*vec2(1.,1.65);
   float a=2.85*exp(-dot(v,v)*10.);
   p=center+(mat2(cos(a),sin(a),-sin(a),cos(a))*v)/vec2(1.,1.65);
 }
 return p*vec2(2.4,6.8)*giantBands.w+phase;
}
// A separate faster-moving, broken cloud layer. Altitude erodes the
// wisps first, leaving only the tallest towers near the top of the shell.
float cloudTop(vec2 coords,float z){
 vec2 q=wind(coords,z);
 q.x+=motion*.008;
 float base=noise(q*vec2(1.65,2.1));
 vec2 eddy=q*vec2(4.,5.4)+vec2(.95,2.8)*base;
 float detail=noise(eddy);
 float tufts=noise(eddy*2.47+detail*1.9);
 // Smaller, round billows cross the long bands of wind shear.
 vec2 curls=coords*47.+vec2(.3*motion,0.)+vec2(detail,tufts)*1.6;
 float ripple=noise(curls);
 float tuft=noise(curls*2.4+ripple);
 return .44*base+.21*detail+.09*tufts+.16*ripple+.10*tuft;
}
vec3 highClouds(vec3 deck, vec3 eyeRay, vec3 n, vec2 xy, mat2 rotation, mat3 basis, float z, float day){
 // Intersect a concentric shell. Integrate from the lower deck toward
 // the viewer so the upper cloud banks can obscure the deeper ones.
 const float thickness=.034;
 float span=sqrt(z*z+thickness*(2.+thickness))-z;
 vec3 tangent=starDirection-n*dot(n,starDirection);
 vec2 light=rotation*(basis*tangent).xy;
 vec2 drift=rotation*(basis*eyeRay).xy;
 int layers=quality>2.5?10:6;
 float stepSize=span/float(layers);
 vec3 col=deck*(1.-.46*smoothstep(.44,.69,cloudTop(xy+light*.032,z)));
 for(int i=0;i<10;i++){
   if(i>=layers)break;
   float t=(float(i)+.5)*stepSize;
   float radius=sqrt(1.+t*(2.*z+t));
   float h=(radius-1.)/thickness;
   vec2 coords=(xy-drift*t)/radius;
   float level=(z+t)/radius;
   float top=cloudTop(coords,level);
   float density=smoothstep(.32,.51,top-.34*h);
   // Two probes towards the star pick out raised edges and cast shadows
   // from the high deck into the valleys below.
   float blocker=cloudTop(coords+light*.022,level);
   float ridge=cloudTop(coords+light*.006,level);
   float shade=smoothstep(.36,.67,blocker-.35*h);
   float slope=clamp((top-ridge)*6.,-.68,.82);
   float direct=clamp(.72+slope-.84*shade,.04,1.);
   vec3 cool=mix(vec3(.006,.058,.085),giantTint*.48,top);
   vec3 peak=mix(giantTint,vec3(1.,.99,.74),smoothstep(.34,.75,top+.15*h));
   vec3 lit=mix(cool,peak,direct)*(.2+day*(.88+.42*h));
   col=mix(col,lit,1.-exp(-density*stepSize*113.));
 }
 return col;
}
vec3 giant(vec3 ray,vec3 background){
 float facing=dot(ray,giantDir);
 float radius=giantBands.x;
 if(facing<=0.)return background;
 vec3 toRay=ray*facing-giantDir;
 float d=length(toRay)/radius;
 if(d>1.23)return background;
 vec3 rim=mix(giantTint,vec3(.84,1.,.72),.38);
 float sunSide=.5+.5*dot(toRay/radius,starDirection);
 vec3 halo=rim*exp(-max(d-1.,0.)*23.)*(.12+.53*sunSide);
 if(d>1.006)return background+halo;
 // Near ray/sphere intersection, in the same sky frame as the solar disc.
 float z=sqrt(max(0.,1.-d*d));
 vec3 normal=normalize(toRay/radius-ray*z);
 vec3 east=normalize(cross(giantDir,vec3(0.,1.,0.)));
 vec3 north=cross(east,giantDir);
 float tilt=giantBands.y;
 mat2 rotation=mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt));
 mat3 basis=transpose(mat3(east,north,-giantDir));
 vec2 xy=rotation*(basis*normal).xy;
 vec2 q=wind(xy,z);
 float folds=billow(q);
 float wake=billow(q*vec2(1.3,2.35)+vec2(.7,3.9)*folds);
 float lace=billow(q*vec2(3.1,6.5)+vec2(1.,9.)*folds+vec2(1.,4.5)*wake);
 float bank=smoothstep(.29,.72,folds*.43+wake*.35+lace*.22);
 vec3 deck=mix(vec3(.009,.088,.087),giantTint*.78,bank);
 deck=mix(deck,vec3(.99,1.,.73),smoothstep(.49,.77,lace*.36+wake*.54+folds*.1)*.86);
 float ndl=dot(normal,starDirection);
 float day=smoothstep(-.95,.32,ndl+.14*(wake-.5));
 vec3 planet=deck*(.28+day*(.93+.24*max(0.,ndl)))+vec3(.009,.013,.034);
 if(quality>1.5){
   planet=highClouds(planet,ray,normal,xy,rotation,basis,z,day);
   planet=mix(planet,vec3(.04,.33,.30),.17*(1.-z));
 }
 planet*=vec3(.72,.85,.91)*(.64+.43*bank);
 planet+=rim*(.08+.36*day)*pow(1.-z,2.)+rim*(.52+.81*day)*exp(-abs(1.-d)*134.);
 return mix(background+halo,planet,1.-smoothstep(.996,1.004,d));
}
`;
