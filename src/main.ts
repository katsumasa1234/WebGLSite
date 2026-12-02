import vertexShaderSource from "./shaders/vertex.vert?raw";
import fragmentShaderSource from "./shaders/fragment.frag?raw";
import simulationShaderSource from "./shaders/simulation.frag?raw";


window.addEventListener("DOMContentLoaded", () => {
    const canvas = document.querySelector<HTMLCanvasElement>("#canvas")!;
    const gl = canvas.getContext("webgl2");

    if (!gl) {
        alert("WebGL2 not supported");
        return;
    }


    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);

    const floatColorBuffer = gl.getExtension("EXT_color_buffer_float");

    if (!floatColorBuffer) {
        throw new Error("EXT_color_buffer_float is not supported");
    }



    function createShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
        const shader = gl.createShader(type)!;

        gl.shaderSource(shader, source);
        gl.compileShader(shader);

        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            const error = gl.getShaderInfoLog(shader);
            gl.deleteShader(shader);
            throw new Error(`Shader compilation failed:\n${error}`);
        }

        return shader;
    }



    function createProgram(gl: WebGL2RenderingContext, vertexSource: string, fragmentSource: string): WebGLProgram {
        const vertexShader = createShader(gl, gl.VERTEX_SHADER, vertexSource);
        const fragmentShader = createShader(gl, gl.FRAGMENT_SHADER, fragmentSource);

        const program = gl.createProgram()!;

        gl.attachShader(program, vertexShader);
        gl.attachShader(program, fragmentShader);

        gl.linkProgram(program);

        gl.deleteShader(vertexShader);
        gl.deleteShader(fragmentShader);

        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            const error = gl.getProgramInfoLog(program);
            gl.deleteProgram(program);

            throw new Error(`Program linking failed:\n${error}`);
        }

        return program;
    }

    const renderProgram = createProgram(gl, vertexShaderSource, fragmentShaderSource);
    const simulationProgram = createProgram(gl, vertexShaderSource, simulationShaderSource);



    const renderUniforms = {
        time: gl.getUniformLocation(renderProgram, "uTime"),
        resolution: gl.getUniformLocation(renderProgram, "uResolution"),
        waterState: gl.getUniformLocation(renderProgram, "uWaterState"),
        simulationCellSize: gl.getUniformLocation(renderProgram, "uSimulationCellSize"),
        simulationHeightScale: gl.getUniformLocation(renderProgram, "uSimulationHeightScale")
    };

    const simulationUniforms = {
        state: gl.getUniformLocation(simulationProgram, "uState"),

        texelSize: gl.getUniformLocation(simulationProgram, "uTexelSize"),
        cellSize: gl.getUniformLocation(simulationProgram, "uCellSize"),

        dt: gl.getUniformLocation(simulationProgram, "uDt"),

        gravity: gl.getUniformLocation(simulationProgram, "uGravity"),
        depth: gl.getUniformLocation(simulationProgram, "uDepth"),
        damping: gl.getUniformLocation(simulationProgram, "uDamping"),

        pointerActive: gl.getUniformLocation(simulationProgram, "uPointerActive"),
        pointer: gl.getUniformLocation(simulationProgram, "uPointer"),
        pointerVelocity: gl.getUniformLocation(simulationProgram, "uPointerVelocity"),
        pointerRadius: gl.getUniformLocation(simulationProgram, "uPointerRadius"),
        stirStrength: gl.getUniformLocation(simulationProgram, "uStirStrength"),
    }



    let SIM_WIDTH = 256;
    let SIM_HEIGHT = 256;
    const SIM_SCALE = 0.5

    type SimulationBuffer = { texture: WebGLTexture; framebuffer: WebGLFramebuffer };

    function createSimulationBuffer(width: number, height: number): SimulationBuffer {
        const texture = gl?.createTexture()!;
        gl?.bindTexture(gl.TEXTURE_2D, texture);

        gl?.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl?.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl?.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl?.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

        gl?.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);

        const framebuffer = gl?.createFramebuffer()!;

        gl?.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);

        gl?.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);

        gl?.drawBuffers([gl.COLOR_ATTACHMENT0]);

        const status = gl?.checkFramebufferStatus(gl.FRAMEBUFFER);

        if (status !== gl?.FRAMEBUFFER_COMPLETE) {
            throw new Error(`Framebuffer is incomplete: ${status?.toString(16)}`);
        }

        return { texture, framebuffer };
    }

    let buffers: SimulationBuffer[] = [createSimulationBuffer(SIM_WIDTH, SIM_HEIGHT), createSimulationBuffer(SIM_WIDTH, SIM_HEIGHT)];

    let currentBufferIndex = 0;


    function clearSimulationBuffers() {
        gl?.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl?.clearColor(0, 0, 0, 1);

        for (const buffer of buffers) {
            gl?.bindFramebuffer(gl.FRAMEBUFFER, buffer.framebuffer);
            gl?.viewport(0, 0, SIM_WIDTH, SIM_HEIGHT);
            gl?.clear(gl.COLOR_BUFFER_BIT);
        }

        gl?.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    clearSimulationBuffers();



    const SIMULATION_SCALE = 1;
    const FIXED_DT = 1.0 / (1920.0 * SIMULATION_SCALE);
    const gravity = 1.0;
    const depth = 0.5;
    const damping = 0.8;

    gl.useProgram(simulationProgram);

    gl.uniform1f(simulationUniforms.gravity, gravity);
    gl.uniform1f(simulationUniforms.depth, depth);
    gl.uniform1f(simulationUniforms.damping, damping);

    gl.uniform1f(simulationUniforms.pointerActive, 0.0);
    gl.uniform2f(simulationUniforms.pointer, 0.5, 0.5);
    gl.uniform2f(simulationUniforms.pointerVelocity, 0.0, 0.0);
    gl.uniform1f(simulationUniforms.pointerRadius, 0.05);
    gl.uniform1f(simulationUniforms.stirStrength, 0.0);



    let pointerActive = false;

    let pointerX = 0.5;
    let pointerY = 0.5;

    let pointerVelocityX = 0.0;
    let pointerVelocityY = 0.0;

    let previousPointerX = 0.5;
    let previousPointerY = 0.5;
    let previousPointerTime = 0;

    function updatePointerPosition(event: PointerEvent) {
        const rect = canvas.getBoundingClientRect();

        if (rect.width <= 0 || rect.height <= 0) return;

        const x = (event.clientX - rect.left) / rect.width;
        const y = 1.0 - (event.clientY - rect.top) / rect.height;

        pointerX = x;
        pointerY = y;

        const currentTime = event.timeStamp;

        if (previousPointerTime > 0) {
            const elapsed = (currentTime - previousPointerTime) * 0.001;

            if (elapsed > 0.001) {
                pointerVelocityX = (x - previousPointerX) / elapsed;
                pointerVelocityY = (y - previousPointerY) / elapsed;

                const speed = Math.hypot(pointerVelocityX, pointerVelocityY);
                const maxSpeed = 3.0;

                if (speed > maxSpeed) {
                    const scale = maxSpeed / speed;

                    pointerVelocityX *= scale;
                    pointerVelocityY *= scale;
                }
            }
        }

        previousPointerX = x;
        previousPointerY = y;
        previousPointerTime = currentTime;
    }

    canvas.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;

        pointerActive = true;

        pointerVelocityX = 0.0;
        pointerVelocityY = 0.0;

        previousPointerTime = 0;

        updatePointerPosition(event);

        canvas.setPointerCapture(event.pointerId);
    });

    canvas.addEventListener("pointermove", (event) => {
        updatePointerPosition(event);
    });

    function releasePointer(event: PointerEvent) {
        pointerActive = false;
        pointerVelocityX = 0.0;
        pointerVelocityY = 0.0;
        previousPointerTime = 0.0;
    }

    canvas.addEventListener("pointerup", releasePointer);
    canvas.addEventListener("pointercancel", releasePointer);



    function resize() {
        const dpr = window.devicePixelRatio || 1;

        const width = Math.floor(canvas.clientWidth * dpr);
        const height = Math.floor(canvas.clientHeight * dpr);

        if (canvas.width !== width || canvas. height !== height) {
            canvas.width = width;
            canvas.height = height;
        }


        if (SIM_WIDTH !== Math.max(Math.floor(canvas.width * SIM_SCALE), 1) || SIM_HEIGHT !== Math.max(Math.floor(canvas.height * SIM_SCALE), 1)) {
            SIM_WIDTH = Math.max(Math.floor(canvas.width * SIM_SCALE), 1);
            SIM_HEIGHT = Math.max(Math.floor(canvas.height * SIM_SCALE), 1);

            for (const buffer of buffers) {
                gl?.deleteFramebuffer(buffer.framebuffer);
                gl?.deleteTexture(buffer.texture);
            }

            buffers = [createSimulationBuffer(SIM_WIDTH, SIM_HEIGHT), createSimulationBuffer(SIM_WIDTH, SIM_HEIGHT)];
            currentBufferIndex = 0;
            clearSimulationBuffers();
        }

        gl?.viewport(0, 0, canvas.width, canvas.height);
    }

    window.addEventListener("resize", resize);
    resize();




    function simulate(dt: number) {
        const readBuffer = buffers[currentBufferIndex];
        const writeBuffer = buffers[1 - currentBufferIndex];

        gl?.bindFramebuffer(gl.FRAMEBUFFER, writeBuffer.framebuffer);

        gl?.viewport(0, 0, SIM_WIDTH, SIM_HEIGHT);
        gl?.useProgram(simulationProgram);

        gl?.activeTexture(gl.TEXTURE0);
        gl?.bindTexture(gl.TEXTURE_2D, readBuffer.texture);
        gl?.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl?.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

        gl?.uniform1i(simulationUniforms.state, 0);
        gl?.uniform1f(simulationUniforms.dt, dt);

        gl?.uniform1f(simulationUniforms.pointerActive, pointerActive ? 1.0 : 0.0);
        gl?.uniform2f(simulationUniforms.pointer, pointerX, pointerY);
        gl?.uniform2f(simulationUniforms.pointerVelocity, pointerVelocityX, pointerVelocityY);
        gl?.uniform1f(simulationUniforms.pointerRadius, 0.08);
        gl?.uniform1f(simulationUniforms.stirStrength, 2.0);
        gl?.uniform2f(simulationUniforms.texelSize, 1.0 / SIM_WIDTH, 1.0 / SIM_HEIGHT);

        const aspect = canvas.width / Math.max(canvas.height, 1);

        gl?.uniform2f(simulationUniforms.cellSize, aspect / SIM_WIDTH, 1.0 / SIM_HEIGHT);

        gl?.drawArrays(gl.TRIANGLES, 0, 3);

        currentBufferIndex = 1 - currentBufferIndex;
    }




    function render(time: number) {
        gl?.bindFramebuffer(gl.FRAMEBUFFER, null);

        gl?.viewport(0, 0, canvas.width, canvas.height);

        gl?.useProgram(renderProgram);

        gl?.uniform1f(renderUniforms.time, time);

        gl?.uniform2f(renderUniforms.resolution, canvas.width, canvas.height);

        const aspect = canvas.width / Math.max(canvas.height, 1);

        gl?.uniform2f(renderUniforms.simulationCellSize, aspect / SIM_WIDTH, 1.0 / SIM_HEIGHT);

        gl?.uniform1f(renderUniforms.simulationHeightScale, 10.0);

        gl?.activeTexture(gl.TEXTURE1);
        const stateTexture = buffers[currentBufferIndex].texture;
        gl?.bindTexture(gl.TEXTURE_2D, stateTexture);
        gl?.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl?.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

        if (renderUniforms.waterState !== null) {
            gl?.uniform1i(renderUniforms.waterState, 1);
        }

        gl?.drawArrays(gl.TRIANGLES, 0, 3);
    }



    let previousTime = 0;
    let accumulator = 0;

    function frame(timestamp: number) {
        resize();

        const time = timestamp * 0.001;

        if (previousTime === 0) {
            previousTime = timestamp;
        }

        let frameDt = (timestamp - previousTime) * 0.001;
        previousTime = timestamp;

        frameDt = Math.min(frameDt, 0.05);

        const pointerVelocityDecay = Math.exp(-12 * frameDt);
        pointerVelocityX *= pointerVelocityDecay;
        pointerVelocityY *= pointerVelocityDecay;

        accumulator += frameDt;

        let steps = 0;
        const MAX_STEPS = Math.max(Math.floor(96 * SIMULATION_SCALE), 12);

        while (accumulator >= FIXED_DT && steps < MAX_STEPS) {
            simulate(FIXED_DT);
            accumulator -= FIXED_DT;
            steps++;
        }

        if (steps == MAX_STEPS) {
            accumulator = 0;
        }

        render(time);
        requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
});