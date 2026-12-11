/** @odoo-module **/

// Làm đẹp 1 chạm, chạy CPU trên trình duyệt, không AI tạo sinh:
//   1. Mask da = màu da (YCbCr, học từ chính khuôn mặt nếu tìm thấy) ∪ vùng mặt, trừ mắt/mày/môi
//   2. Mịn da = Fast Guided Filter (He & Sun 2015): tính ở ảnh nhỏ ≤ LOW_SIZE rồi nội suy lên ảnh
//      gốc, nên ảnh 4K vẫn nhanh và ít RAM. Bộ lọc giữ cạnh: mụn/lỗ chân lông mịn đi, đường nét giữ.
//   3. Trả lại một phần chi tiết nhỏ để da không bị "nhựa"
//   4. Sáng da, hồng hào trong mask; tăng nét + sáng nhẹ vùng mắt

export const LOW_SIZE = 1024;

// Chỉ số điểm MediaPipe Face Mesh
export const FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377,
    152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
export const LEFT_EYE = [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466];
export const RIGHT_EYE = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
export const LEFT_BROW = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276];
export const RIGHT_BROW = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46];
export const LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];

// ---------------------------------------------------------------- helpers

/** Box blur tách hai chiều, trung bình đúng ở mép ảnh. O(N), không phụ thuộc bán kính. */
export function boxBlur(src, w, h, r, out = new Float32Array(w * h), tmp = new Float32Array(w * h)) {
    r = Math.max(0, Math.round(r));
    if (r === 0) {
        out.set(src);
        return out;
    }
    for (let y = 0; y < h; y++) {
        const row = y * w;
        let sum = 0;
        let count = 0;
        for (let x = 0; x <= Math.min(r, w - 1); x++) {
            sum += src[row + x];
            count++;
        }
        for (let x = 0; x < w; x++) {
            tmp[row + x] = sum / count;
            const add = x + r + 1;
            const sub = x - r;
            if (add < w) {
                sum += src[row + add];
                count++;
            }
            if (sub >= 0) {
                sum -= src[row + sub];
                count--;
            }
        }
    }
    for (let x = 0; x < w; x++) {
        let sum = 0;
        let count = 0;
        for (let y = 0; y <= Math.min(r, h - 1); y++) {
            sum += tmp[y * w + x];
            count++;
        }
        for (let y = 0; y < h; y++) {
            out[y * w + x] = sum / count;
            const add = y + r + 1;
            const sub = y - r;
            if (add < h) {
                sum += tmp[add * w + x];
                count++;
            }
            if (sub >= 0) {
                sum -= tmp[sub * w + x];
                count--;
            }
        }
    }
    return out;
}

/** Hệ số A, B của guided filter tự dẫn (I = p) cho một kênh, ở độ phân giải thấp. */
export function guidedCoefficients(I, w, h, r, eps) {
    const n = w * h;
    const tmp = new Float32Array(n);
    const meanI = boxBlur(I, w, h, r, new Float32Array(n), tmp);
    const sq = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        sq[i] = I[i] * I[i];
    }
    const meanII = boxBlur(sq, w, h, r, new Float32Array(n), tmp);
    const a = sq; // dùng lại bộ nhớ
    const b = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const variance = Math.max(0, meanII[i] - meanI[i] * meanI[i]);
        a[i] = variance / (variance + eps);
        b[i] = meanI[i] - a[i] * meanI[i];
    }
    return { A: boxBlur(a, w, h, r, meanI, tmp), B: boxBlur(b, w, h, r, meanII, tmp) };
}

function rgbToCbCr(r, g, b) {
    return [128 - 0.168736 * r - 0.331264 * g + 0.5 * b, 128 + 0.5 * r - 0.418688 * g - 0.081312 * b];
}

function polygon(points, indexes, w, h) {
    return indexes.map((i) => [points[i].x * w, points[i].y * h]);
}

function fillPolygons(ctx, polygons, grow = 0) {
    for (const poly of polygons) {
        ctx.beginPath();
        poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.fill();
        if (grow > 0) {
            ctx.lineWidth = grow * 2;
            ctx.lineJoin = "round";
            ctx.stroke();
        }
    }
}

/** Vẽ đa giác lên canvas w×h rồi trả về Float32Array [0..1]. */
function rasterize(w, h, polygons, grow = 0) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = ctx.strokeStyle = "#fff";
    fillPolygons(ctx, polygons, grow);
    const data = ctx.getImageData(0, 0, w, h).data;
    const out = new Float32Array(w * h);
    for (let i = 0; i < out.length; i++) {
        out[i] = data[i * 4] / 255;
    }
    return out;
}

function faceWidth(points, w) {
    let min = 1;
    let max = 0;
    for (const i of FACE_OVAL) {
        min = Math.min(min, points[i].x);
        max = Math.max(max, points[i].x);
    }
    return (max - min) * w;
}

// ---------------------------------------------------------------- masks

/**
 * Mask da ở độ phân giải thấp.
 * @param {ImageData} low
 * @param {Array} faces landmarks chuẩn hoá
 * @returns {{skin: Float32Array, eyes: Float32Array, radius: number}}
 */
export function buildMasks(low, faces) {
    const { width: w, height: h, data } = low;
    const n = w * h;
    const cb = new Float32Array(n);
    const cr = new Float32Array(n);
    const lum = new Float32Array(n);
    for (let i = 0, p = 0; i < n; i++, p += 4) {
        const [b, r] = rgbToCbCr(data[p], data[p + 1], data[p + 2]);
        cb[i] = b;
        cr[i] = r;
        lum[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    }

    let faceMask = null;
    let featureMask = null;
    let eyes = new Float32Array(n);
    let radius = Math.max(2, Math.round(Math.max(w, h) * 0.012));
    // Mặc định: vùng màu da phổ biến (Chai & Ngan) — dùng khi không thấy mặt
    let stats = { cb: 108, cr: 150, sdCb: 11, sdCr: 10 };

    if (faces.length) {
        const ovals = faces.map((pts) => polygon(pts, FACE_OVAL, w, h));
        const features = faces.flatMap((pts) => [LEFT_EYE, RIGHT_EYE, LEFT_BROW, RIGHT_BROW, LIPS]
            .map((idx) => polygon(pts, idx, w, h)));
        const eyePolys = faces.flatMap((pts) => [LEFT_EYE, RIGHT_EYE].map((idx) => polygon(pts, idx, w, h)));
        const maxFace = Math.max(...faces.map((pts) => faceWidth(pts, w)));
        const grow = Math.max(1, maxFace * 0.012);
        faceMask = rasterize(w, h, ovals);
        featureMask = rasterize(w, h, features, grow);
        eyes = rasterize(w, h, eyePolys, grow * 1.5);
        radius = Math.max(2, Math.min(28, Math.round(maxFace * 0.035)));

        // Học màu da từ chính khuôn mặt (trong oval, ngoài mắt/môi, bỏ vùng quá tối/cháy sáng)
        let sum = 0, sCb = 0, sCr = 0, qCb = 0, qCr = 0;
        for (let i = 0; i < n; i++) {
            if (faceMask[i] > 0.5 && featureMask[i] < 0.5 && lum[i] > 35 && lum[i] < 245) {
                sum++;
                sCb += cb[i];
                sCr += cr[i];
                qCb += cb[i] * cb[i];
                qCr += cr[i] * cr[i];
            }
        }
        if (sum > 50) {
            const mCb = sCb / sum;
            const mCr = sCr / sum;
            stats = {
                cb: mCb,
                cr: mCr,
                sdCb: Math.max(4, Math.sqrt(Math.max(0, qCb / sum - mCb * mCb))),
                sdCr: Math.max(4, Math.sqrt(Math.max(0, qCr / sum - mCr * mCr))),
            };
        }
        featureMask = boxBlur(featureMask, w, h, Math.max(1, grow));
        eyes = boxBlur(eyes, w, h, Math.max(1, grow));
        faceMask = boxBlur(faceMask, w, h, Math.max(1, Math.round(radius * 0.6)));
    }

    const skin = new Float32Array(n);
    const tol = 2.6;
    for (let i = 0; i < n; i++) {
        const dCb = (cb[i] - stats.cb) / (stats.sdCb * tol);
        const dCr = (cr[i] - stats.cr) / (stats.sdCr * tol);
        let p = Math.exp(-0.5 * (dCb * dCb + dCr * dCr) * 4);
        // Bỏ vùng quá tối (tóc, nền tối) và trắng cháy
        p *= Math.min(1, Math.max(0, (lum[i] - 25) / 30)) * Math.min(1, Math.max(0, (252 - lum[i]) / 12));
        if (faceMask) {
            // Trong mặt: dễ dãi hơn với màu (vùng bóng, má ửng đỏ vẫn được làm mịn)
            p = Math.max(p, faceMask[i] * Math.min(1, p * 3 + 0.35));
            p *= 1 - featureMask[i];
        }
        skin[i] = p;
    }
    return { skin: boxBlur(skin, w, h, Math.max(1, Math.round(radius / 2))), eyes, radius };
}

// ---------------------------------------------------------------- main

/**
 * @param {HTMLCanvasElement} source ảnh đã xoay/lật, kích thước bất kỳ
 * @param {Array} faces landmarks chuẩn hoá (có thể rỗng)
 * @param {{smooth:number, whiten:number, rosy:number, eyes:number}} opts 0..100
 * @returns {HTMLCanvasElement} canvas mới cùng kích thước
 */
export function beautify(source, faces, opts) {
    const W = source.width;
    const H = source.height;
    const scale = Math.min(1, LOW_SIZE / Math.max(W, H));
    const w = Math.max(1, Math.round(W * scale));
    const h = Math.max(1, Math.round(H * scale));

    const lowCanvas = document.createElement("canvas");
    lowCanvas.width = w;
    lowCanvas.height = h;
    const lowCtx = lowCanvas.getContext("2d", { willReadFrequently: true });
    lowCtx.imageSmoothingQuality = "high";
    lowCtx.drawImage(source, 0, 0, w, h);
    const low = lowCtx.getImageData(0, 0, w, h);

    const { skin, eyes, radius } = buildMasks(low, faces);

    const s = opts.smooth / 100;
    const eps = 0.0006 + 0.009 * s * s;
    const coeffs = [0, 1, 2].map((c) => {
        const I = new Float32Array(w * h);
        for (let i = 0; i < I.length; i++) {
            I[i] = low.data[i * 4 + c] / 255;
        }
        return guidedCoefficients(I, w, h, radius, eps);
    });

    const out = document.createElement("canvas");
    out.width = W;
    out.height = H;
    const ctx = out.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(source, 0, 0);
    const img = ctx.getImageData(0, 0, W, H);
    const src = new Uint8ClampedArray(img.data); // bản gốc để tính chi tiết lân cận
    const dst = img.data;

    // Bảng nội suy song tuyến từ lưới thấp lên lưới gốc
    const xs0 = new Int32Array(W), xs1 = new Int32Array(W), fxs = new Float32Array(W);
    for (let x = 0; x < W; x++) {
        const gx = Math.min(w - 1, Math.max(0, (x + 0.5) * scale - 0.5));
        xs0[x] = Math.floor(gx);
        xs1[x] = Math.min(w - 1, xs0[x] + 1);
        fxs[x] = gx - xs0[x];
    }
    const sample = (arr, r0, r1, fy, x) => {
        const a = arr[r0 + xs0[x]], b = arr[r0 + xs1[x]], c = arr[r1 + xs0[x]], d = arr[r1 + xs1[x]];
        const fx = fxs[x];
        return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
    };

    const smoothAmt = Math.min(1, s * 1.15);
    const detailKeep = 0.45 - 0.25 * s;
    const whiten = opts.whiten / 100;
    const rosy = opts.rosy / 100;
    const eyeAmt = opts.eyes / 100;
    const ch = [0, 0, 0];

    for (let y = 0; y < H; y++) {
        const gy = Math.min(h - 1, Math.max(0, (y + 0.5) * scale - 0.5));
        const y0 = Math.floor(gy);
        const r0 = y0 * w;
        const r1 = Math.min(h - 1, y0 + 1) * w;
        const fy = gy - y0;
        const up = Math.max(0, y - 1) * W;
        const down = Math.min(H - 1, y + 1) * W;
        const row = y * W;
        for (let x = 0; x < W; x++) {
            const m = sample(skin, r0, r1, fy, x);
            const e = eyeAmt > 0 ? sample(eyes, r0, r1, fy, x) : 0;
            if (m < 0.004 && e < 0.004) {
                continue;
            }
            const p = (row + x) * 4;
            const left = (row + Math.max(0, x - 1)) * 4;
            const right = (row + Math.min(W - 1, x + 1)) * 4;
            const top = (up + x) * 4;
            const bottom = (down + x) * 4;
            for (let c = 0; c < 3; c++) {
                const I = src[p + c] / 255;
                const detail = I - (src[left + c] + src[right + c] + src[top + c] + src[bottom + c]) / 1020;
                const q = sample(coeffs[c].A, r0, r1, fy, x) * I + sample(coeffs[c].B, r0, r1, fy, x) + detail * detailKeep;
                let v = I + (q - I) * m * smoothAmt;
                // Mắt: tăng nét + sáng nhẹ
                v += e * eyeAmt * (detail * 1.8 + 0.025);
                ch[c] = v;
            }
            if (m > 0.004) {
                // Sáng da: đường cong nâng trung - tối, giữ vùng sáng
                const k = m * whiten;
                for (let c = 0; c < 3; c++) {
                    ch[c] = ch[c] + k * 0.22 * ch[c] * (1 - ch[c]) * 2;
                }
                // Hồng hào: ấm hồng nhẹ
                const rk = m * rosy;
                ch[0] += rk * 0.035;
                ch[1] -= rk * 0.012;
                ch[2] += rk * 0.006;
            }
            dst[p] = ch[0] * 255;
            dst[p + 1] = ch[1] * 255;
            dst[p + 2] = ch[2] * 255;
        }
    }
    ctx.putImageData(img, 0, 0);
    return out;
}
