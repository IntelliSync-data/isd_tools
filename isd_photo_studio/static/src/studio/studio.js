/** @odoo-module **/

import { Component, onMounted, onWillUnmount, useRef, useState } from "@odoo/owl";
import { registry } from "@web/core/registry";
import { useService } from "@web/core/utils/hooks";
import { debounce } from "@web/core/utils/timing";
import { beautify } from "../js/beauty";
import { detectFaces } from "../js/face";
import { GLRenderer } from "../js/gl_renderer";
import {
    ADJUST_GROUPS,
    BEAUTY_SLIDERS,
    DEFAULT_ADJUST,
    DEFAULT_BEAUTY,
    DEFAULT_TRANSFORM,
    PRESETS,
    presetAdjust,
} from "../js/presets";

const MAX_SOURCE = 4096; // cạnh dài tối đa giữ trong bộ nhớ / xuất file
const PREVIEW_SIZE = 1600; // cạnh dài ảnh xem trước
const DETECT_SIZE = 1024; // cạnh dài ảnh đưa vào nhận diện khuôn mặt
const THUMB_SIZE = 120;
const MAX_FILE_BYTES = 25 * 1024 * 1024;

function makeCanvas(w, h) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w));
    canvas.height = Math.max(1, Math.round(h));
    return canvas;
}

function scaled(source, maxSide) {
    const scale = Math.min(1, maxSide / Math.max(source.width, source.height));
    if (scale === 1 && source instanceof HTMLCanvasElement) {
        return source;
    }
    const canvas = makeCanvas(source.width * scale, source.height * scale);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
}

function applyTransform(source, { rotate, flipX, flipY }) {
    if (!rotate && !flipX && !flipY) {
        return source;
    }
    const swap = rotate % 180 !== 0;
    const canvas = makeCanvas(swap ? source.height : source.width, swap ? source.width : source.height);
    const ctx = canvas.getContext("2d");
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rotate * Math.PI) / 180);
    ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
    ctx.drawImage(source, -source.width / 2, -source.height / 2);
    return canvas;
}

function loadImage(src) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("Không đọc được ảnh"));
        img.src = src;
    });
}

function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

export class PhotoStudio extends Component {
    static template = "isd_photo_studio.Studio";
    static props = ["*"];

    setup() {
        this.notification = useService("notification");

        this.adjustGroups = ADJUST_GROUPS;
        this.beautySliders = BEAUTY_SLIDERS;
        this.presets = PRESETS;

        this.canvasRef = useRef("canvas");
        this.beforeRef = useRef("before");
        this.fileRef = useRef("file");

        this.state = useState({
            tab: "beauty",
            loaded: false,
            busy: false,
            busyText: "",
            dragging: false,
            name: "",
            preset: "none",
            adjust: { ...DEFAULT_ADJUST },
            beauty: { ...DEFAULT_BEAUTY },
            transform: { ...DEFAULT_TRANSFORM },
            compare: 100,
            faceStatus: "", // "", detecting, none, found, error
            faceCount: 0,
            thumbs: {},
            size: "",
            exportFormat: "jpeg",
        });

        // Dữ liệu ảnh không reactive (canvas lớn)
        this.original = null; // canvas ảnh gốc ≤ MAX_SOURCE
        this.previewBase = null; // ảnh gốc đã xoay, ≤ PREVIEW_SIZE
        this.previewSource = null; // previewBase sau làm đẹp
        this.faces = null; // landmarks cho transform hiện tại
        this.renderer = null;

        this.scheduleBeauty = debounce(() => this.refreshBeauty(), 120);

        onMounted(() => {
            try {
                this.renderer = new GLRenderer(this.canvasRef.el);
            } catch (error) {
                this.notification.add(error.message, { type: "danger" });
            }
        });
        onWillUnmount(() => this.renderer?.destroy());
    }

    // ------------------------------------------------------------------ getters
    get isAdjusted() {
        return Object.keys(DEFAULT_ADJUST).some((key) => this.state.adjust[key] !== DEFAULT_ADJUST[key]);
    }

    get faceLabel() {
        switch (this.state.faceStatus) {
            case "detecting":
                return "Đang tìm khuôn mặt...";
            case "found":
                return `Đã nhận diện ${this.state.faceCount} khuôn mặt`;
            case "none":
                return "Không thấy khuôn mặt, làm mịn theo màu da";
            case "error":
                return "Không tải được bộ nhận diện, làm mịn theo màu da";
            default:
                return "";
        }
    }

    // ------------------------------------------------------------------ loading
    openFilePicker() {
        this.fileRef.el.click();
    }

    async onFileChange(ev) {
        const file = ev.target.files && ev.target.files[0];
        ev.target.value = "";
        if (file) {
            await this.loadFile(file);
        }
    }

    onDragOver(ev) {
        ev.preventDefault();
        this.state.dragging = true;
    }

    onDragLeave() {
        this.state.dragging = false;
    }

    async onDrop(ev) {
        ev.preventDefault();
        this.state.dragging = false;
        const file = ev.dataTransfer?.files?.[0];
        if (file) {
            await this.loadFile(file);
        }
    }

    async loadFile(file) {
        if (!file.type.startsWith("image/")) {
            this.notification.add("Vui lòng chọn file ảnh (JPG, PNG, WEBP).", { type: "warning" });
            return;
        }
        if (file.size > MAX_FILE_BYTES) {
            this.notification.add("Ảnh tối đa 25MB.", { type: "warning" });
            return;
        }
        const url = URL.createObjectURL(file);
        try {
            const img = await loadImage(url);
            this.resetEdits();
            this.state.name = file.name.replace(/\.[^.]+$/, "");
            await this.setOriginal(img);
        } catch {
            this.notification.add("Không đọc được ảnh này.", { type: "danger" });
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    resetEdits() {
        this.state.preset = "none";
        this.state.adjust = { ...DEFAULT_ADJUST };
        this.state.beauty = { ...DEFAULT_BEAUTY };
        this.state.transform = { ...DEFAULT_TRANSFORM };
        this.state.compare = 100;
    }

    async setOriginal(img) {
        this.original = scaled(img, MAX_SOURCE);
        this.state.size = `${this.original.width} × ${this.original.height}`;
        this.state.loaded = true;
        await this.rebuildBase();
    }

    /** Dựng lại ảnh xem trước sau khi đổi ảnh hoặc xoay/lật. */
    async rebuildBase() {
        this.previewBase = scaled(applyTransform(this.original, this.state.transform), PREVIEW_SIZE);
        this.faces = null;
        this.state.faceStatus = "";
        const before = this.beforeRef.el;
        if (before) {
            before.width = this.previewBase.width;
            before.height = this.previewBase.height;
            before.getContext("2d").drawImage(this.previewBase, 0, 0);
        }
        this.buildThumbs();
        await this.refreshBeauty();
    }

    buildThumbs() {
        const small = scaled(this.previewBase, THUMB_SIZE);
        const canvas = makeCanvas(small.width, small.height);
        let renderer;
        try {
            renderer = new GLRenderer(canvas);
        } catch {
            return;
        }
        renderer.setSource(small);
        const thumbs = {};
        for (const preset of PRESETS) {
            renderer.render(presetAdjust(preset.key));
            thumbs[preset.key] = canvas.toDataURL("image/jpeg", 0.8);
        }
        renderer.destroy();
        this.state.thumbs = thumbs;
    }

    // ------------------------------------------------------------------ pipeline
    async ensureFaces() {
        if (this.faces) {
            return this.faces;
        }
        this.state.faceStatus = "detecting";
        try {
            this.faces = await detectFaces(scaled(this.previewBase, DETECT_SIZE));
            this.state.faceStatus = this.faces.length ? "found" : "none";
            this.state.faceCount = this.faces.length;
        } catch (error) {
            console.warn("isd_photo_studio: face detection failed", error);
            this.faces = [];
            this.state.faceStatus = "error";
        }
        return this.faces;
    }

    async refreshBeauty() {
        if (!this.previewBase) {
            return;
        }
        if (this.state.beauty.enabled) {
            const faces = await this.ensureFaces();
            this.previewSource = beautify(this.previewBase, faces, this.state.beauty);
        } else {
            this.previewSource = this.previewBase;
        }
        this.renderer?.setSource(this.previewSource);
        this.draw();
    }

    draw() {
        if (this.renderer && this.previewSource) {
            this.renderer.render(this.state.adjust);
        }
    }

    // ------------------------------------------------------------------ handlers
    setTab(tab) {
        this.state.tab = tab;
    }

    async toggleBeauty() {
        this.state.beauty.enabled = !this.state.beauty.enabled;
        await this.withBusy("Đang làm đẹp...", () => this.refreshBeauty());
    }

    onBeautySlider(key, ev) {
        this.state.beauty[key] = Number(ev.target.value);
        if (this.state.beauty.enabled) {
            this.scheduleBeauty();
        }
    }

    onAdjust(key, ev) {
        this.state.adjust[key] = Number(ev.target.value);
        this.draw();
    }

    resetSlider(key) {
        this.state.adjust[key] = presetAdjust(this.state.preset)[key];
        this.draw();
    }

    applyPreset(key) {
        this.state.preset = key;
        this.state.adjust = presetAdjust(key);
        this.draw();
    }

    resetAdjust() {
        this.applyPreset("none");
    }

    async rotate(delta) {
        const t = this.state.transform;
        t.rotate = (((t.rotate + delta) % 360) + 360) % 360;
        await this.rebuildBase();
    }

    async flip(axis) {
        this.state.transform[axis] = !this.state.transform[axis];
        await this.rebuildBase();
    }

    onCompare(ev) {
        this.state.compare = Number(ev.target.value);
    }

    onNameInput(ev) {
        this.state.name = ev.target.value;
    }

    async withBusy(text, fn) {
        this.state.busy = true;
        this.state.busyText = text;
        // Nhường một frame để overlay kịp hiện trước khi CPU bận
        await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
        try {
            return await fn();
        } finally {
            this.state.busy = false;
        }
    }

    // ------------------------------------------------------------------ export
    /** Render ảnh kết quả ở độ phân giải đầy đủ. */
    async renderFull() {
        let full = applyTransform(this.original, this.state.transform);
        if (this.state.beauty.enabled) {
            full = beautify(full, await this.ensureFaces(), this.state.beauty);
        }
        const canvas = makeCanvas(full.width, full.height);
        const renderer = new GLRenderer(canvas);
        try {
            if (Math.max(full.width, full.height) > renderer.maxSize) {
                full = scaled(full, renderer.maxSize);
            }
            renderer.setSource(full);
            renderer.render(this.state.adjust);
            // Chép sang canvas 2D để giải phóng context WebGL ngay
            const out = makeCanvas(canvas.width, canvas.height);
            out.getContext("2d").drawImage(canvas, 0, 0);
            return out;
        } finally {
            renderer.destroy();
        }
    }

    async onDownload() {
        await this.withBusy("Đang xuất ảnh...", async () => {
            const png = this.state.exportFormat === "png";
            const blob = await canvasToBlob(await this.renderFull(), png ? "image/png" : "image/jpeg", 0.92);
            const link = document.createElement("a");
            link.href = URL.createObjectURL(blob);
            link.download = `${(this.state.name || "anh").trim()}${png ? ".png" : ".jpg"}`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 2000);
        });
    }

    async onCopy() {
        await this.withBusy("Đang sao chép...", async () => {
            try {
                const blob = await canvasToBlob(await this.renderFull(), "image/png");
                await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
                this.notification.add("Đã sao chép ảnh.", { type: "success" });
            } catch {
                this.notification.add("Trình duyệt không cho sao chép ảnh, hãy dùng Tải về.", { type: "warning" });
            }
        });
    }

    newImage() {
        this.original = null;
        this.previewBase = this.previewSource = this.faces = null;
        this.resetEdits();
        this.state.name = "";
        this.state.loaded = false;
        this.state.thumbs = {};
    }
}

registry.category("actions").add("isd_photo_studio.studio", PhotoStudio);
