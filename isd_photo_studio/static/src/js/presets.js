/** @odoo-module **/

// Thông số mặc định của các thanh chỉnh.
// Mọi giá trị chỉnh nằm trong [-100, 100] (hoặc [0, 100] với các thanh một chiều).
export const DEFAULT_ADJUST = Object.freeze({
    exposure: 0,
    brightness: 0,
    contrast: 0,
    highlights: 0,
    shadows: 0,
    saturation: 0,
    vibrance: 0,
    temperature: 0,
    tint: 0,
    sharpen: 0,
    fade: 0,
    vignette: 0,
    grain: 0,
});

export const DEFAULT_BEAUTY = Object.freeze({
    enabled: false,
    smooth: 60,
    whiten: 35,
    rosy: 25,
    eyes: 30,
});

export const DEFAULT_TRANSFORM = Object.freeze({ rotate: 0, flipX: false, flipY: false });

export const ADJUST_GROUPS = [
    {
        label: "Ánh sáng",
        sliders: [
            { key: "exposure", label: "Phơi sáng", min: -100, max: 100 },
            { key: "brightness", label: "Độ sáng", min: -100, max: 100 },
            { key: "contrast", label: "Tương phản", min: -100, max: 100 },
            { key: "highlights", label: "Vùng sáng", min: -100, max: 100 },
            { key: "shadows", label: "Vùng tối", min: -100, max: 100 },
        ],
    },
    {
        label: "Màu sắc",
        sliders: [
            { key: "saturation", label: "Bão hoà", min: -100, max: 100 },
            { key: "vibrance", label: "Độ rực", min: -100, max: 100 },
            { key: "temperature", label: "Nhiệt màu", min: -100, max: 100 },
            { key: "tint", label: "Tông xanh/hồng", min: -100, max: 100 },
        ],
    },
    {
        label: "Hiệu ứng",
        sliders: [
            { key: "sharpen", label: "Độ nét", min: 0, max: 100 },
            { key: "fade", label: "Làm phai", min: 0, max: 100 },
            { key: "vignette", label: "Tối viền", min: -100, max: 100 },
            { key: "grain", label: "Hạt film", min: 0, max: 100 },
        ],
    },
];

export const BEAUTY_SLIDERS = [
    { key: "smooth", label: "Mịn da" },
    { key: "whiten", label: "Sáng da" },
    { key: "rosy", label: "Hồng hào" },
    { key: "eyes", label: "Sắc mắt" },
];

// Bộ lọc kiểu app: chỉ ghi các giá trị khác 0, còn lại lấy từ DEFAULT_ADJUST.
export const PRESETS = [
    { key: "none", label: "Gốc", adjust: {} },
    { key: "clear", label: "Trong trẻo", adjust: { exposure: 8, contrast: 10, vibrance: 20, sharpen: 20, shadows: 10 } },
    { key: "warm", label: "Nắng ấm", adjust: { temperature: 35, tint: 5, vibrance: 15, highlights: -10, brightness: 5 } },
    { key: "cool", label: "Mát lạnh", adjust: { temperature: -30, tint: -5, contrast: 8, saturation: -5 } },
    { key: "soft", label: "Dịu nhẹ", adjust: { contrast: -15, fade: 25, brightness: 8, saturation: -10, highlights: -15 } },
    { key: "vivid", label: "Rực rỡ", adjust: { contrast: 20, saturation: 25, vibrance: 25, sharpen: 15 } },
    { key: "film", label: "Film", adjust: { contrast: 12, fade: 20, grain: 30, temperature: 10, saturation: -12, vignette: 20 } },
    { key: "vintage", label: "Hoài cổ", adjust: { temperature: 30, tint: 10, fade: 35, contrast: -10, saturation: -25, vignette: 30, grain: 20 } },
    { key: "pink", label: "Hồng pastel", adjust: { tint: 25, brightness: 10, fade: 15, contrast: -10, highlights: -10 } },
    { key: "food", label: "Món ăn", adjust: { temperature: 15, saturation: 20, vibrance: 20, contrast: 10, sharpen: 25 } },
    { key: "moody", label: "Trầm", adjust: { exposure: -10, contrast: 25, shadows: -20, saturation: -20, vignette: 35 } },
    { key: "bw", label: "Đen trắng", adjust: { saturation: -100, contrast: 20, sharpen: 10 } },
    { key: "bw_soft", label: "Trắng đen mềm", adjust: { saturation: -100, fade: 25, contrast: -5, grain: 15 } },
];

export function presetAdjust(key) {
    const preset = PRESETS.find((p) => p.key === key) || PRESETS[0];
    return { ...DEFAULT_ADJUST, ...preset.adjust };
}
