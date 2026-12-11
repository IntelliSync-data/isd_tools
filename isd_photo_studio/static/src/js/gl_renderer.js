/** @odoo-module **/

// Bộ chỉnh cơ bản chạy trên GPU (WebGL 1, một fragment shader), đủ nhanh để kéo thanh trượt realtime
// cả với ảnh lớn. Dùng chung cho xem trước và xuất file.

const VERTEX = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
    v_uv = a_pos * 0.5 + 0.5;
    gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAGMENT = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_img;
uniform vec2 u_texel;
uniform float u_exposure, u_brightness, u_contrast, u_highlights, u_shadows;
uniform float u_saturation, u_vibrance, u_temperature, u_tint;
uniform float u_sharpen, u_fade, u_vignette, u_grain, u_seed;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233)) + u_seed) * 43758.5453);
}

void main() {
    vec3 c = texture2D(u_img, v_uv).rgb;

    if (u_sharpen > 0.0) {
        vec3 blur = (texture2D(u_img, v_uv + vec2(u_texel.x, 0.0)).rgb
                   + texture2D(u_img, v_uv - vec2(u_texel.x, 0.0)).rgb
                   + texture2D(u_img, v_uv + vec2(0.0, u_texel.y)).rgb
                   + texture2D(u_img, v_uv - vec2(0.0, u_texel.y)).rgb) * 0.25;
        c += (c - blur) * u_sharpen * 1.6;
    }

    c *= exp2(u_exposure * 1.2);
    c = pow(max(c, 0.0), vec3(exp2(-u_brightness * 0.75)));

    float l = dot(c, LUMA);
    c += u_shadows * 0.3 * (1.0 - smoothstep(0.0, 0.55, l));
    c += u_highlights * 0.3 * smoothstep(0.45, 1.0, l);

    float k = u_contrast > 0.0 ? 1.0 + u_contrast * 0.9 : 1.0 + u_contrast * 0.7;
    c = (c - 0.5) * k + 0.5;

    c.r += u_temperature * 0.10;
    c.b -= u_temperature * 0.10;
    c.g -= u_tint * 0.08;

    l = dot(c, LUMA);
    c = mix(vec3(l), c, 1.0 + u_saturation);
    float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
    c = mix(vec3(l), c, 1.0 + u_vibrance * (1.0 - clamp(sat, 0.0, 1.0)) * 1.3);

    c = c * (1.0 - u_fade * 0.22) + u_fade * 0.11;

    float d = distance(v_uv, vec2(0.5)) * 1.4142;
    float v = smoothstep(0.35, 1.05, d);
    c = u_vignette >= 0.0 ? c * (1.0 - u_vignette * v * 0.75) : mix(c, vec3(1.0), -u_vignette * v * 0.6);

    if (u_grain > 0.0) {
        c += (hash(gl_FragCoord.xy) - 0.5) * u_grain * 0.16;
    }

    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

const UNIFORMS = [
    "exposure", "brightness", "contrast", "highlights", "shadows", "saturation", "vibrance",
    "temperature", "tint", "sharpen", "fade", "vignette", "grain",
];

function compile(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader));
    }
    return shader;
}

export class GLRenderer {
    /** @param {HTMLCanvasElement} canvas */
    constructor(canvas) {
        this.canvas = canvas;
        const gl = canvas.getContext("webgl", { preserveDrawingBuffer: true, premultipliedAlpha: false });
        if (!gl) {
            throw new Error("Trình duyệt không hỗ trợ WebGL.");
        }
        this.gl = gl;
        const program = gl.createProgram();
        gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
        gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            throw new Error(gl.getProgramInfoLog(program));
        }
        gl.useProgram(program);
        this.program = program;

        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(program, "a_pos");
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

        this.texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, this.texture);
        for (const [param, value] of [
            [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
            [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
            [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
            [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        ]) {
            gl.texParameteri(gl.TEXTURE_2D, param, value);
        }
        this.loc = Object.fromEntries(
            [...UNIFORMS, "texel", "seed", "img"].map((name) => [name, gl.getUniformLocation(program, "u_" + name)])
        );
        this.maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
        this.width = 0;
        this.height = 0;
    }

    /** @param {HTMLCanvasElement|ImageBitmap|HTMLImageElement} source */
    setSource(source) {
        const gl = this.gl;
        gl.bindTexture(gl.TEXTURE_2D, this.texture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        this.width = source.width;
        this.height = source.height;
    }

    /** Vẽ ảnh nguồn + thông số chỉnh ra canvas, cùng kích thước ảnh nguồn. */
    render(adjust) {
        const gl = this.gl;
        if (this.canvas.width !== this.width || this.canvas.height !== this.height) {
            this.canvas.width = this.width;
            this.canvas.height = this.height;
        }
        gl.viewport(0, 0, this.width, this.height);
        for (const name of UNIFORMS) {
            gl.uniform1f(this.loc[name], (adjust[name] || 0) / 100);
        }
        // Độ nét theo độ phân giải: ảnh lớn lấy mẫu xa hơn để xem trước và file xuất giống nhau.
        const radius = Math.max(1, Math.max(this.width, this.height) / 1600);
        gl.uniform2f(this.loc.texel, radius / this.width, radius / this.height);
        gl.uniform1f(this.loc.seed, 1.0);
        gl.uniform1i(this.loc.img, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    destroy() {
        this.gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
}
