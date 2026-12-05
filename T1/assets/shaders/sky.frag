in vec3 vDirection;
uniform float uTime;
out vec4 fragColor;

float hash(vec2 point) {
  return fract(sin(dot(point, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 point) {
  vec2 cell = floor(point);
  vec2 fraction = fract(point);
  fraction = fraction * fraction * (3.0 - 2.0 * fraction);
  return mix(
    mix(hash(cell), hash(cell + vec2(1, 0)), fraction.x),
    mix(hash(cell + vec2(0, 1)), hash(cell + vec2(1, 1)), fraction.x),
    fraction.y
  );
}

void main() {
  vec3 direction = normalize(vDirection);
  float altitude = max(direction.y, 0.0);
  vec2 clouds = direction.xz / (altitude + .23) * 3.0 + vec2(uTime * .025, uTime * .018);
  float density = noise(clouds) * .57 + noise(clouds * 2.0) * .28 + noise(clouds * 4.0) * .15;
  float cloud = smoothstep(.48, .73, density) * smoothstep(0.0, .13, altitude);
  vec3 celestialDirection = normalize(vec3(-.57, .53, .63));
  float bodyDistance = length(direction - celestialDirection);

  #ifdef NIGHT
    vec3 color = mix(vec3(.045, .075, .14), vec3(.007, .015, .04), sqrt(altitude));
    color += vec3(.30, .42, .63) * exp(-19.0 * bodyDistance);
    color += vec3(.72, .81, .88) * (1.0 - smoothstep(.041, .045, bodyDistance));
    vec2 stars = vec2(atan(direction.z, direction.x), asin(clamp(direction.y, -1.0, 1.0))) * 93.0;
    float seed = hash(floor(stars));
    float star = smoothstep(.986, .999, seed) * (1.0 - smoothstep(.035, .2, length(fract(stars) - .5)));
    color += star * (.55 + .45 * sin(uTime * 2.0 + seed * 90.0)) * smoothstep(.03, .18, altitude);
    color = mix(color, vec3(.045, .064, .105), cloud * .8);
  #else
    vec3 color = mix(vec3(.59, .71, .77), vec3(.10, .33, .60), sqrt(altitude));
    color += vec3(.62, .40, .19) * exp(-9.0 * bodyDistance);
    color += vec3(1.0, .8, .42) * (1.0 - smoothstep(.038, .045, bodyDistance));
    color = mix(color, vec3(.85, .90, .92), cloud * .91);
  #endif

  fragColor = linearToOutputTexel(vec4(color, 1.0));
}
