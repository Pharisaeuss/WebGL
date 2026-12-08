'use strict';

let gl;                         // The webgl context.
let surface;                    // A surface model
let shProgram;                  // A shader program
let spaceball;                  // A TrackballRotator object
let lightAngle = 0.0;           // Angle for circular light motion

let diffuseTexture;
let specularTexture;
let normalTexture;

// Texture scaling state (Variant 1 = odd -> scaling around user-specified (u, v) pivot)
let uPivot = 0.5;
let vPivot = 0.5;
let texScale = 2.0;

// Buffers for the 3D pivot point marker on the surface
let markerVertexBuffer;
let markerIndexBuffer;

function deg2rad(angle) {
    return angle * Math.PI / 180;
}

function wrap01(val) {
    return ((val % 1.0) + 1.0) % 1.0;
}

// Multiply a 4x4 column-major matrix by a 3D point [x, y, z]
function transformPoint(m, p) {
    let x = p[0], y = p[1], z = p[2];
    return [
        m[0] * x + m[4] * y + m[8]  * z + m[12],
        m[1] * x + m[5] * y + m[9]  * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14]
    ];
}

// Extract upper-left 3x3 normal matrix from 4x4 ModelView matrix
function extractNormalMatrix(m) {
    return new Float32Array([
        m[0], m[1], m[2],
        m[4], m[5], m[6],
        m[8], m[9], m[10]
    ]);
}

// Constructor
function ShaderProgram(name, program) {
    this.name = name;
    this.prog = program;

    this.iAttribVertex = -1;
    this.iAttribNormal = -1;
    this.iAttribTangent = -1;
    this.iAttribTexCoord = -1;

    this.iModelViewProjectionMatrix = -1;
    this.iModelViewMatrix = -1;
    this.iNormalMatrix = -1;
    this.iLightPosition = -1;

    this.iDiffuseMap = -1;
    this.iSpecularMap = -1;
    this.iNormalMap = -1;

    this.iTexPivot = -1;
    this.iTexScale = -1;
    this.iIsMarker = -1;

    this.Use = function() {
        gl.useProgram(this.prog);
    };
}

function initMarkerBuffers() {
    markerVertexBuffer = gl.createBuffer();
    markerIndexBuffer = gl.createBuffer();

    const indices = new Uint16Array([
        0, 2, 4,  0, 4, 3,  0, 3, 5,  0, 5, 2,
        1, 4, 2,  1, 3, 4,  1, 5, 3,  1, 2, 5
    ]);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, markerIndexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
}

function drawPivotMarker() {
    const t = uPivot * 2.0 * Math.PI;
    const v = vPivot * 2.0 * Math.PI;
    const c = surface.evaluateSurface(t, v);
    const r = 0.025;

    const verts = new Float32Array([
        c[0],     c[1] + r, c[2],
        c[0],     c[1] - r, c[2],
        c[0] + r, c[1],     c[2],
        c[0] - r, c[1],     c[2],
        c[0],     c[1],     c[2] + r,
        c[0],     c[1],     c[2] - r
    ]);

    gl.uniform1f(shProgram.iIsMarker, 1.0);

    gl.bindBuffer(gl.ARRAY_BUFFER, markerVertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(shProgram.iAttribVertex, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(shProgram.iAttribVertex);

    // Disable unused attributes while drawing marker
    gl.disableVertexAttribArray(shProgram.iAttribNormal);
    gl.disableVertexAttribArray(shProgram.iAttribTangent);
    gl.disableVertexAttribArray(shProgram.iAttribTexCoord);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, markerIndexBuffer);
    gl.drawElements(gl.TRIANGLES, 24, gl.UNSIGNED_SHORT, 0);

    gl.uniform1f(shProgram.iIsMarker, 0.0);
}

function draw() {
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    let projection = m4.perspective(Math.PI / 8, 1, 8, 12);
    let modelView = spaceball.getViewMatrix();

    let rotateToPointZero = m4.axisRotation([0.707, 0.707, 0], 0.7);
    let translateToPointZero = m4.translation(0, 0, -10);

    let matAccum0 = m4.multiply(rotateToPointZero, modelView);
    let matAccum1 = m4.multiply(translateToPointZero, matAccum0);

    let modelViewProjection = m4.multiply(projection, matAccum1);
    let normalMatrix = extractNormalMatrix(matAccum1);

    gl.uniformMatrix4fv(shProgram.iModelViewProjectionMatrix, false, modelViewProjection);
    gl.uniformMatrix4fv(shProgram.iModelViewMatrix, false, matAccum1);
    gl.uniformMatrix3fv(shProgram.iNormalMatrix, false, normalMatrix);

    /* Rotating light source around the surface */
    let lightRadius = 2.5;
    let lightWorld = [
        lightRadius * Math.cos(lightAngle),
        1.0,
        lightRadius * Math.sin(lightAngle)
    ];
    let lightEye = transformPoint(matAccum1, lightWorld);
    gl.uniform3fv(shProgram.iLightPosition, lightEye);

    /* Texture scaling uniforms */
    gl.uniform2f(shProgram.iTexPivot, uPivot, vPivot);
    gl.uniform1f(shProgram.iTexScale, texScale);
    gl.uniform1f(shProgram.iIsMarker, 0.0);

    /* Bind Diffuse, Specular, and Normal textures */
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, diffuseTexture);
    gl.uniform1i(shProgram.iDiffuseMap, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, specularTexture);
    gl.uniform1i(shProgram.iSpecularMap, 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, normalTexture);
    gl.uniform1i(shProgram.iNormalMap, 2);

    surface.Draw();
    drawPivotMarker();
}

function animate() {
    lightAngle += 0.02;
    draw();
    requestAnimationFrame(animate);
}

function updateUIReadout() {
    const uPivotEl = document.getElementById("u-pivot-val");
    const vPivotEl = document.getElementById("v-pivot-val");
    const scaleEl  = document.getElementById("scale-val");
    const scaleSlider = document.getElementById("scale-slider");

    if (uPivotEl) uPivotEl.textContent = uPivot.toFixed(2);
    if (vPivotEl) vPivotEl.textContent = vPivot.toFixed(2);
    if (scaleEl)  scaleEl.textContent  = texScale.toFixed(2);
    if (scaleSlider) scaleSlider.value = texScale;
}

function updateTexScale() {
    const scaleSlider = document.getElementById("scale-slider");
    if (scaleSlider) {
        texScale = parseFloat(scaleSlider.value);
        updateUIReadout();
    }
}

function updateSurface() {
    let uSlider = document.getElementById("u-slider");
    let vSlider = document.getElementById("v-slider");

    let uSteps = uSlider ? parseInt(uSlider.value, 10) : 40;
    let vSteps = vSlider ? parseInt(vSlider.value, 10) : 40;

    let uVal = document.getElementById("u-val");
    let vVal = document.getElementById("v-val");
    if (uVal) uVal.textContent = uSteps;
    if (vVal) vVal.textContent = vSteps;

    surface.CreateSurfaceData(uSteps, vSteps);
}

function handleKeyDown(e) {
    const uvStep = 0.025;
    const scaleStep = 0.15;
    let handled = true;

    switch (e.code) {
        case "KeyA":
            uPivot = wrap01(uPivot - uvStep);
            break;
        case "KeyD":
            uPivot = wrap01(uPivot + uvStep);
            break;
        case "KeyW":
            vPivot = wrap01(vPivot + uvStep);
            break;
        case "KeyS":
            vPivot = wrap01(vPivot - uvStep);
            break;
        case "KeyQ":
        case "Minus":
            texScale = Math.max(0.2, +(texScale - scaleStep).toFixed(2));
            break;
        case "KeyE":
        case "Equal":
            texScale = Math.min(6.0, +(texScale + scaleStep).toFixed(2));
            break;
        default:
            handled = false;
    }

    if (handled) {
        e.preventDefault();
        updateUIReadout();
    }
}

function initGL() {
    let prog = createProgram(gl, vertexShaderSource, fragmentShaderSource);

    shProgram = new ShaderProgram('TexturedPhongScale', prog);
    shProgram.Use();

    shProgram.iAttribVertex              = gl.getAttribLocation(prog, "vertex");
    shProgram.iAttribNormal              = gl.getAttribLocation(prog, "normal");
    shProgram.iAttribTangent             = gl.getAttribLocation(prog, "tangent");
    shProgram.iAttribTexCoord            = gl.getAttribLocation(prog, "texCoord");
    shProgram.iModelViewProjectionMatrix = gl.getUniformLocation(prog, "ModelViewProjectionMatrix");
    shProgram.iModelViewMatrix           = gl.getUniformLocation(prog, "ModelViewMatrix");
    shProgram.iNormalMatrix              = gl.getUniformLocation(prog, "NormalMatrix");
    shProgram.iLightPosition             = gl.getUniformLocation(prog, "lightPosition");
    shProgram.iDiffuseMap                = gl.getUniformLocation(prog, "uDiffuseMap");
    shProgram.iSpecularMap               = gl.getUniformLocation(prog, "uSpecularMap");
    shProgram.iNormalMap                 = gl.getUniformLocation(prog, "uNormalMap");
    shProgram.iTexPivot                  = gl.getUniformLocation(prog, "uTexPivot");
    shProgram.iTexScale                  = gl.getUniformLocation(prog, "uTexScale");
    shProgram.iIsMarker                  = gl.getUniformLocation(prog, "uIsMarker");

    diffuseTexture  = LoadTexture('./textures/diffuse.png',  [180, 180, 180, 255]);
    specularTexture = LoadTexture('./textures/specular.png', [255, 255, 255, 255]);
    normalTexture   = LoadTexture('./textures/normal.png',   [128, 128, 255, 255]);

    initMarkerBuffers();

    surface = new Model('Virich Cyclic Surface');
    updateSurface();
    updateUIReadout();

    gl.enable(gl.DEPTH_TEST);
}

function createProgram(gl, vShader, fShader) {
    let vsh = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vsh, vShader);
    gl.compileShader(vsh);
    if (!gl.getShaderParameter(vsh, gl.COMPILE_STATUS)) {
        throw new Error("Error in vertex shader:  " + gl.getShaderInfoLog(vsh));
    }
    let fsh = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fsh, fShader);
    gl.compileShader(fsh);
    if (!gl.getShaderParameter(fsh, gl.COMPILE_STATUS)) {
        throw new Error("Error in fragment shader:  " + gl.getShaderInfoLog(fsh));
    }
    let prog = gl.createProgram();
    gl.attachShader(prog, vsh);
    gl.attachShader(prog, fsh);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error("Link error in program:  " + gl.getProgramInfoLog(prog));
    }
    return prog;
}

function init() {
    let canvas;
    try {
        canvas = document.getElementById("webglcanvas");
        gl = canvas.getContext("webgl");
        if (!gl) {
            throw "Browser does not support WebGL";
        }
    }
    catch (e) {
        document.getElementById("canvas-holder").innerHTML =
            "<p>Sorry, could not get a WebGL graphics context.</p>";
        return;
    }
    try {
        initGL();
    }
    catch (e) {
        document.getElementById("canvas-holder").innerHTML =
            "<p>Sorry, could not initialize the WebGL graphics context: " + e + "</p>";
        return;
    }

    window.addEventListener("keydown", handleKeyDown);
    spaceball = new TrackballRotator(canvas, draw, 0);
    animate();
}