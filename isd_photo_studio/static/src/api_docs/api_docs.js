/** @odoo-module **/

import { Component, onWillStart, useState } from "@odoo/owl";
import { browser } from "@web/core/browser/browser";
import { ConfirmationDialog } from "@web/core/confirmation_dialog/confirmation_dialog";
import { registry } from "@web/core/registry";
import { useService } from "@web/core/utils/hooks";

const VALIDITIES = [
    { value: "7", label: "7 ngày" },
    { value: "30", label: "30 ngày" },
    { value: "90", label: "90 ngày" },
    { value: "365", label: "1 năm" },
    { value: "custom", label: "Tự nhập số ngày" },
    { value: "never", label: "Vô hạn" },
];

const ERRORS = [
    [400, "validation_error", "Thiếu ảnh, sai tên hoặc sai giá trị tham số (nội dung lỗi nói rõ tham số nào)"],
    [400, "invalid_image", "File ảnh bị hỏng"],
    [401, "missing_token", "Chưa gửi token"],
    [401, "unauthorized", "Token sai, hết hạn hoặc đã thu hồi"],
    [413, "image_too_large", "Ảnh quá 25 MB hoặc quá 60 megapixel"],
    [415, "unsupported_image", "Không phải JPG, PNG, WEBP (ví dụ ảnh HEIC của iPhone)"],
    [500, "server_error", "Lỗi khi xử lý ảnh"],
    [503, "unavailable", "Server chưa cài numpy"],
];

function samples(url, token) {
    return {
        curl: `curl -X POST ${url} \\
  -H "Authorization: Bearer ${token}" \\
  -F "image=@anh.jpg" \\
  -F "preset=warm" \\
  --fail-with-body -o ket-qua.jpg`,
        js: `const form = new FormData();
form.append("image", fileInput.files[0]);
form.append("preset", "warm");

const response = await fetch("${url}", {
    method: "POST",
    headers: { Authorization: "Bearer ${token}" },
    body: form,
});
if (!response.ok) {
    throw new Error((await response.json()).error);
}
img.src = URL.createObjectURL(await response.blob());`,
        python: `import requests

with open("anh.jpg", "rb") as photo:
    response = requests.post(
        "${url}",
        headers={"Authorization": "Bearer ${token}"},
        files={"image": photo},
        data={"preset": "warm", "contrast": 15},
        timeout=60,
    )
response.raise_for_status()
with open("ket-qua.jpg", "wb") as out:
    out.write(response.content)`,
        php: `$curl = curl_init("${url}");
curl_setopt_array($curl, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => ["Authorization: Bearer ${token}"],
    CURLOPT_POSTFIELDS => [
        "image" => new CURLFile("anh.jpg"),
        "preset" => "warm",
    ],
]);
$body = curl_exec($curl);
if (curl_getinfo($curl, CURLINFO_HTTP_CODE) === 200) {
    file_put_contents("ket-qua.jpg", $body);
}`,
        json: `POST ${url}
Authorization: Bearer ${token}
Content-Type: application/json

{
  "image": "<ảnh dạng base64>",
  "preset": "warm",
  "response": "base64"
}

// Trả về
{
  "success": true,
  "data": { "image": "<base64>", "mimetype": "image/jpeg", "width": 1200, "height": 1600 }
}`,
    };
}

export class PhotoApiDocs extends Component {
    static template = "isd_photo_studio.ApiDocs";
    static props = ["*"];

    setup() {
        this.orm = useService("orm");
        this.dialog = useService("dialog");
        this.notification = useService("notification");
        this.action = useService("action");
        this.validities = VALIDITIES;
        this.errors = ERRORS;
        this.sampleTabs = [["curl", "cURL"], ["js", "JavaScript"], ["python", "Python"], ["php", "PHP"],
            ["json", "JSON / base64"]];
        this.filterUrl = `${browser.location.origin}/api/photo/filter`;
        this.presetsUrl = `${browser.location.origin}/api/photo/presets`;
        this.samples = samples(this.filterUrl, "<TOKEN>");
        this.state = useState({
            data: null,
            sample: "curl",
            name: "",
            validity: "30",
            days: 60,
            newToken: "",
            saving: false,
        });
        onWillStart(() => this.load());
    }

    async load() {
        this.state.data = await this.orm.call("isd.photo.api.token", "get_docs_data", []);
    }

    setSample(sample) {
        this.state.sample = sample;
    }

    stateLabel(state) {
        return { active: "Đang dùng", expired: "Hết hạn", revoked: "Đã thu hồi" }[state];
    }

    async generate() {
        const { name, validity } = this.state;
        if (!name.trim()) {
            this.notification.add("Nhập tên để sau này biết token dùng ở đâu.", { type: "warning" });
            return;
        }
        const days = validity === "never" ? false : validity === "custom" ? Number(this.state.days) : Number(validity);
        if (days !== false && !(Number.isInteger(days) && days >= 1 && days <= 3650)) {
            this.notification.add("Số ngày phải từ 1 đến 3650.", { type: "warning" });
            return;
        }
        this.state.saving = true;
        try {
            this.state.newToken = await this.orm.call("isd.photo.api.token", "generate", [name, days]);
            this.state.name = "";
            await this.load();
        } finally {
            this.state.saving = false;
        }
    }

    revoke(token) {
        this.dialog.add(ConfirmationDialog, {
            title: "Thu hồi token",
            body: `Chỗ nào đang dùng token "${token.name}" sẽ không gọi API được nữa. Không thể hoàn tác.`,
            confirmLabel: "Thu hồi",
            confirm: async () => {
                await this.orm.call("isd.photo.api.token", "action_revoke", [[token.id]]);
                await this.load();
            },
            cancelLabel: "Huỷ",
            cancel: () => {},
        });
    }

    async copy(text) {
        try {
            await browser.navigator.clipboard.writeText(text);
            this.notification.add("Đã sao chép.", { type: "success" });
        } catch {
            this.notification.add("Trình duyệt không cho sao chép, hãy bôi đen rồi copy.", { type: "warning" });
        }
    }

    openStudio() {
        this.action.doAction("isd_photo_studio.action_photo_studio");
    }
}

registry.category("actions").add("isd_photo_studio.api_docs", PhotoApiDocs);
