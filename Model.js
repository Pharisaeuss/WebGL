function deg2rad(angle) {
    return angle * Math.PI / 180;
}

function subVec3(a, b) {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function crossVec3(a, b) {
    return [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0]
    ];
}

function lengthVec3(v) {
    return Math.hypot(v[0], v[1], v[2]);
}

function normalizeVec3(v) {
    let len = lengthVec3(v);
    if (len > 1e-8) {
        return [v[0] / len, v[1] / len, v[2] / len];
    }
    return [1, 0, 0];
}

function Vertex(p, uv) {
    this.p = p;
    this.uv = uv;
    this.normal = [0, 0, 0];
    this.tangent = [0, 0, 0];
    this.triangles = [];
}

function Triangle(v0, v1, v2) {
    this.v0 = v0;
    this.v1 = v1;
    this.v2 = v2;
    this.normal = [0, 0, 0];
    this.tangent = [0, 0, 0];
    this.area = 0;
}

// Model Constructor function
function Model(name) {
    this.name = name;
    this.iVertexBuffer = gl.createBuffer();
    this.iNormalBuffer = gl.createBuffer();
    this.iTangentBuffer = gl.createBuffer();
    this.iTexCoordBuffer = gl.createBuffer();
    this.iIndexBuffer = gl.createBuffer();
    this.count = 0;

    // Parametric equations for the Virich Cyclic Surface (from PA#1)
    this.evaluateSurface = function(t, v) {
        const a = 1.5;
        const b = 3.0;
        const c = 2.0;
        const d = 4.0;

        const p = (d * d) - (c * c); // d^2 - c^2

        const sinV = Math.sin(v);
        const cosV = Math.cos(v);

        // f(v) formula
        const fv = (a * b) / Math.sqrt((a * a * sinV * sinV) + (b * b * cosV * cosV));

        const cosT = Math.cos(t);
        const sinT = Math.sin(t);

        // Common multiplier term for x and y
        const termXY = 0.5 * (fv * (1.0 + cosT) + p * ((1.0 - cosT) / fv));

        const x = termXY * cosV;
        const y = termXY * sinV;
        const z = 0.5 * (fv - (p / fv)) * sinT;

        // Scale down factor
        const scale = 0.2;

        return [x * scale, y * scale, z * scale];
    };

    this.BufferData = function(vertices, normals, tangents, texCoords, indices) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iNormalBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, normals, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iTangentBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, tangents, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iTexCoordBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, texCoords, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iIndexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

        this.count = indices.length;
    };

    this.Draw = function() {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.vertexAttribPointer(shProgram.iAttribVertex, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(shProgram.iAttribVertex);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iNormalBuffer);
        gl.vertexAttribPointer(shProgram.iAttribNormal, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(shProgram.iAttribNormal);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iTangentBuffer);
        gl.vertexAttribPointer(shProgram.iAttribTangent, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(shProgram.iAttribTangent);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iTexCoordBuffer);
        gl.vertexAttribPointer(shProgram.iAttribTexCoord, 2, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(shProgram.iAttribTexCoord);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iIndexBuffer);
        gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    };

    // Generates indexed triangle mesh, Area-Weighted Normals, Tangents, and UVs
    this.CreateSurfaceData = function(uSteps = 40, vSteps = 40) {
        let vertices = [];
        let triangles = [];

        const tMin = 0.0;
        const tMax = 2.0 * Math.PI;
        const vMin = 0.0;
        const vMax = 2.0 * Math.PI;

        const uTile = 2.0;
        const vTile = 2.0;

        let rowStride = uSteps + 1;

        // 1. Evaluate vertices and UVs over (u, v) = (t, v) grid
        for (let j = 0; j <= vSteps; j++) {
            const vFrac = j / vSteps;
            const v = vMin + vFrac * (vMax - vMin);
            for (let i = 0; i <= uSteps; i++) {
                const uFrac = i / uSteps;
                const t = tMin + uFrac * (tMax - tMin);
                const pt = this.evaluateSurface(t, v);
                vertices.push(new Vertex(pt, [uFrac * uTile, vFrac * vTile]));
            }
        }

        // 2. Create triangles for each grid cell
        for (let j = 0; j < vSteps; j++) {
            for (let i = 0; i < uSteps; i++) {
                let v0ind = (j + 1) * rowStride + i;
                let v1ind = j * rowStride + (i + 1);
                let v2ind = (j + 1) * rowStride + (i + 1);
                let v3ind = j * rowStride + i;

                let trian1 = new Triangle(v0ind, v1ind, v2ind);
                let trianInd1 = triangles.length;
                triangles.push(trian1);
                vertices[v0ind].triangles.push(trianInd1);
                vertices[v1ind].triangles.push(trianInd1);
                vertices[v2ind].triangles.push(trianInd1);

                let trian2 = new Triangle(v0ind, v3ind, v1ind);
                let trianInd2 = triangles.length;
                triangles.push(trian2);
                vertices[v0ind].triangles.push(trianInd2);
                vertices[v3ind].triangles.push(trianInd2);
                vertices[v1ind].triangles.push(trianInd2);
            }
        }

        // 3. Compute facet normal, area, and UV-aligned tangent for every triangle
        for (let i = 0; i < triangles.length; i++) {
            let t = triangles[i];
            let p0 = vertices[t.v0].p;
            let p1 = vertices[t.v1].p;
            let p2 = vertices[t.v2].p;

            let uv0 = vertices[t.v0].uv;
            let uv1 = vertices[t.v1].uv;
            let uv2 = vertices[t.v2].uv;

            let e1 = subVec3(p1, p0);
            let e2 = subVec3(p2, p0);
            let cp = crossVec3(e1, e2);

            t.area = 0.5 * lengthVec3(cp);
            t.normal = normalizeVec3(cp);

            let du1 = uv1[0] - uv0[0];
            let dv1 = uv1[1] - uv0[1];
            let du2 = uv2[0] - uv0[0];
            let dv2 = uv2[1] - uv0[1];

            let denom = du1 * dv2 - du2 * dv1;
            if (Math.abs(denom) > 1e-8) {
                let r = 1.0 / denom;
                let tx = (dv2 * e1[0] - dv1 * e2[0]) * r;
                let ty = (dv2 * e1[1] - dv1 * e2[1]) * r;
                let tz = (dv2 * e1[2] - dv1 * e2[2]) * r;
                t.tangent = normalizeVec3([tx, ty, tz]);
            } else {
                t.tangent = normalizeVec3(e1);
            }
        }

        // 4. Sum area-weighted facet normals and tangents for each vertex
        let accumNormals = [];
        let accumTangents = [];
        for (let i = 0; i < vertices.length; i++) {
            let v = vertices[i];
            let nx = 0, ny = 0, nz = 0;
            let tx = 0, ty = 0, tz = 0;

            for (let k = 0; k < v.triangles.length; k++) {
                let t = triangles[v.triangles[k]];
                nx += t.normal[0] * t.area;
                ny += t.normal[1] * t.area;
                nz += t.normal[2] * t.area;

                tx += t.tangent[0] * t.area;
                ty += t.tangent[1] * t.area;
                tz += t.tangent[2] * t.area;
            }
            accumNormals.push([nx, ny, nz]);
            accumTangents.push([tx, ty, tz]);
        }

        // Stitch periodic boundaries (t = 0 == 2*PI and v = 0 == 2*PI) so normals & tangents are seamless
        for (let j = 0; j <= vSteps; j++) {
            let leftIdx = j * rowStride + 0;
            let rightIdx = j * rowStride + uSteps;

            let snx = accumNormals[leftIdx][0] + accumNormals[rightIdx][0];
            let sny = accumNormals[leftIdx][1] + accumNormals[rightIdx][1];
            let snz = accumNormals[leftIdx][2] + accumNormals[rightIdx][2];
            accumNormals[leftIdx] = [snx, sny, snz];
            accumNormals[rightIdx] = [snx, sny, snz];

            let stx = accumTangents[leftIdx][0] + accumTangents[rightIdx][0];
            let sty = accumTangents[leftIdx][1] + accumTangents[rightIdx][1];
            let stz = accumTangents[leftIdx][2] + accumTangents[rightIdx][2];
            accumTangents[leftIdx] = [stx, sty, stz];
            accumTangents[rightIdx] = [stx, sty, stz];
        }

        for (let i = 0; i <= uSteps; i++) {
            let bottomIdx = 0 * rowStride + i;
            let topIdx = vSteps * rowStride + i;

            let snx = accumNormals[bottomIdx][0] + accumNormals[topIdx][0];
            let sny = accumNormals[bottomIdx][1] + accumNormals[topIdx][1];
            let snz = accumNormals[bottomIdx][2] + accumNormals[topIdx][2];
            accumNormals[bottomIdx] = [snx, sny, snz];
            accumNormals[topIdx] = [snx, sny, snz];

            let stx = accumTangents[bottomIdx][0] + accumTangents[topIdx][0];
            let sty = accumTangents[bottomIdx][1] + accumTangents[topIdx][1];
            let stz = accumTangents[bottomIdx][2] + accumTangents[topIdx][2];
            accumTangents[bottomIdx] = [stx, sty, stz];
            accumTangents[topIdx] = [stx, sty, stz];
        }

        for (let i = 0; i < vertices.length; i++) {
            vertices[i].normal = normalizeVec3(accumNormals[i]);
            vertices[i].tangent = normalizeVec3(accumTangents[i]);
        }

        // 5. Pack into typed arrays and upload to VBOs
        let verticesF32 = new Float32Array(vertices.length * 3);
        let normalsF32 = new Float32Array(vertices.length * 3);
        let tangentsF32 = new Float32Array(vertices.length * 3);
        let texCoordsF32 = new Float32Array(vertices.length * 2);

        for (let i = 0; i < vertices.length; i++) {
            verticesF32[i * 3 + 0] = vertices[i].p[0];
            verticesF32[i * 3 + 1] = vertices[i].p[1];
            verticesF32[i * 3 + 2] = vertices[i].p[2];

            normalsF32[i * 3 + 0] = vertices[i].normal[0];
            normalsF32[i * 3 + 1] = vertices[i].normal[1];
            normalsF32[i * 3 + 2] = vertices[i].normal[2];

            tangentsF32[i * 3 + 0] = vertices[i].tangent[0];
            tangentsF32[i * 3 + 1] = vertices[i].tangent[1];
            tangentsF32[i * 3 + 2] = vertices[i].tangent[2];

            texCoordsF32[i * 2 + 0] = vertices[i].uv[0];
            texCoordsF32[i * 2 + 1] = vertices[i].uv[1];
        }

        let indicesU16 = new Uint16Array(triangles.length * 3);
        for (let i = 0; i < triangles.length; i++) {
            indicesU16[i * 3 + 0] = triangles[i].v0;
            indicesU16[i * 3 + 1] = triangles[i].v1;
            indicesU16[i * 3 + 2] = triangles[i].v2;
        }

        this.BufferData(verticesF32, normalsF32, tangentsF32, texCoordsF32, indicesU16);
    };
}