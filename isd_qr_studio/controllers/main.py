import json
import re
from datetime import timedelta

from odoo import fields, http
from odoo.http import request

from ..models.qr_code import is_valid_http_url, sanitize_slug

VIETQR_BANKS = [
    {'bin': '970436', 'shortName': 'Vietcombank', 'name': 'Ngân hàng TMCP Ngoại Thương Việt Nam'},
    {'bin': '970407', 'shortName': 'Techcombank', 'name': 'Ngân hàng TMCP Kỹ Thương Việt Nam'},
    {'bin': '970422', 'shortName': 'MBBank', 'name': 'Ngân hàng TMCP Quân Đội'},
    {'bin': '970416', 'shortName': 'ACB', 'name': 'Ngân hàng TMCP Á Châu'},
    {'bin': '970418', 'shortName': 'BIDV', 'name': 'Ngân hàng TMCP Đầu tư và Phát triển Việt Nam'},
    {'bin': '970415', 'shortName': 'VietinBank', 'name': 'Ngân hàng TMCP Công Thương Việt Nam'},
    {'bin': '970432', 'shortName': 'VPBank', 'name': 'Ngân hàng TMCP Việt Nam Thịnh Vượng'},
    {'bin': '970423', 'shortName': 'TPBank', 'name': 'Ngân hàng TMCP Tiên Phong'},
    {'bin': '970403', 'shortName': 'Sacombank', 'name': 'Ngân hàng TMCP Sài Gòn Thương Tín'},
    {'bin': '970405', 'shortName': 'Agribank', 'name': 'Ngân hàng Nông nghiệp và PTNT Việt Nam'},
    {'bin': '970441', 'shortName': 'VIB', 'name': 'Ngân hàng TMCP Quốc Tế Việt Nam'},
    {'bin': '970437', 'shortName': 'HDBank', 'name': 'Ngân hàng TMCP Phát Triển TP.HCM'},
    {'bin': '970448', 'shortName': 'OCB', 'name': 'Ngân hàng TMCP Phương Đông'},
    {'bin': '970426', 'shortName': 'MSB', 'name': 'Ngân hàng TMCP Hàng Hải Việt Nam'},
    {'bin': '970454', 'shortName': 'VietCapital', 'name': 'Ngân hàng TMCP Bản Việt (Timo)'},
    {'bin': '546034', 'shortName': 'CAKE', 'name': 'Ngân hàng số CAKE by VPBank'},
]


def _parse_user_agent(ua=''):
    s = (ua or '').lower()
    os_name = 'Other'
    if re.search(r'iphone|ipad|ipod', s):
        os_name = 'iOS'
    elif 'android' in s:
        os_name = 'Android'
    elif 'windows' in s:
        os_name = 'Windows'
    elif re.search(r'mac os x|macintosh', s):
        os_name = 'macOS'
    elif 'linux' in s:
        os_name = 'Linux'

    browser = 'Other'
    if 'zalo' in s:
        browser = 'Zalo/In-App'
    elif re.search(r'fbav|fban|instagram', s):
        browser = 'Social In-App'
    elif 'edg/' in s:
        browser = 'Edge'
    elif re.search(r'chrome|crios', s):
        browser = 'Chrome'
    elif 'safari' in s:
        browser = 'Safari'
    elif re.search(r'firefox|fxios', s):
        browser = 'Firefox'

    device = 'Desktop'
    if re.search(r'ipad|tablet', s):
        device = 'Tablet'
    elif re.search(r'mobile|iphone|android', s):
        device = 'Mobile'

    return {'os': os_name, 'browser': browser, 'device': device}


def _json_response(payload, status=200):
    return request.make_response(
        json.dumps(payload, ensure_ascii=False),
        headers=[
            ('Content-Type', 'application/json; charset=utf-8'),
            ('Cache-Control', 'no-store'),
            ('X-Content-Type-Options', 'nosniff'),
        ],
        status=status,
    )


def _read_json_body():
    raw = request.httprequest.get_data(as_text=True) or '{}'
    return json.loads(raw)


def _serialize_qr(qr):
    try:
        style = json.loads(qr.style_config or '{}')
    except Exception:
        style = {}
    return {
        'id': qr.id,
        'slug': qr.slug,
        'title': qr.name,
        'campaign': qr.campaign or 'Mặc định',
        'targetUrl': qr.target_url,
        'type': qr.qr_type,
        'status': qr.status,
        'createdAt': qr.create_date.isoformat() if qr.create_date else '',
        'updatedAt': qr.write_date.isoformat() if qr.write_date else '',
        'scanCount': qr.scan_count,
        'lastScannedAt': qr.last_scanned_at.isoformat() if qr.last_scanned_at else None,
        'styleConfig': style,
    }


class QrStudioController(http.Controller):

    @http.route('/r/<string:slug>', type='http', auth='public', website=False, sitemap=False, methods=['GET'])
    def redirect_dynamic_qr(self, slug, **kwargs):
        clean_slug = sanitize_slug(slug)
        QrCode = request.env['tuantuos.qr.code'].sudo()
        qr = QrCode.search([('slug', '=', clean_slug)], limit=1)

        if not qr:
            return request.render(
                'isd_qr_studio.qr_status_page',
                {
                    'page_title': 'Không tìm thấy mã QR',
                    'message': 'Liên kết QR động này không tồn tại hoặc đã bị xóa.',
                    'detail': '',
                },
                status=404,
            )

        if qr.status != 'active':
            return request.render(
                'isd_qr_studio.qr_status_page',
                {
                    'page_title': 'Mã QR đang tạm dừng',
                    'message': 'Chủ sở hữu đã tạm khóa chuyển hướng cho mã QR này.',
                    'detail': f'Chiến dịch: {qr.name}',
                },
                status=410,
            )

        if not is_valid_http_url(qr.target_url):
            return request.render(
                'isd_qr_studio.qr_status_page',
                {
                    'page_title': 'URL đích không hợp lệ',
                    'message': 'Liên kết đích của mã QR này không hợp lệ.',
                    'detail': '',
                },
                status=400,
            )

        ua = request.httprequest.headers.get('User-Agent', '')
        ua_info = _parse_user_agent(ua)
        ip = request.httprequest.remote_addr or '127.0.0.1'

        request.env['tuantuos.qr.scan'].sudo().create({
            'qr_id': qr.id,
            'scanned_at': fields.Datetime.now(),
            'ip_address': ip,
            'os': ua_info['os'],
            'browser': ua_info['browser'],
            'device': ua_info['device'],
        })

        return request.redirect(qr.target_url, code=302, local=False)

    @http.route(['/qr_studio/app', '/qr_studio/app'], type='http', auth='user', website=False, methods=['GET'])
    def studio_page(self, **kwargs):
        return request.render('isd_qr_studio.studio_page', {})

    @http.route('/qr_studio/api/vietqr/banks', type='http', auth='user', methods=['GET'])
    def api_vietqr_banks(self, **kwargs):
        return _json_response({'ok': True, 'banks': VIETQR_BANKS})

    @http.route('/qr_studio/api/qrs', type='http', auth='user', methods=['GET'])
    def api_list_qrs(self, **kwargs):
        QrCode = request.env['tuantuos.qr.code']
        QrScan = request.env['tuantuos.qr.scan']
        qrs = QrCode.search([], order='create_date desc')

        # Tính hôm nay theo giờ VN (UTC+7)
        now_vn = fields.Datetime.now() + timedelta(hours=7)
        today_start_utc = now_vn.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(hours=7)
        scans_today = QrScan.search_count([('scanned_at', '>=', fields.Datetime.to_string(today_start_utc))])
        total_scans = QrScan.search_count([])

        return _json_response({
            'ok': True,
            'qrs': [_serialize_qr(q) for q in qrs],
            'summary': {
                'totalQrs': len(qrs),
                'activeQrs': len(qrs.filtered(lambda r: r.status == 'active')),
                'totalScans': total_scans,
                'scansToday': scans_today,
            },
        })

    @http.route(['/qr_studio/api/qrs', '/qr_studio/api/go-link'], type='http', auth='user', csrf=False, methods=['POST'])
    def api_create_qr(self, **kwargs):
        if request.httprequest.mimetype != 'application/json':
            return _json_response({'ok': False, 'error': 'Content-Type phải là application/json'}, status=415)
        try:
            body = _read_json_body()
        except Exception:
            return _json_response({'ok': False, 'error': 'Dữ liệu JSON không hợp lệ'}, status=400)

        target_url = str(body.get('targetUrl') or body.get('url') or '').strip()
        if not is_valid_http_url(target_url):
            return _json_response(
                {'ok': False, 'error': 'URL đích không hợp lệ. Vui lòng nhập đầy đủ http:// hoặc https://'},
                status=400,
            )

        QrCode = request.env['tuantuos.qr.code']
        slug = sanitize_slug(body.get('slug'))
        if slug and QrCode.search_count([('slug', '=', slug)]):
            return _json_response(
                {'ok': False, 'error': f'Slug "{slug}" đã tồn tại. Vui lòng chọn tên khác.'},
                status=409,
            )

        title = str(body.get('title') or f'QR Động #{QrCode.search_count([]) + 1}').strip()[:120]
        campaign = str(body.get('campaign') or 'Mặc định').strip()[:60]
        qr_type = str(body.get('type') or 'url')
        if qr_type not in ('url', 'vietqr', 'wifi', 'vcard', 'text', 'email'):
            qr_type = 'url'

        qr = QrCode.create({
            'name': title,
            'slug': slug or False,
            'target_url': target_url,
            'campaign': campaign,
            'qr_type': qr_type,
            'status': 'active',
            'style_config': json.dumps(body.get('styleConfig') or {}, ensure_ascii=False),
        })
        return _json_response({'ok': True, 'qr': _serialize_qr(qr)}, status=201)

    @http.route('/qr_studio/api/qrs/<int:qr_id>', type='http', auth='user', csrf=False, methods=['PATCH', 'DELETE'])
    def api_manage_qr(self, qr_id, **kwargs):
        qr = request.env['tuantuos.qr.code'].browse(qr_id)
        if not qr.exists():
            return _json_response({'ok': False, 'error': 'Không tìm thấy mã QR'}, status=404)

        if request.httprequest.method == 'DELETE':
            qr.unlink()
            return _json_response({'ok': True})

        try:
            body = _read_json_body()
        except Exception:
            return _json_response({'ok': False, 'error': 'Dữ liệu JSON không hợp lệ'}, status=400)

        vals = {}
        if 'targetUrl' in body:
            next_url = str(body.get('targetUrl') or '').strip()
            if not is_valid_http_url(next_url):
                return _json_response(
                    {'ok': False, 'error': 'URL đích không hợp lệ (cần http:// hoặc https://)'},
                    status=400,
                )
            vals['target_url'] = next_url

        if 'title' in body:
            next_title = str(body.get('title') or '').strip()[:120]
            if next_title:
                vals['name'] = next_title

        if 'campaign' in body:
            next_campaign = str(body.get('campaign') or '').strip()[:60]
            if next_campaign:
                vals['campaign'] = next_campaign

        if body.get('status') in ('active', 'paused'):
            vals['status'] = body['status']

        if isinstance(body.get('styleConfig'), dict):
            vals['style_config'] = json.dumps(body['styleConfig'], ensure_ascii=False)

        if vals:
            qr.write(vals)

        return _json_response({'ok': True, 'qr': _serialize_qr(qr)})

    @http.route('/qr_studio/api/qrs/<int:qr_id>/analytics', type='http', auth='user', methods=['GET'])
    def api_qr_analytics(self, qr_id, **kwargs):
        qr = request.env['tuantuos.qr.code'].browse(qr_id)
        if not qr.exists():
            return _json_response({'ok': False, 'error': 'Không tìm thấy mã QR'}, status=404)

        scans = request.env['tuantuos.qr.scan'].search([('qr_id', '=', qr.id)], order='scanned_at desc')

        now_vn = fields.Datetime.now() + timedelta(hours=7)
        by_day = {}
        for i in range(6, -1, -1):
            day_str = (now_vn - timedelta(days=i)).strftime('%Y-%m-%d')
            by_day[day_str] = 0

        by_os = {}
        by_browser = {}
        by_device = {}

        for s in scans:
            if s.scanned_at:
                day_str = (s.scanned_at + timedelta(hours=7)).strftime('%Y-%m-%d')
                if day_str in by_day:
                    by_day[day_str] += 1
            by_os[s.os or 'Other'] = by_os.get(s.os or 'Other', 0) + 1
            by_browser[s.browser or 'Other'] = by_browser.get(s.browser or 'Other', 0) + 1
            by_device[s.device or 'Desktop'] = by_device.get(s.device or 'Desktop', 0) + 1

        recent_scans = [
            {
                'id': s.id,
                'timestamp': (s.scanned_at.isoformat() + 'Z') if s.scanned_at else '',
                'ip': s.ip_address or '',
                'os': s.os or 'Other',
                'browser': s.browser or 'Other',
                'device': s.device or 'Desktop',
            }
            for s in scans[:20]
        ]

        return _json_response({
            'ok': True,
            'qr': _serialize_qr(qr),
            'analytics': {
                'totalScans': len(scans),
                'daily': [{'date': d, 'count': c} for d, c in by_day.items()],
                'byOs': by_os,
                'byBrowser': by_browser,
                'byDevice': by_device,
                'recentScans': recent_scans,
            },
        })
