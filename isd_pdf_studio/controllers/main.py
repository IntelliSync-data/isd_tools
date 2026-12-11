# -*- coding: utf-8 -*-
import os

from odoo import _, http
from odoo.exceptions import AccessError
from odoo.http import request


class PdfStudioController(http.Controller):

    @http.route('/pdf_studio/app', type='http', auth='user', website=False, methods=['GET'])
    def serve_app(self, **kwargs):
        # auth='user' cho cả portal; chỉ nhân viên trong nhóm mới được mở
        if not request.env.user.has_group('isd_pdf_studio.group_pdf_user'):
            raise AccessError(_('Bạn không có quyền dùng PDF Studio.'))
        html_path = os.path.join(os.path.dirname(__file__), '..', 'static', 'app', 'index.html')
        with open(html_path, 'rb') as f:
            content = f.read()
        return request.make_response(
            content,
            headers=[
                ('Content-Type', 'text/html; charset=utf-8'),
                ('X-Frame-Options', 'SAMEORIGIN'),
                ('Cache-Control', 'no-cache'),
            ],
        )
