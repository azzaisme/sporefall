import {chart} from "./outer.ts";
const each=(n:number,fn:(i:number)=>string)=>Array.from({length:n},(_,i)=>fn(i)).join("");
const vec=(name:string,box:string,art:string,fit="none")=>`<svg class="${name}" viewBox="${box}" preserveAspectRatio="${fit}" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-linecap="round">${art}</svg>`;
const node=(x:number,y:number,r=2)=>`<circle cx="${x}" cy="${y}" r="${r*3}" fill="currentColor" opacity=".15" stroke="none"/><circle cx="${x}" cy="${y}" r="${r}" fill="#fff6f1"/>`;

// An uneven edge and paired lamellae, with the shorter gill ending before the centre.
function print(n:number){
 const end=(j:number,r:number,offset=0)=>{
   const a=j*2*Math.PI/n+offset;
   const scale=r*(1+.052*Math.sin(3*a)+.068*Math.cos(5*a)+.025*Math.sin(9*a));
   return (50+scale*Math.cos(a)).toFixed(2)+" "+(50+scale*Math.sin(a)).toFixed(2)
 }
 return each(n,i=>`<path d="M${end(i,5)} Q${end(i,24,.174)} ${end(i,42)} Q${end(i+.5,46)} ${end(i+1,42)} Q${end(i+.72,27,.19)} ${end(i+.58,16)}"/>`)
}
export const rosette=vec("print","0 0 100 100",print(37),"xMidYMid meet");
export const vitals=vec("print vital","0 0 100 100",print(29)+'<path stroke-width="4" d="M42 50H58M50 42V58"/>',"xMidYMid meet");
export const mapCorners=vec("map-etching","0 0 1000 500",each(7,j=>`<ellipse stroke-width=".35" stroke-dasharray="1 5" cx="520" cy="260" rx="${167+j*59}" ry="${91+j*32}" transform="rotate(-21 520 260)" opacity=".48"/>`)+each(39,j=>`<circle fill="#ffe9df" stroke="none" cx="${(57+j*191)%1000}" cy="${(j*j*39+30)%500}" r="${j%5===0?1.55:.73}"/>`)+`<g stroke="#ffa1be" stroke-width=".28" opacity=".72" transform="translate(980 -32) scale(3.7) translate(-50 -50)">${print(93)}</g><g stroke="#dfb5ef" stroke-width=".33" opacity=".67" transform="translate(-28 333) scale(2.4) translate(-50 -50)">${print(78)}</g>`);
type Graph={links:number[]}[];
// Use undirected graph edges exactly once. Orient the lit edges in flight order.
export function segments(worlds:Graph,route:number[]){
 return worlds.flatMap(({links},i)=>links.filter(j=>j>i).map(j=>{
   const a=route.indexOf(i),b=route.indexOf(j);
   const step=a>=0&&b>=0&&Math.abs(a-b)===1?Math.min(a,b):-1;
   return step>=0&&b<a?{from:j,to:i,step}:{from:i,to:j,step};
 })).sort((a,b)=>a.step-b.step);
}
export function strands(worlds:Graph,route:number[],motion:boolean){
 const lines=segments(worlds,route);
 const paths=lines.map(({from,to,step})=>{
   const [x,y]=chart[from],[u,v]=chart[to],dx=u-x,dy=v-y;
   const bend=(from+to)%2===0?1:-1;
   const curve=(j:number)=>`M${x} ${y} C${x+dx*.51+dy*(.14*bend+j*.061)} ${y+dy*.08+dx*.04*j} ${u-dx*.56-dy*(.18*bend+j*.053)} ${v-dy*.05-dx*.08*j} ${u} ${v}`;
   const lit=step>=0;
   return `<g data-link="${from}-${to}" class="${lit?'chosen':'strand'}"><path d="${curve(-1)}" stroke-width=".55" opacity=".65"/><path d="${curve(1)}" stroke-width=".64" opacity=".82"/><path d="${curve(0)}" stroke-width="${lit?8:4}" opacity=".14"/><path d="${curve(0)}" stroke-width="${lit?2.6:1.25}"/><path d="${curve(0)}" stroke="#fff" stroke-width="${lit?.92:.45}" opacity=".92"/>${lit&&motion?`<g class="courier" opacity="0">${node(0,0,3)}<animateMotion path="${curve(0)}" begin="${step*.52}s" dur=".54s" fill="freeze"/><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.04;.96;1" dur=".54s" begin="${step*.52}s" fill="freeze"/></g>`:""}</g>`
 });
 return vec("routes","0 0 1000 500",paths.join(""));
}
export function destinationArt(i:number,here:boolean,done:boolean){
 return `<span aria-hidden="true" class="world-art"><span class="rock-icon" style="background-position:${(i%4)*100/3}% ${Math.floor(i/4)*50}%"></span>${here?'<span class="home-pin">◆</span>':done?'<span class="home-pin">✓</span>':""}</span>`
}
export function heart(active:boolean){
 return vec("seed-heart","0 0 40 36",`<path stroke-width="1.7" fill="${active?"currentColor":"#0f1127"}" d="M20 33C17 25 2 21 2 11C2 2 13 0 20 8C26 0 38 2 38 11C38 21 23 25 20 33Z"/><path opacity=".75" stroke="${active?"#14233b":"currentColor"}" d="M20 30V15M20 26Q15 15 7 14M20 22Q23 14 33 11M12 16L11 9M26 15L28 8M20 18L16 12M24 17L30 18"/>`,"xMidYMid meet")
}
const leafOutline="M1 25C31 -4 69 1 147 1C283 1 265 26 367 25C292 27 290 51 179 49C117 48 40 60 1 25Z";
export const selectLeaf=vec("leaf","0 0 370 50",`
  <defs>
    <linearGradient id="leaf-glow"><stop stop-color="#92ffdf"/><stop offset=".57" stop-color="#4ff9ce"/><stop offset="1" stop-color="#04384b"/></linearGradient>
    <clipPath id="leaf-edge"><path d="${leafOutline}"/></clipPath>
  </defs>
  <path fill="url(#leaf-glow)" stroke="#85ffe1" stroke-width="1.2" d="${leafOutline}"/>
  <g clip-path="url(#leaf-edge)" stroke="#cdfff2" stroke-width=".7">
    ${each(19,j=>`<path opacity="${j < 13 ? .16 : .53}" d="M${j*13+16} 48q36 -7 40 -26t32 -22 M${j*13+31} 48q18 -20 58 -22"/>`)}
  </g>${node(367,25)}`);
// Keep the rail in the gutter even when Crew archive adds a fifth row.
export const rootRail=vec("rootrail","0 0 370 300",`
  <path d="M176 4C93 14 46 -10 9 14S-11 36 0 53S-17 98 0 119S-16 160 0 181S-18 220 0 236S-8 277 0 282Q9 294 42 297
    M-6 78Q-23 101 -37 75 M-7 142Q-9 173 -32 164 M-6 211Q-21 229 -42 229 M-6 42Q-34 35 -27 20 M-7 117Q-12 139 -27 143"/>
  ${node(-37,75)}${node(-42,229)}${node(42,297)}${node(-32,164)}${node(-27,143)}`);
export const wordmark=vec("logo","0 0 555 117",`<defs><linearGradient id="letters" x2="0" y2="1"><stop stop-color="#fffdf5"/><stop offset=".65" stop-color="#ffe7dc"/><stop offset="1" stop-color="#fd87ac"/></linearGradient><linearGradient id="tail" x2="0" y2="1"><stop stop-color="#b2ffed"/><stop offset=".8" stop-color="#22e4cb"/><stop offset="1" stop-color="#117f8c"/></linearGradient><clipPath id="veined"><text x="24" y="105" textLength="515" lengthAdjust="spacingAndGlyphs">SPOREFALL</text></clipPath></defs><g transform="skewX(-12)" stroke="none"><text x="24" y="105" textLength="515" lengthAdjust="spacingAndGlyphs" fill="url(#letters)">SPORE<tspan fill="url(#tail)">FALL</tspan></text><g clip-path="url(#veined)" stroke="#3a1b36" stroke-width=".65" opacity=".34">${each(15,j=>each(12,i=>`<path d="M${j*40+16} 108q${i*2-14} -34 ${i*3-13} -38t${i*3-13} ${-17-i*3}"/>`))}</g></g><path stroke="#ff87b3" d="M0 115C-8 89 57 123 124 105T265 106Q290 116 332 91 M47 109Q7 102 14 80 M261 105Q279 113 275 116"/><path stroke="#6cffdf" d="M356 100Q392 119 436 105T508 102Q531 104 548 80 M473 99Q517 116 536 113"/>${node(548,80)}${node(536,113)}${node(14,80)}`,"xMinYMid meet");
export const waveform=vec("waveform","0 0 340 42",`<path d="M0 30Q28 11 53 20L340 20 M40 18Q25 16 30 6M56 20Q34 18 22 34 M83 20Q69 17 56 3 M62 20Q41 26 47 37"/>${each(5,i=>`<path class="knock" style="animation-delay:${[0,.2,.41,.94,1.16][i]}s" d="M${89+i*32+(i>2?23:0)} 20l3 -3 1 6 2 -12 2 27 2 -36 2 26 2 -13 2 5"/>`)}${node(22,34,1.5)}${node(56,3,1.5)}`);

