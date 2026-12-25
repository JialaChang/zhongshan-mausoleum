import * as THREE from "three";

/* Height fog for every built-in material: the haze is densest in the valleys and thins with height, so ridges
 * stand out of it one behind another instead of the whole view greying evenly. Between clear and fully fogged
 * the colour leans a little blue (aerial perspective); fully fogged it is the fog colour, which the sky dome
 * takes at the horizon. Patches three's fog chunks once, before any material compiles. */

/** Height (world y) at which the density is the scene fog's own, and the height over which it falls by e. */
const BASE = 30,
  SCALE = 150;

let installed = false;
export function installHeightFog() {
  if (installed) return;
  installed = true;
  const C = THREE.ShaderChunk as Record<string, string>;
  C.fog_pars_vertex = "#ifdef USE_FOG\n varying float vFogDepth; varying float vFogY;\n#endif";
  // World height from the view-space position: w = R^T (mv - t), whatever the model or instance matrix was.
  C.fog_vertex = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogY = (transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz)).y;
#endif`;
  C.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying float vFogY;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`;
  // The density exp(-(y - BASE) / SCALE), averaged along the ray from the eye to the fragment.
  C.fog_fragment = `#ifdef USE_FOG
  float fogA = cameraPosition.y - ${BASE.toFixed(1)}, fogB = vFogY - ${BASE.toFixed(1)}, fogD = fogB - fogA;
  float fogEa = exp(-fogA / ${SCALE.toFixed(1)}), fogEb = exp(-fogB / ${SCALE.toFixed(1)});
  float fogH = clamp(abs(fogD) > 1.0 ? ${SCALE.toFixed(1)} * (fogEa - fogEb) / fogD : fogEa, 0.05, 6.0);
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth * fogH);
  #else
    float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  vec3 fogTint = mix(fogColor, fogColor * vec3(0.84, 0.92, 1.04), 4.0 * fogFactor * (1.0 - fogFactor));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogTint, fogFactor);
#endif`;
}
