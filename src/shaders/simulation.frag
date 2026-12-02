#version 300 es

precision highp float;

in vec2 vUV;

uniform sampler2D uState;

uniform vec2 uTexelSize;
uniform vec2 uCellSize;

uniform float uDt;

uniform float uGravity;
uniform float uDepth;
uniform float uDamping;

uniform float uPointerActive;
uniform vec2 uPointer;
uniform vec2 uPointerVelocity;
uniform float uPointerRadius;
uniform float uStirStrength;

out vec4 outState;


void main() {
    vec4 state = texture(uState, vUV);

    float h = state.r;
    vec2 velocity = state.gb;

    vec4 left = texture(uState, vUV - vec2(uTexelSize.x, 0.0));
    vec4 right = texture(uState, vUV + vec2(uTexelSize.x, 0.0));
    vec4 down  = texture(uState, vUV - vec2(0.0, uTexelSize.y));
    vec4 up    = texture(uState, vUV + vec2(0.0, uTexelSize.y));

    float dhdx = (right.r - left.r) / (2.0 * uCellSize.x);
    float dhdy = (up.r - down.r) / (2.0 * uCellSize.y);

    vec2 newVelocity = velocity;
    newVelocity.x -= uGravity * dhdx * uDt;
    newVelocity.y -= uGravity * dhdy * uDt;


    if (uPointerActive > 0.5) {
        vec2 delta = (vUV - uPointer) * vec2(uCellSize.x / uTexelSize.x, uCellSize.y / uTexelSize.y);

        float distanceToPointer = length(delta);

        float influence = exp(-pow(distanceToPointer / uPointerRadius, 2.0) * 2.0);

        vec2 pointerVelocity = uPointerVelocity * vec2(uCellSize.x / uTexelSize.x, uCellSize.y / uTexelSize.y);

        newVelocity += pointerVelocity * uStirStrength * influence * uDt;
    }

    newVelocity *= exp(-uDamping * uDt);


    float dvdx = (right.g - left.g) / (2.0 * uCellSize.x);
    float dvdy = (up.b - down.b) / (2.0 * uCellSize.y);

    float divergence = dvdx + dvdy;

    float d2hdx2 = (right.r - 2.0 * h + left.r) / (uCellSize.x * uCellSize.x);
    float d2hdy2 = (up.r - 2.0 * h + down.r) / (uCellSize.y * uCellSize.x);

    float laplacian = d2hdx2 + d2hdy2;

    float newDivergence = divergence - uGravity * uDt * laplacian;

    float newHeight = h - uDepth * newDivergence * uDt;


    outState = vec4(newHeight, newVelocity.x, newVelocity.y, 1.0);
}