/** @odoo-module **/

import { Component } from "@odoo/owl";
import { registry } from "@web/core/registry";

export class QrStudioClient extends Component {
    static template = "tuantuos_qr_studio.QrStudioClient";
    static props = ["*"];
}

registry.category("actions").add("tuantuos_qr_studio.studio_client", QrStudioClient);
