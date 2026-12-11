/** @odoo-module **/

import { registry } from "@web/core/registry";

/** Tạo một ảnh "chân dung" giả bằng canvas rồi thả vào input file. */
function makePortraitFile() {
    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 360;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#6d8fb3";
    ctx.fillRect(0, 0, 480, 360);
    ctx.fillStyle = "#e0ac8a";
    ctx.beginPath();
    ctx.ellipse(240, 180, 90, 120, 0, 0, Math.PI * 2);
    ctx.fill();
    // Đốm "mụn" để làm mịn
    ctx.fillStyle = "#b5694f";
    for (let i = 0; i < 40; i++) {
        ctx.fillRect(180 + ((i * 37) % 120), 120 + ((i * 53) % 130), 3, 3);
    }
    return new Promise((resolve) =>
        canvas.toBlob((blob) => resolve(new File([blob], "Tour ảnh.png", { type: "image/png" })), "image/png")
    );
}

/** Input file bị ẩn nên phải chọn bằng :not(:visible). */
const uploadStep = {
    content: "Thả ảnh vào",
    trigger: "#isd_ps_file:not(:visible)",
    async run() {
        const input = document.querySelector("#isd_ps_file");
        const transfer = new DataTransfer();
        transfer.items.add(await makePortraitFile());
        input.files = transfer.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
    },
};

registry.category("web_tour.tours").add("isd_photo_studio_mobile_tour", {
    steps: () => [
        {
            content: "Studio mở với màn hình chọn ảnh",
            trigger: ".o_isd_ps .o_isd_ps_upload",
        },
        uploadStep,
        {
            content: "Ảnh chiếm gần hết bề ngang, công cụ nằm dưới ảnh và không tràn màn hình",
            trigger: ".o_isd_ps_tab.active:contains(Làm đẹp)",
            run() {
                const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
                const image = rect(".o_isd_ps_after");
                const panel = rect(".o_isd_ps_panel");
                if (image.width < window.innerWidth * 0.8) {
                    throw new Error(`Ảnh xem trước quá nhỏ: ${image.width}px / ${window.innerWidth}px`);
                }
                if (panel.top < image.bottom || panel.bottom > window.innerHeight + 1) {
                    throw new Error(`Bảng công cụ sai chỗ: ${panel.top} - ${panel.bottom}`);
                }
            },
        },
        {
            content: "Bộ lọc bấm được",
            trigger: ".o_isd_ps_tab:contains(Bộ lọc)",
            run: "click",
        },
        {
            trigger: ".o_isd_ps_preset",
        },
    ],
});

registry.category("web_tour.tours").add("isd_photo_studio_tour", {
    steps: () => [
        {
            content: "Studio mở với màn hình chọn ảnh",
            trigger: ".o_isd_ps .o_isd_ps_upload",
        },
        uploadStep,
        {
            content: "Ảnh hiện lên, có tab Làm đẹp",
            trigger: ".o_isd_ps_tab.active:contains(Làm đẹp)",
        },
        {
            content: "Bấm làm đẹp 1 chạm",
            trigger: ".o_isd_ps_beauty_btn:contains(Làm đẹp 1 chạm)",
            run: "click",
        },
        {
            content: "Đã làm đẹp xong",
            trigger: ".o_isd_ps_beauty_btn.btn-success:not(:disabled)",
            timeout: 60000,
        },
        {
            content: "Sang tab Bộ lọc",
            trigger: ".o_isd_ps_tab:contains(Bộ lọc)",
            run: "click",
        },
        {
            content: "Chọn Đen trắng",
            trigger: ".o_isd_ps_preset:contains(Đen trắng)",
            run: "click",
        },
        {
            content: "Sang tab Chỉnh, thanh bão hoà = -100",
            trigger: ".o_isd_ps_tab:contains(Chỉnh)",
            run: "click",
        },
        {
            trigger: "input[data-key='saturation']",
            run() {
                const value = document.querySelector("input[data-key='saturation']").value;
                if (value !== "-100") {
                    throw new Error(`Bão hoà phải là -100, đang là ${value}`);
                }
            },
        },
        {
            content: "Có nút tải về",
            trigger: ".o_isd_ps_download:not(:disabled)",
        },
    ],
});
