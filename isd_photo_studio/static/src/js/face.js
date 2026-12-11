/** @odoo-module **/

// Tìm khuôn mặt bằng MediaPipe Face Landmarker. Thư viện, wasm và model đều nằm trong module
// (static/lib/mediapipe) và chạy trong trình duyệt: không gọi dịch vụ ngoài, không tốn phí.

const BASE = "/isd_photo_studio/static/lib/mediapipe";

let landmarkerPromise = null;

export function loadLandmarker() {
    if (!landmarkerPromise) {
        landmarkerPromise = (async () => {
            const url = `${BASE}/vision_bundle.js`;
            const vision = await import(url);
            const fileset = await vision.FilesetResolver.forVisionTasks(`${BASE}/wasm`);
            return vision.FaceLandmarker.createFromOptions(fileset, {
                baseOptions: { modelAssetPath: `${BASE}/face_landmarker.task`, delegate: "CPU" },
                runningMode: "IMAGE",
                numFaces: 6,
                minFaceDetectionConfidence: 0.4,
                minFacePresenceConfidence: 0.4,
            });
        })().catch((error) => {
            landmarkerPromise = null;
            throw error;
        });
    }
    return landmarkerPromise;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @returns {Promise<Array<Array<{x:number,y:number}>>>} toạ độ chuẩn hoá [0..1], mỗi mặt 478 điểm
 */
export async function detectFaces(canvas) {
    const landmarker = await loadLandmarker();
    const result = landmarker.detect(canvas);
    return (result.faceLandmarks || []).map((points) => points.map(({ x, y }) => ({ x, y })));
}
