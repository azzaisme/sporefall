/**
 * Shader-generated surface detail (chunk 18): procedural material richness for every lit surface,
 * defined ONCE per surface class and installed by `applySurface` (art/Surfaces.ts), so terrain,
 * rock, fungus caps, crystals and creatures change everywhere at once — no textures, no per-object
 * hacks, nothing baked into files. Everything is computed in the fragment shader from the world
 * (or, for skinned creatures, the bind-pose object) position with a cheap hashed value noise.
 *
 * Levels (one material define, `SF_DETAIL`, pushed by `setShaderDetail` from the quality preset):
 *  - 0 Low:    the chunk-17 shading exactly (only the violet ground haze below, ~10 ALU),
 *  - 1 Medium: albedo-only detail, ~3 noise lookups per pixel on the classes that cover the screen
 *              (ground mottling / dust drifts / cracks, rock strata, cap speckle, carapace speckle),
 *              crystal fresnel edges and cap back-light (pure ALU, no extra passes, draws or
 *              textures — near-free next to one shadow-map sample),
 *  - 2:        + normal grit (finite-difference bump) on ground and rock, finer speckle, crystal
 *              inner "refraction" and view-dependent sparkle (chunk-18 High),
 *  - 3 High (chunk 19): + parallax-ish ground relief (the detail lookups shift along the view ray
 *              by a pebble / channel height field, with cavity darkening and a second bump octave),
 *              rock cavities, cap subsurface (key-light transmission + soft rim scatter) and
 *              chromatic crystal refraction (three refraction indices),
 *  - 4 Ultra:  + a second parallax step, longer detail fade distances (relief / grit / sparkle reach
 *              farther), a third bump octave.
 *
 * Classes (`SurfaceDetail`):
 *  - terrain: large + medium mottling, lighter dust drifts on flat ground (planet-up from
 *    `sf_planet`), thin dark cracks fading with distance (fwidth anti-aliased);
 *  - rock: radial strata bands (distance from the planet centre, noise-warped), mottling,
 *    pale dust on up-facing facets; edge wear is baked per vertex by `boulder()` (convexity);
 *  - waxy: speckle, wrap lighting past the terminator and a warm back-light term, so caps between
 *    the camera and the visible sun glow through (fake translucency / subsurface);
 *  - crystal (glow class: crystals, gills, glowing tips, veins): fresnel edges brighter than the
 *    facet centre, High adds an inner parallax pattern ("refraction") and sparkle; flat ground
 *    ribbons (veins) are excluded by their planet-up normal so they do not flare at grazing angles;
 *  - creature: bind-pose speckle + dorsal gradient (does not swim while creatures move), wetter
 *    gloss on organs / pustules (vertex alpha);
 *  - base: haze only (strands, orbs, viewmodel, industrial props…).
 *
 * The violet ground haze (`fogPS`, every class, every preset): a veil that hugs the ACTIVE world's
 * surface and grows with view distance, so the curved horizon separates from the sky and the
 * mid-ground reads deeper; the belt-wide linear fog stays as before (now violet, RunWorld).
 *
 * GLSL only: the game creates a WebGL2 device. WGSL materials keep the chunk-17 shading.
 */
import { SHADERLANGUAGE_GLSL, type GraphicsDevice, type StandardMaterial } from 'playcanvas';

export type SurfaceDetail = 'terrain' | 'rock' | 'waxy' | 'crystal' | 'creature' | 'base';
export type ShaderDetailLevel = 0 | 1 | 2 | 3 | 4;

const DECL_PS = /* glsl */ `
#ifndef SF_DECL
#define SF_DECL
#if SF_DETAIL >= 4
#define SF_FAR 1.6
#else
#define SF_FAR 1.0
#endif
uniform vec4 sf_planet;
uniform vec4 sf_active;
uniform vec3 sf_sunDir;
uniform vec3 sf_keyDir;
uniform vec3 sf_haze;
// Chunk 19: wetness of the ground under this pixel (set by getAlbedo, read by gloss / specularity).
float sfWet = 0.0;
#ifdef SF_OBJ
varying vec3 vSfObj;
#define SF_P vSfObj
#else
#define SF_P vPositionW
#endif
float sfHash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float sfNoise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(sfHash(i), sfHash(i + vec3(1.0, 0.0, 0.0)), f.x),
                   mix(sfHash(i + vec3(0.0, 1.0, 0.0)), sfHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
               mix(mix(sfHash(i + vec3(0.0, 0.0, 1.0)), sfHash(i + vec3(1.0, 0.0, 1.0)), f.x),
                   mix(sfHash(i + vec3(0.0, 1.0, 1.0)), sfHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
// Tilt a normal by the gradient of a noise height field (finite differences), faded with distance.
vec3 sfBump(vec3 N, vec3 P, float freq, float k) {
    vec3 q = P * freq;
    float e = 0.33;
    float h0 = sfNoise(q);
    vec3 g = vec3(sfNoise(q + vec3(e, 0.0, 0.0)) - h0, sfNoise(q + vec3(0.0, e, 0.0)) - h0, sfNoise(q + vec3(0.0, 0.0, e)) - h0) / e;
    g -= dot(g, N) * N;
    return normalize(N - g * k);
}
#endif
`;

const OBJ_DECL_VS = /* glsl */ `
#ifdef SF_OBJ
varying vec3 vSfObj;
#endif
`;
const OBJ_END_VS = /* glsl */ `
#ifdef SF_OBJ
    vSfObj = vertex_position.xyz;
#endif
`;

/** getAlbedo with the per-class detail (forward pass only; frontend chunk). */
const DIFFUSE_PS = /* glsl */ `
uniform vec3 material_diffuse;
#ifdef SF_EXTRA_EMISSION
vec3 sfExtraEmission();
#endif
void getAlbedo() {
    dAlbedo = material_diffuse.rgb;
#ifdef STD_DIFFUSE_VERTEX
    dAlbedo *= saturate(vVertexColor.rgb);
#endif
#if SF_DETAIL >= 1
    vec3 P = SF_P;
    float dist = length(view_position - vPositionW);
    vec3 nW = normalize(vNormalW);
#if SF_CLASS == 1
    // ---- terrain: three octaves of mottling (3 m / 0.7 m / 0.2 m), a cool / warm tint drift,
    // pebble speckle, pale dust drifts on flat ground and thin dark cracks.
    vec3 up = normalize(P - sf_planet.xyz);
#if SF_DETAIL >= 3
    // Chunk 19 parallax-ish relief: shift the detail lookups along the view ray (in the ground's
    // tangent plane) by a pebble / channel height field, so grit and cracks read embossed.
    vec3 Vv = normalize(view_position - P);
    vec3 Vt = Vv - nW * dot(Vv, nW);
    float ndv = max(0.28, dot(Vv, nW));
    float relief = 1.0 - smoothstep(4.0, 18.0 * SF_FAR, dist);
    float hgt = sfNoise(P * 4.7 + 2.0);
    P -= Vt * ((hgt - 0.5) * 0.07 / ndv) * relief;
#if SF_DETAIL >= 4
    hgt = sfNoise(P * 4.7 + 2.0);
    P -= Vt * ((hgt - 0.5) * 0.035 / ndv) * relief;
#endif
#endif
    float big = sfNoise(P * 0.31);
    float mid = sfNoise(P * 1.43 + 7.1);
    float fine = sfNoise(P * 4.7 + 2.0);
    float v = big * 0.45 + mid * 0.35 + fine * 0.2;
    dAlbedo *= mix(0.52, 1.38, v);
    dAlbedo *= mix(vec3(0.9, 0.95, 1.12), vec3(1.12, 0.97, 0.88), big);
    float near = 1.0 - smoothstep(10.0, 26.0, dist);
    float lum = dot(dAlbedo, vec3(0.3, 0.55, 0.15));
    // Pale grit (dusty specks) and dark pebbles at two scales.
    float grit = smoothstep(0.66, 0.78, sfNoise(P * 9.3 + 11.0)) * near;
    dAlbedo = mix(dAlbedo, vec3(0.5, 0.42, 0.56) * (lum * 1.6 + 0.04), grit * 0.5);
    // Chunk 19: smaller, softer pebble specks (the old 0.74–0.82 threshold made dark blotches).
    float pebble = smoothstep(0.8, 0.86, fine) * near;
    dAlbedo *= 1.0 - pebble * 0.26;
    float flatK = smoothstep(0.86, 0.97, dot(nW, up));
    float dust = smoothstep(0.48, 0.7, sfNoise(P * 0.16 + 3.7)) * flatK;
    dAlbedo = mix(dAlbedo, dAlbedo * 1.6 + vec3(0.04, 0.032, 0.048), dust * 0.6);
    // Cracks: thin, domain-warped isolines, only in some areas, faded with distance.
    float r = abs(sfNoise(P * 2.1 + vec3(mid * 1.7, big * 1.7, fine)) * 2.0 - 1.0);
    float w = fwidth(r);
    float crack = (1.0 - smoothstep(0.02, 0.05 + w, r)) * smoothstep(0.45, 0.65, sfNoise(P * 0.27 + 9.0));
    crack *= 1.0 - smoothstep(9.0, 24.0, dist);
    dAlbedo *= 1.0 - crack * 0.65;
#if SF_DETAIL >= 2
    dAlbedo *= mix(0.86, 1.1, sfNoise(P * 11.0 + 5.0));
#endif
#if SF_DETAIL >= 3
    // Cavities between the pebbles darken (ambient occlusion of the relief).
    dAlbedo *= mix(1.0, 0.7 + 0.3 * smoothstep(0.18, 0.72, hgt), relief);
    // Chunk 19 (owner: "the floor is slightly wet"): damp patches, pooling in the low spots of the
    // relief — darker albedo here, a tight glossy sheen in getGlossiness / getSpecularityFactor, so
    // the warm key light glints off the ground like the reference.
    float damp = smoothstep(0.42, 0.72, sfNoise(P * 0.23 + 5.0));
    sfWet = damp * (0.45 + 0.55 * (1.0 - smoothstep(0.25, 0.7, hgt))) * (1.0 - smoothstep(20.0, 45.0 * SF_FAR, dist));
    dAlbedo *= 1.0 - sfWet * 0.28;
#endif
#elif SF_CLASS == 2
    // ---- rock: strata, mottling, dust on up-facing facets
    vec3 rel = P - sf_planet.xyz;
    vec3 up = normalize(rel);
    float band = sin(length(rel) * 8.5 + sfNoise(P * 0.9) * 3.2);
    dAlbedo *= 1.0 + 0.2 * smoothstep(0.55, 0.95, band) - 0.18 * smoothstep(0.55, 0.95, -band);
    dAlbedo *= mix(0.7, 1.2, sfNoise(P * 2.1 + 4.0) * 0.65 + sfNoise(P * 6.3) * 0.35);
    float upK = smoothstep(0.5, 0.92, dot(nW, up));
    dAlbedo = mix(dAlbedo, vec3(dot(dAlbedo, vec3(0.3333))) * 1.45 + 0.018, upK * 0.18);
#if SF_DETAIL >= 2
    dAlbedo *= mix(0.88, 1.08, sfNoise(P * 14.0 + 1.0));
#endif
#if SF_DETAIL >= 3
    // Chipped pits: dark cavities in the rock face, fading with distance.
    float pit = smoothstep(0.68, 0.8, sfNoise(P * 7.3 + 3.0)) * (1.0 - smoothstep(6.0, 22.0 * SF_FAR, dist));
    dAlbedo *= 1.0 - pit * 0.45;
#endif
#elif SF_CLASS == 3
    // ---- waxy caps / flesh: soft speckle
    float sp = smoothstep(0.7, 0.8, sfNoise(P * 9.0));
    dAlbedo = mix(dAlbedo, dAlbedo * 1.45 + 0.03, sp * 0.45);
#if SF_DETAIL >= 2
    dAlbedo *= mix(0.9, 1.06, sfNoise(P * 23.0));
#endif
#elif SF_CLASS == 5
    // ---- creatures (bind-pose position: the pattern sticks to the body)
#ifdef SF_OBJ
    vec3 O = vSfObj;
    float speck = smoothstep(0.64, 0.76, sfNoise(O * 13.0));
    dAlbedo *= mix(1.0, 0.52, speck);
    float fleck = smoothstep(0.8, 0.88, sfNoise(O * 31.0 + 3.0));
    dAlbedo = mix(dAlbedo, dAlbedo * 1.7 + 0.03, fleck * 0.6);
    dAlbedo *= mix(0.78, 1.12, smoothstep(-0.1, 0.9, O.y * sf_planet.w));
#if SF_DETAIL >= 2
    dAlbedo *= mix(0.9, 1.07, sfNoise(O * 57.0));
#endif
#endif
#endif
#endif
}
#ifdef SF_EXTRA_EMISSION
vec3 sfExtraEmission() {
#if SF_CLASS == 1
    // Chunk 19 wet ground: the VISIBLE sun (in front of the first view) glints off damp patches
    // and the bumped grit — a tight warm reflection lobe, like the reference's wet floor.
    vec3 Rw = reflect(-dViewDirW, dNormalW);
    float gl = pow(saturate(dot(Rw, sf_sunDir)), 48.0) * 2.2 + pow(saturate(dot(Rw, sf_sunDir)), 8.0) * 0.12;
    return vec3(1.0, 0.62, 0.32) * gl * sfWet;
#elif SF_DETAIL >= 1 && SF_CLASS == 3
    // Fake translucency: wrap light past the key's terminator + the visible sun shining THROUGH
    // thin caps toward the viewer (warm), strongest on the side facing away from the sun.
    vec3 N = dNormalW;
    vec3 V = dViewDirW;
    float back = pow(saturate(dot(-V, sf_sunDir)), 3.0);
    float through = saturate(0.35 - dot(N, sf_sunDir));
    float thin = 1.0 - abs(dot(N, V)) * 0.55;
    float nk = dot(N, sf_keyDir);
    float wrap = saturate((nk + 0.5) / 1.5) - saturate(nk);
    vec3 e = dAlbedo * (vec3(1.0, 0.6, 0.42) * back * through * thin * 1.25 + vec3(0.62, 0.5, 0.78) * wrap * 0.3);
#if SF_DETAIL >= 3
    // Chunk 19 cap subsurface: the KEY light transmitted through thin flesh toward the viewer
    // (warm pink), plus a soft scatter rim at grazing angles — caps read lit from within.
    float trans = pow(saturate(dot(-V, sf_keyDir)), 2.0) * saturate(0.3 - nk) * thin;
    float rim = pow(1.0 - saturate(abs(dot(N, V))), 3.0);
    e += dAlbedo * (vec3(1.0, 0.45, 0.55) * trans * 0.7 + vec3(0.85, 0.5, 0.9) * rim * 0.3);
#endif
    return e;
#else
    return vec3(0.0);
#endif
}
#endif
`;

/** getNormal: High-only grit on ground and rock. */
const NORMAL_PS = /* glsl */ `
void getNormal() {
    dNormalW = dVertexNormalW;
#if SF_DETAIL >= 1 && SF_CLASS == 1
    // Chunk 19 sculpting (owner: "add sculpting to each planet"): broad undulations, ridges and
    // dips (≈ 2 m and ≈ 0.6 m) shade the ground as uneven on every planet — normal only (ALU), so
    // collision, placement and feet stay on the height function.
    float sd = length(view_position - vPositionW);
    float sculpt = 1.0 - smoothstep(18.0, 60.0 * SF_FAR, sd);
    dNormalW = sfBump(dNormalW, SF_P + vec3(17.0), 0.5, 0.34 * sculpt);
    dNormalW = sfBump(dNormalW, SF_P + vec3(5.0), 1.6, 0.13 * sculpt);
#endif
#if SF_DETAIL >= 2 && (SF_CLASS == 1 || SF_CLASS == 2)
    float fade = 1.0 - smoothstep(10.0, 30.0 * SF_FAR, length(view_position - vPositionW));
#if SF_CLASS == 1
    dNormalW = sfBump(dNormalW, SF_P, 4.2, 0.075 * fade);
#if SF_DETAIL >= 3
    // The relief's pebbles and a finer octave (chunk 19).
    dNormalW = sfBump(dNormalW, SF_P + vec3(2.0), 4.7, 0.09 * fade);
    dNormalW = sfBump(dNormalW, SF_P, 10.5, 0.045 * fade);
#endif
#if SF_DETAIL >= 4
    dNormalW = sfBump(dNormalW, SF_P + vec3(9.0), 23.0, 0.025 * fade);
#endif
#else
    dNormalW = sfBump(dNormalW, SF_P, 5.5, 0.11 * fade);
#if SF_DETAIL >= 3
    dNormalW = sfBump(dNormalW, SF_P + vec3(3.0), 12.0, 0.06 * fade);
#endif
#endif
#endif
}
`;

/** Glossiness: creatures get a wetter sheen on organs / pustules (vertex alpha). */
const GLOSS_PS = /* glsl */ `
uniform float material_gloss;
void getGlossiness() {
    dGlossiness = material_gloss;
#if SF_DETAIL >= 1 && SF_CLASS == 5
    dGlossiness = mix(material_gloss, 0.8, smoothstep(0.08, 0.4, vVertexColor.a));
#endif
#if SF_CLASS == 1
    dGlossiness = mix(material_gloss, 0.84, sfWet);
#endif
    dGlossiness += 0.0000001;
}
`;

/** Chunk 19: terrain specularity (F0) rises on wet ground. */
const SPEC_FACTOR_PS = /* glsl */ `
#ifdef STD_SPECULARITYFACTOR_CONSTANT
uniform float material_specularityFactor;
#endif
void getSpecularityFactor() {
    float specularityFactor = 1.0;
#ifdef STD_SPECULARITYFACTOR_CONSTANT
    specularityFactor *= material_specularityFactor;
#endif
    dSpecularityFactor = mix(specularityFactor, 1.6, sfWet);
}
`;

/** Default emission (vertex colour × intensity) + crystal detail + the extra-emission hook. */
const EMISSIVE_PS = /* glsl */ `
uniform vec3 material_emissive;
uniform float material_emissiveIntensity;
void getEmission() {
    dEmission = material_emissive * material_emissiveIntensity;
#ifdef STD_EMISSIVE_VERTEX
    dEmission *= saturate(vVertexColor.rgb);
#endif
#if SF_DETAIL >= 1 && SF_CLASS == 4
    vec3 up = normalize(SF_P - sf_planet.xyz);
    float ground = smoothstep(0.7, 0.93, abs(dot(dVertexNormalW, up)));
    float ndv = saturate(abs(dot(dNormalW, dViewDirW)));
    float fres = pow(1.0 - ndv, 2.5) * (1.0 - ground);
    dEmission *= mix(1.0, 0.8 + 0.2 * ndv + fres * 1.25, 1.0 - ground);
#if SF_DETAIL >= 2
    vec3 Rr = refract(-dViewDirW, dNormalW, 0.67);
    float inner = sfNoise(SF_P * 2.7 + Rr * 1.9);
    dEmission *= mix(1.0, 0.72 + inner * 0.62, 1.0 - ground);
    float near = 1.0 - smoothstep(6.0, 14.0 * SF_FAR, length(view_position - vPositionW));
    float h = sfHash(floor(SF_P * 15.0) + floor(dViewDirW * 5.0) * 7.0);
    dEmission += step(0.991, h) * near * (1.0 - ground) * vec3(1.5, 1.6, 1.9);
#endif
#if SF_DETAIL >= 3 && defined(STD_EMISSIVE_VERTEX)
    // Chunk 19 (owner: fungus "more intricate and alive"): the glowing gill undersides (downward
    // facing, opaque vertex alpha — crystals are translucent-alpha) carry a branching vein network:
    // bright domain-warped veins over a dimmer membrane, fading with distance.
    float under = smoothstep(0.1, 0.55, -dot(dVertexNormalW, up)) * step(0.95, vVertexColor.a);
    if (under > 0.0) {
        vec3 Q = SF_P * 2.3;
        float wv = sfNoise(Q * 0.6 + 4.0);
        float vv = abs(sfNoise(Q + vec3(wv * 2.0)) * 2.0 - 1.0);
        float vein = 1.0 - smoothstep(0.02, 0.06 + fwidth(vv) * 1.5, vv);
        float vfar = 1.0 - smoothstep(12.0, 30.0 * SF_FAR, length(view_position - vPositionW));
        // Dim, deeper membrane between thin bright veins (hotter, yellow-white cores).
        vec3 lit = dEmission * (0.78 + wv * 0.12) + dEmission * vein * 0.45 + vec3(0.18, 0.12, 0.03) * vein;
        dEmission = mix(dEmission, lit, under * vfar);
    }
#endif
#if SF_DETAIL >= 3
    // Chunk 19 chromatic refraction: the inner pattern seen through three refraction indices,
    // so facets show coloured inner glints instead of one flat tone.
    vec3 Rg = refract(-dViewDirW, dNormalW, 0.64);
    vec3 Rb = refract(-dViewDirW, dNormalW, 0.61);
    vec3 disp = vec3(inner, sfNoise(SF_P * 2.7 + Rg * 1.9), sfNoise(SF_P * 2.7 + Rb * 1.9));
    dEmission *= mix(vec3(1.0), 0.78 + disp * 0.5, (1.0 - ground) * 0.6);
#endif
#endif
#ifdef SF_EXTRA_EMISSION
    dEmission += sfExtraEmission();
#endif
}
`;

/**
 * Fog with the violet ground haze (forward pass). Same engine fog for the vertex shader path;
 * the fragment path adds a veil hugging the active world's surface (`sf_active`), growing with
 * view depth, before the belt-wide linear fog.
 */
const FOG_PS = /* glsl */ `
float dBlendModeFogFactor = 1.0;
#if (FOG != NONE)
    uniform vec3 fog_color;
    #if (FOG == LINEAR)
        uniform float fog_start;
        uniform float fog_end;
    #else
        uniform float fog_density;
    #endif
#endif
#ifdef VERTEXSHADER
    float getFogFactor(float depth) {
#else
    float getFogFactor() {
        float depth = gl_FragCoord.z / gl_FragCoord.w;
#endif
    float fogFactor = 0.0;
    #if (FOG == LINEAR)
        fogFactor = (fog_end - depth) / (fog_end - fog_start);
    #elif (FOG == EXP)
        fogFactor = exp(-depth * fog_density);
    #elif (FOG == EXP2)
        fogFactor = exp(-depth * depth * fog_density * fog_density);
    #endif
    return clamp(fogFactor, 0.0, 1.0);
}
#ifdef VERTEXSHADER
    vec3 addFog(vec3 color, float depth) {
        #if (FOG != NONE)
            return mix(fog_color * dBlendModeFogFactor, color, getFogFactor(depth));
        #endif
        return color;
    }
#else
    vec3 addFog(vec3 color) {
        #if (FOG != NONE)
            float depth = gl_FragCoord.z / gl_FragCoord.w;
            float alt = max(0.0, length(vPositionW - sf_active.xyz) - sf_active.w);
            float veil = (1.0 - exp(-depth * 0.05)) * exp(-alt * 0.32) * 0.4 * step(0.5, sf_active.w);
            color = mix(color, sf_haze * dBlendModeFogFactor, veil);
            return mix(fog_color * dBlendModeFogFactor, color, getFogFactor());
        #endif
        return color;
    }
#endif
`;

const CLASS_ID: Readonly<Record<SurfaceDetail, number>> = { base: 0, terrain: 1, rock: 2, waxy: 3, crystal: 4, creature: 5 };

let level: ShaderDetailLevel = 1;
const registry = new Set<WeakRef<StandardMaterial>>();

/** Current level (0 Low, 1 Medium, 2 High). */
export function shaderDetail(): ShaderDetailLevel {
  return level;
}

/**
 * Install the class's chunks on a material (called by `applySurface`; idempotent). Masked /
 * hot-spot emission chunks set later by their owners keep working: they call `sfExtraEmission()`
 * when `SF_EXTRA_EMISSION` is defined.
 */
export function installDetail(m: StandardMaterial, cls: SurfaceDetail, o: { objectSpace?: boolean } = {}): void {
  const chunks = m.getShaderChunks(SHADERLANGUAGE_GLSL);
  chunks.set('litUserDeclarationPS', DECL_PS);
  chunks.set('fogPS', FOG_PS);
  if (cls !== 'base') {
    chunks.set('diffusePS', DIFFUSE_PS);
    chunks.set('normalMapPS', NORMAL_PS);
  }
  if (cls === 'crystal' || cls === 'waxy' || cls === 'terrain') chunks.set('emissivePS', EMISSIVE_PS);
  if (cls === 'creature' || cls === 'terrain') chunks.set('glossPS', GLOSS_PS);
  if (cls === 'terrain') chunks.set('specularityFactorPS', SPEC_FACTOR_PS);
  if (o.objectSpace || cls === 'creature') useObjectSpace(m);
  m.setDefine('SF_CLASS', String(CLASS_ID[cls]));
  m.setDefine('SF_DETAIL', String(level));
  if (cls === 'waxy' || cls === 'terrain') m.setDefine('SF_EXTRA_EMISSION', true);
  // Defaults: no planet (up from the origin), creature gradient scale 1.
  m.setParameter('sf_planet', [0, 0, 0, 1]);
  for (const r of registry) if (r.deref() === m) return;
  registry.add(new WeakRef(m));
}

/**
 * Detail pattern in OBJECT space (bind pose for skinned creatures; mesh-local for moving title
 * worlds), so it sticks to geometry that moves instead of swimming through it. `sf_planet` is then
 * in object space too (a planet mesh centred on its origin: centre 0).
 */
export function useObjectSpace(m: StandardMaterial): void {
  const chunks = m.getShaderChunks(SHADERLANGUAGE_GLSL);
  chunks.set('litUserDeclarationVS', OBJ_DECL_VS);
  chunks.set('litUserMainEndVS', OBJ_END_VS);
  m.setDefine('SF_OBJ', true);
}

/** Planet centre (and radius, or the creature's height scale) for a material or mesh instance. */
export function setPlanetUniform(target: { setParameter(name: string, data: number[]): void }, center: { x: number; y: number; z: number }, radius: number): void {
  target.setParameter('sf_planet', [center.x, center.y, center.z, radius]);
}

/** Quality → detail level; re-defines every registered material (shaders recompile once). */
export function setShaderDetail(l: ShaderDetailLevel): void {
  if (l === level) return;
  level = l;
  for (const r of registry) {
    const m = r.deref();
    if (!m) {
      registry.delete(r);
      continue;
    }
    m.setDefine('SF_DETAIL', String(l));
    m.update();
  }
}

/** Violet ground-haze colour (linear). */
export const HAZE_LINEAR: readonly [number, number, number] = [0.2, 0.11, 0.36];

const scratch = { sun: new Float32Array(3), key: new Float32Array(3), active: new Float32Array(4), haze: new Float32Array(HAZE_LINEAR) };

/**
 * Frame-global uniforms: light directions (unit, TOWARD the light) and the active world for the
 * ground haze (radius 0 disables it, e.g. the title scene). Cheap; call whenever they change.
 */
export function setDetailGlobals(device: GraphicsDevice, o: { sunDir: { x: number; y: number; z: number }; keyDir: { x: number; y: number; z: number }; active: { x: number; y: number; z: number; radius: number } | null }): void {
  const s = device.scope;
  scratch.sun[0] = o.sunDir.x; scratch.sun[1] = o.sunDir.y; scratch.sun[2] = o.sunDir.z;
  scratch.key[0] = o.keyDir.x; scratch.key[1] = o.keyDir.y; scratch.key[2] = o.keyDir.z;
  if (o.active) {
    scratch.active[0] = o.active.x; scratch.active[1] = o.active.y; scratch.active[2] = o.active.z; scratch.active[3] = o.active.radius;
  } else scratch.active.fill(0);
  s.resolve('sf_sunDir').setValue(scratch.sun);
  s.resolve('sf_keyDir').setValue(scratch.key);
  s.resolve('sf_active').setValue(scratch.active);
  s.resolve('sf_haze').setValue(scratch.haze);
}
