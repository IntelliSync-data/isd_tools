/** @odoo-module **/
import { registry } from "@web/core/registry";

/** Press at the centre of `el`, move by (dx, dy) screen pixels in steps, release. */
function dragBy(el, dx, dy) {
    const box = el.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const opts = (cx, cy) => ({ bubbles: true, cancelable: true, clientX: cx, clientY: cy, button: 0, pointerId: 1 });
    el.dispatchEvent(new PointerEvent("pointerdown", opts(x, y)));
    for (let i = 1; i <= 5; i++) {
        window.dispatchEvent(new PointerEvent("pointermove", opts(x + (dx * i) / 5, y + (dy * i) / 5)));
    }
    window.dispatchEvent(new PointerEvent("pointerup", opts(x + dx, y + dy)));
}

const FIRST_ROW = ".o_field_x2many_list .o_data_row:first-child";

registry.category("web_tour.tours").add("isd_layout_ratio_tour", {
    steps: () => [
        {
            content: "Open the width of photo 1 in the Frame List",
            trigger: `${FIRST_ROW} .o_data_cell[name=width]`,
            run: "click",
        },
        {
            content: "Type 40",
            trigger: `${FIRST_ROW} .o_data_cell[name=width] input`,
            run: "edit 40 && click .o_form_sheet h1",
        },
        {
            content: "The height follows the 2:3 ratio",
            trigger: `${FIRST_ROW} .o_data_cell[name=height]:contains(60.00)`,
        },
        {
            content: "Change the ratio to 2:2",
            trigger: ".o_field_widget[name=frame_ratio_h] input",
            run: "edit 2 && click .o_form_sheet h1",
        },
        {
            content: "The width stays, the height is computed again",
            trigger: `${FIRST_ROW} .o_data_cell[name=height]:contains(40.00)`,
        },
        {
            content: "Ratio 2:2 is not saved yet: type 50 as the height",
            trigger: `${FIRST_ROW} .o_data_cell[name=height]`,
            run: "click",
        },
        {
            content: "Type 50",
            trigger: `${FIRST_ROW} .o_data_cell[name=height] input`,
            run: "edit 50 && click .o_form_sheet h1",
        },
        {
            content: "The width follows the unsaved ratio",
            trigger: `${FIRST_ROW} .o_data_cell[name=width]:contains(50.00)`,
        },
        {
            content: "Open the width again",
            trigger: `${FIRST_ROW} .o_data_cell[name=width]`,
            run: "click",
        },
        {
            content: "Back to a width of 40",
            trigger: `${FIRST_ROW} .o_data_cell[name=width] input`,
            run: "edit 40 && click .o_form_sheet h1",
        },
        {
            content: "Height 40 again",
            trigger: `${FIRST_ROW} .o_data_cell[name=height]:contains(40.00)`,
        },
        {
            content: "Select photo 1 in the preview",
            trigger: ".o_isd_le_frame:not(.o_isd_le_qr)",
            run() {
                dragBy(document.querySelector(".o_isd_le_frame:not(.o_isd_le_qr)"), 0, 0);
            },
        },
        {
            content: "Drag its right edge out: only the width is pulled",
            trigger: ".o_isd_le_handle[data-handle=e]",
            run() {
                dragBy(document.querySelector(".o_isd_le_handle[data-handle=e]"), 30, 0);
            },
        },
        {
            content: "The height grew with it",
            trigger: `${FIRST_ROW} .o_data_cell[name=height]:not(:contains(40.00))`,
        },
        {
            content: "Save",
            trigger: ".o_form_button_save",
            run: "click",
        },
        {
            content: "Saved",
            trigger: ".o_form_view:has(.o_form_status_indicator_buttons.invisible)",
        },
    ],
});
