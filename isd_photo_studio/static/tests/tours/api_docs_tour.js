/** @odoo-module **/

import { registry } from "@web/core/registry";

registry.category("web_tour.tours").add("isd_photo_studio_api_tour", {
    steps: () => [
        {
            content: "Đặt tên token",
            trigger: "#isd_ps_token_name",
            run: "edit Tour app",
        },
        {
            content: "Chọn vô hạn",
            trigger: "#isd_ps_token_validity",
            run: "select never",
        },
        {
            content: "Tạo token",
            trigger: ".o_isd_ps_generate",
            run: "click",
        },
        {
            content: "Token hiện ra một lần để chép",
            trigger: ".o_isd_ps_new_token code:contains(isdps_)",
        },
        {
            content: "Danh sách có token vô hạn",
            trigger: ".o_isd_ps_docs_tokens tr:contains(Tour app):contains(Vô hạn)",
        },
        {
            content: "Xem mã mẫu Python",
            trigger: ".o_isd_ps_docs .nav-link:contains(Python)",
            run: "click",
        },
        {
            trigger: ".o_isd_ps_docs pre:contains(import requests)",
        },
        {
            content: "Thu hồi",
            trigger: ".o_isd_ps_docs_tokens tr:contains(Tour app) button:contains(Thu hồi)",
            run: "click",
        },
        {
            trigger: ".modal-footer .btn-primary:contains(Thu hồi)",
            run: "click",
        },
        {
            trigger: ".o_isd_ps_docs_tokens tr:contains(Tour app):contains(Đã thu hồi)",
        },
    ],
});
