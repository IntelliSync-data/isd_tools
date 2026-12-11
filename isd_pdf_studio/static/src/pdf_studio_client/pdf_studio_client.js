/** @odoo-module **/
import { Component } from "@odoo/owl";
import { registry } from "@web/core/registry";

export class PdfStudioClient extends Component {
    static template = "tuantuos_pdf_studio.PdfStudioClient";
    static props = ["*"];
}

registry.category("actions").add("tuantuos_pdf_studio.studio", PdfStudioClient);
