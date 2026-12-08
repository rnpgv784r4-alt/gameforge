// A compact lit shader that exposes the same hook points and variable names as three's
// MeshStandardMaterial, so the adapter's onBeforeCompile patches compile in a real GLSL context.
// Lighting is a stand-in (Lambert + hemisphere + simple GGX-ish spec), NOT three's PBR.
export const MINI_STANDARD = {
  vertex: `#include <common>
#include <fog_pars_vertex>
varying vec3 vNormal;
varying vec3 vViewPosition;
#ifdef USE_COLOR
attribute vec3 color;
varying vec3 vColor;
#endif
void main() {
  #ifdef USE_COLOR
  vColor = color;
  #endif
  #include <beginnormal_vertex>
  vNormal = normalize(normalMatrix * objectNormal);
  #include <begin_vertex>
  vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
  vViewPosition = -mvPosition.xyz;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
  fragment: `#include <common>
#include <fog_pars_fragment>
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float roughness;
uniform vec3 sunDirection;
uniform vec3 sunColor;
uniform vec3 skyColor;
uniform vec3 groundColor;
varying vec3 vNormal;
varying vec3 vViewPosition;
#ifdef USE_COLOR
varying vec3 vColor;
#endif
void main() {
  vec4 diffuseColor = vec4(diffuse, 1.0);
  #include <color_fragment>
  vec3 totalEmissiveRadiance = emissive;
  #include <emissivemap_fragment>
  vec3 n = normalize(vNormal);
  vec3 l = normalize(sunDirection);
  vec3 vdir = normalize(vViewPosition);
  float ndl = max(dot(n, l), 0.0);
  vec3 h = normalize(l + vdir);
  float a = roughness * roughness;
  float d = a * a / (3.14159 * pow(dot(n, h) * dot(n, h) * (a * a - 1.0) + 1.0, 2.0));
  vec3 hemi = mix(groundColor, skyColor, n.y * 0.5 + 0.5);
  vec3 outgoing = diffuseColor.rgb * (sunColor * ndl + hemi) + sunColor * ndl * d * 0.04 + totalEmissiveRadiance;
  gl_FragColor = vec4(outgoing, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
};
