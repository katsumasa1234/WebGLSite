#version 300 es

precision highp float;

in vec2 vUV;

uniform float uTime;
uniform vec2 uResolution;
uniform sampler2D uWaterState;
uniform vec2 uSimulationCellSize;
uniform float uSimulationHeightScale;

out vec4 outColor;


vec3 mod289(vec3 x) {
    return x -  floor(x * (1.0 / 289.0)) * 289.0;
}

vec2 mod289(vec2 x) {
    return x - floor(x * (1.0 / 289.0)) * 289.0;
}

vec3 permute(vec3 x) {
    return mod289(((x * 34.0) + 1.0) * x);
}

float simplexNoise(vec2 v) {
    const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);

    vec2 i = floor(v + dot(v, C.yy));
    vec2 x0 = v - i + dot(i, C.xx);

    vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);

    vec4 x12 = x0.xyxy + C.xxzz;
    x12.xy -= i1;

    i = mod289(i);

    vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));

    vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);

    m = m * m;
    m = m * m;

    vec3 x = 2.0 * fract(p * C.www) - 1.0;
    vec3 h = abs(x) - 0.5;
    vec3 ox = floor(x + 0.5);
    vec3 a0 = x - ox;

    m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);

    vec3 g;
    g.x = a0.x * x0.x + h.x * x0.y;
    g.y = a0.y * x12.x + h.y * x12.y;
    g.z = a0.z * x12.z + h.z * x12.w;

    return 130.0 * dot(m, g);
}

float simplexNoise(vec2 p, float frequency, float time, vec2 velocity) {
    vec2 pos = p * frequency + velocity * time;
    return simplexNoise(pos);
}


vec2 rotate2D(vec2 p, float angle) {
    float c = cos(angle);
    float s = sin(angle);

    return mat2(c, -s, s, c) * p;
}


float fbm(vec2 p, float time) {
    float value = 0.0;

    float f1 = 1.0;
    float f2 = 2.0;
    float f3 = 4.0;
    float f4 = 8.0;
    float a1 = 0.5;
    float a2 = 0.25;
    float a3 = 0.125;
    float a4 = 0.0625;
    vec2 v1 = vec2(0.1, 0.2);
    vec2 v2 = vec2(-0.3, 0.3);
    vec2 v3 = vec2(-0.5, -0.9);
    vec2 v4 = vec2(0.3, -0.1);
    float r1 = 0.0;
    float r2 = 0.5;
    float r3 = 1.2;
    float r4 = 2.1;

    value += simplexNoise(rotate2D(p, r1), f1, time, v1) * a1;
    value += simplexNoise(rotate2D(p, r2), f2, time, v2) * a2;
    value += simplexNoise(rotate2D(p, r3), f3, time, v3) * a3;
    value += simplexNoise(rotate2D(p, r4), f4, time, v4) * a4;

    return value;
}


float getSimulationHeight(vec2 uv) {
    return texture(uWaterState, uv).r;
}


vec3 getSkyColor(vec3 direction) {
    float height = clamp(direction.z, 0.0, 1.0);

    vec3 horizonColor = vec3(0.8, 0.85, 0.9);
    vec3 zenithColor = vec3(0.15, 0.35, 0.65);

    float t = pow(height, 0.5);

    return mix(horizonColor, zenithColor, t);
}


void main() {
    vec2 uv = vUV * 1.0;
    float time = uTime * 1.0;
    
    vec3 light = normalize(vec3(-0.4, 0.6, 1.0));
    vec3 view = normalize(vec3(0.0, 0.0, 1.0));

    vec3 lightColor = vec3(1.0);

    float heightScale = 0.1;

    float depth = 5.0;
    vec3 absorption = vec3(1.5, 0.2, 0.1);
    vec3 transmittance = exp(-absorption * depth);
    vec3 underwaterColor = vec3(0.1, 0.4, 1.0);



    uv.x *= uResolution.x / uResolution.y;

    float eps = 0.001;

    float noise = fbm(uv, time);
    float noiseLeft = fbm(uv - vec2(eps, 0.0), time);
    float noiseRight = fbm(uv + vec2(eps, 0.0), time);
    float noiseDown = fbm(uv - vec2(0.0, eps), time);
    float noiseUp = fbm(uv + vec2(0.0, eps), time);

    float simHeight = getSimulationHeight(vUV);
    float simLeft = getSimulationHeight(vUV - vec2(uSimulationCellSize.x / (uResolution.x / uResolution.y), 0.0));
    float simRight = getSimulationHeight(vUV + vec2(uSimulationCellSize.x / (uResolution.x / uResolution.y), 0.0));
    float simDown = getSimulationHeight(vUV - vec2(0.0, uSimulationCellSize.y));
    float simUp = getSimulationHeight(vUV + vec2(0.0, uSimulationCellSize.y));

    float noiseDx = (noiseRight - noiseLeft) / (2.0 * eps);
    float noiseDy = (noiseUp - noiseDown) / (2.0 * eps);

    float simDx = (simRight - simLeft) / (2.0 * uSimulationCellSize.x);
    float simDy = (simUp - simDown) / (2.0 * uSimulationCellSize.y);

    float slopeX = noiseDx * heightScale + simDx * uSimulationHeightScale;
    float slopeY = noiseDy * heightScale + simDy * uSimulationHeightScale;

    vec3 normal = normalize(vec3(-slopeX, -slopeY, 1.0));

    float diffuse = max(dot(normal, light), 0.0);
    float specular = pow(max(dot(reflect(-light, normal), view), 0.0), 64.0);
    float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(normal, view), 0.0), 5.0);

    vec3 specularColor = lightColor * specular;
    vec3 reflectionColor = getSkyColor(reflect(-view, normal));
    vec3 transmittedColor = underwaterColor * (1.0 - transmittance);
    transmittedColor *= 0.5 + 0.5 * diffuse;

    vec3 surfaceColor = mix(transmittedColor, reflectionColor, fresnel);
    surfaceColor += specularColor;

    outColor = vec4(surfaceColor, 1.0);

    /*vec4 state = texture(uWaterState, vUV);

    float height = abs(state.r);
    float speed = length(state.gb);

    outColor = vec4(
        clamp(height * 10.0, 0.0, 1.0),
        clamp(speed * 10.0, 0.0, 1.0),
        0.0,
        1.0
    );*/

    /*vec4 state = texture(uWaterState, vUV);

    float height = abs(state.r);
    float speed = length(state.gb);

    outColor = vec4(
        clamp(height * 1000.0, 0.0, 1.0),
        clamp(speed * 1000.0, 0.0, 1.0),
        0.0,
        1.0
    );*/
}