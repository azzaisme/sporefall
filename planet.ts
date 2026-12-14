import { random } from "./rules.ts";

// Separate stream so changing the sky never changes encounters or terrain.
export function planetFor(seed: string) {
  const rng = random(seed + "/atmosphere");
  const x = -0.23 + rng() * 0.21,
    y = 0.18 + rng() * 0.12;
  const length = Math.hypot(x, y, 1);
  return {
    direction: [x / length, y / length, -1 / length],
    // Angular radius (sine), axial tilt, cloud offset, zonal frequency.
    bands: [
      0.313 + rng() * 0.06,
      (rng() - 0.5) * 1.18,
      37 * rng(),
      0.86 + 0.39 * rng(),
    ],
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
 vec2 xy=mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt))*vec2(dot(normal,east),dot(normal,north));
 vec2 p=vec2(xy.x,xy.y+.24*xy.x*xy.x-.08*z);
 // Venus-like superrotation. Shear the deck by latitude, then curl the
 // finer filaments around a pair of slowly drifting vortices.
 float phase=giantBands.z;
 p.x+=.003*motion*(1.+.42*sin(5.*p.y));
 for(int i=0;i<2;i++){
   vec2 center=vec2(i==0?.42:-.32,.35*sin(phase+float(i)*4.));
   vec2 v=(p-center)*vec2(1.,1.65);
   float a=2.85*exp(-dot(v,v)*10.);
   p=center+(mat2(cos(a),sin(a),-sin(a),cos(a))*v)/vec2(1.,1.65);
 }
 vec2 q=p*vec2(2.4,6.8)*giantBands.w+phase;
 float folds=billow(q);
 float wake=billow(q*vec2(1.3,2.35)+vec2(.7,3.9)*folds);
 float lace=billow(q*vec2(3.1,6.5)+vec2(1.,9.)*folds+vec2(1.,4.5)*wake);
 float bank=smoothstep(.29,.72,folds*.43+wake*.35+lace*.22);
 vec3 deck=mix(vec3(.009,.088,.087),giantTint*.78,bank);
 deck=mix(deck,vec3(.99,1.,.73),smoothstep(.49,.77,lace*.36+wake*.54+folds*.1)*.86);
 float ndl=dot(normal,starDirection);
 float day=smoothstep(-.95,.32,ndl+.14*(wake-.5));
 vec3 planet=deck*(.28+day*(.93+.24*max(0.,ndl)))+vec3(.009,.013,.034);
 planet+=rim*(.08+.36*day)*pow(1.-z,2.)+rim*(.38+.68*day)*exp(-abs(1.-d)*134.);
 return mix(background+halo,planet,1.-smoothstep(.996,1.004,d));
}
`;
