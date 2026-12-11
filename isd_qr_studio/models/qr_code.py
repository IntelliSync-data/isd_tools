import re
import secrets
from urllib.parse import urlparse

from odoo import api, fields, models
from odoo.exceptions import ValidationError


def sanitize_slug(value):
    s = (value or '').strip().lower()
    s = re.sub(r'[^a-z0-9-_]', '-', s)
    s = re.sub(r'-+', '-', s).strip('-')
    return s[:40]


def is_valid_http_url(value):
    try:
        parsed = urlparse((value or '').strip())
        return parsed.scheme in ('http', 'https') and bool(parsed.netloc)
    except Exception:
        return False


class TuanTuOsQrCode(models.Model):
    _name = 'tuantuos.qr.code'
    _description = 'Dynamic QR Code'
    _order = 'create_date desc'

    name = fields.Char(string='Tên chiến dịch', required=True)
    slug = fields.Char(
        string='Slug (/r/slug)',
        required=True,
        copy=False,
        index=True,
        default=lambda self: secrets.token_hex(3),
    )
    target_url = fields.Char(string='URL đích', required=True)
    qr_type = fields.Selection(
        [
            ('url', 'URL'),
            ('vietqr', 'VietQR'),
            ('wifi', 'Wi-Fi'),
            ('vcard', 'vCard'),
            ('text', 'Văn bản'),
            ('email', 'Email'),
        ],
        string='Loại QR',
        default='url',
        required=True,
    )
    campaign = fields.Char(string='Nhóm chiến dịch', default='Mặc định')
    status = fields.Selection(
        [
            ('active', 'Đang chạy'),
            ('paused', 'Tạm dừng'),
        ],
        string='Trạng thái',
        default='active',
        required=True,
    )
    style_config = fields.Text(string='Cấu hình giao diện (JSON)', default='{}')
    user_id = fields.Many2one(
        'res.users',
        string='Người tạo',
        default=lambda self: self.env.user,
        ondelete='set null',
    )
    scan_ids = fields.One2many('tuantuos.qr.scan', 'qr_id', string='Lịch sử quét')
    scan_count = fields.Integer(
        string='Tổng lượt quét',
        compute='_compute_scan_stats',
        store=True,
    )
    last_scanned_at = fields.Datetime(
        string='Quét gần nhất',
        compute='_compute_scan_stats',
        store=True,
    )
    short_url = fields.Char(
        string='Link rút gọn',
        compute='_compute_short_url',
    )

    _sql_constraints = [
        (
            'unique_slug',
            'unique(slug)',
            'Slug này đã tồn tại. Vui lòng chọn slug khác!',
        ),
    ]

    @api.depends('scan_ids', 'scan_ids.scanned_at')
    def _compute_scan_stats(self):
        for rec in self:
            rec.scan_count = len(rec.scan_ids)
            rec.last_scanned_at = max(rec.scan_ids.mapped('scanned_at'), default=False)

    def _compute_short_url(self):
        base_url = (
            self.env['ir.config_parameter'].sudo().get_param('web.base.url') or ''
        ).rstrip('/')
        for rec in self:
            rec.short_url = f'{base_url}/r/{rec.slug}' if rec.slug else ''

    @api.constrains('target_url')
    def _check_target_url(self):
        for rec in self:
            if not is_valid_http_url(rec.target_url):
                raise ValidationError(
                    'URL đích không hợp lệ. Vui lòng nhập đầy đủ http:// hoặc https://'
                )

    @api.model_create_multi
    def create(self, vals_list):
        for vals in vals_list:
            slug = sanitize_slug(vals.get('slug'))
            if not slug:
                while True:
                    candidate = secrets.token_hex(3)
                    if not self.search_count([('slug', '=', candidate)]):
                        slug = candidate
                        break
            vals['slug'] = slug
        return super().create(vals_list)

    def write(self, vals):
        if 'slug' in vals:
            vals['slug'] = sanitize_slug(vals['slug']) or secrets.token_hex(3)
        return super().write(vals)

    def action_toggle_status(self):
        for rec in self:
            rec.status = 'paused' if rec.status == 'active' else 'active'

    def action_open_short_url(self):
        self.ensure_one()
        return {
            'type': 'ir.actions.act_url',
            'url': f'/r/{self.slug}',
            'target': 'new',
        }


class TuanTuOsQrScan(models.Model):
    _name = 'tuantuos.qr.scan'
    _description = 'QR Scan Analytics Log'
    _order = 'scanned_at desc'

    qr_id = fields.Many2one(
        'tuantuos.qr.code',
        string='Mã QR',
        required=True,
        ondelete='cascade',
        index=True,
    )
    scanned_at = fields.Datetime(
        string='Thời gian quét',
        default=fields.Datetime.now,
        required=True,
        index=True,
    )
    ip_address = fields.Char(string='IP')
    os = fields.Char(string='Hệ điều hành', default='Other')
    browser = fields.Char(string='Trình duyệt', default='Other')
    device = fields.Char(string='Thiết bị', default='Desktop')
