import hashlib
import logging
import secrets
from datetime import timedelta

import psycopg2

from odoo import _, api, fields, models
from odoo.exceptions import UserError
from odoo.tools import mute_logger

from ..services import photo_filter
from ..services.presets import ADJUST_LABELS, ADJUST_RANGES, BEAUTY_DEFAULTS, BEAUTY_LABELS, PRESETS

_logger = logging.getLogger(__name__)

TOKEN_PREFIX = 'isdps_'
LAST_USED_EVERY = timedelta(minutes=5)


def _hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


class IsdPhotoApiToken(models.Model):
    """A key to the photo API. Only its hash is stored: the key itself is shown once, when made."""
    _name = 'isd.photo.api.token'
    _description = 'Photo Studio API Token'
    _order = 'id desc'

    name = fields.Char(required=True)
    token_hash = fields.Char(required=True, readonly=True, copy=False, index=True, groups=fields.NO_ACCESS)
    token_hint = fields.Char(readonly=True, copy=False, help='First characters, to tell the tokens apart')
    expires_at = fields.Datetime(readonly=True, copy=False, help='Empty means the token never expires')
    revoked = fields.Boolean(readonly=True, copy=False)
    last_used_at = fields.Datetime(readonly=True, copy=False)

    _sql_constraints = [('token_hash_uniq', 'unique(token_hash)', 'This token already exists.')]

    def _is_valid(self):
        self.ensure_one()
        return not self.revoked and (not self.expires_at or self.expires_at > fields.Datetime.now())

    @api.model
    def generate(self, name, days=None):
        """Make a token and return it in clear, the only time it can be read.

        :param days: how long it works; None or 0 for ever
        """
        self.check_access('create')
        name = (name or '').strip()
        if not name:
            raise UserError(_('Đặt tên cho token để sau này biết nó dùng ở đâu.'))
        if days and (not isinstance(days, int) or not 1 <= days <= 3650):
            raise UserError(_('Số ngày phải từ 1 đến 3650.'))
        token = TOKEN_PREFIX + secrets.token_urlsafe(32)
        self.sudo().create({
            'name': name,
            'token_hash': _hash(token),
            'token_hint': token[:len(TOKEN_PREFIX) + 4] + '…',
            'expires_at': fields.Datetime.now() + timedelta(days=days) if days else False,
        })
        return token

    def action_revoke(self):
        self.check_access('write')
        self.sudo().revoked = True

    @api.model
    def _authenticate(self, token):
        """The valid token record for this key, or an empty one."""
        record = self.sudo().search([('token_hash', '=', _hash(token))], limit=1) if token else self.sudo()
        if not record or not record._is_valid():
            return self.sudo()
        record._touch()
        return record

    def _touch(self):
        """Note the use, at most every few minutes; parallel calls must not wait for one another."""
        now = fields.Datetime.now()
        if self.last_used_at and now - self.last_used_at < LAST_USED_EVERY:
            return
        try:
            with mute_logger('odoo.sql_db'), self.env.cr.savepoint():
                self.env.cr.execute(
                    'SELECT id FROM isd_photo_api_token WHERE id = %s FOR UPDATE SKIP LOCKED', [self.id])
                if self.env.cr.fetchone():
                    self.last_used_at = now
                    self.flush_recordset(['last_used_at'])
        except psycopg2.OperationalError:
            self.invalidate_recordset(['last_used_at'])  # another call has just noted it

    # ------------------------------------------------------------------ docs page
    @api.model
    def get_docs_data(self):
        """What the API page shows. Only those who may make tokens get the list of them."""
        can_manage = self.has_access('create')
        return {
            'available': photo_filter.available(),
            'can_manage': can_manage,
            'tokens': self._tokens_data() if can_manage else [],
            'presets': [{'key': p['key'], 'label': p['label']} for p in PRESETS],
            'adjust': [{'key': key, 'label': ADJUST_LABELS[key], 'min': low, 'max': high}
                       for key, (low, high) in ADJUST_RANGES.items()],
            'beauty': [{'key': key, 'label': BEAUTY_LABELS[key], 'default': default}
                       for key, default in BEAUTY_DEFAULTS.items()],
        }

    @api.model
    def _tokens_data(self):
        def local(value):
            return fields.Datetime.context_timestamp(self, value).strftime('%d/%m/%Y %H:%M') if value else ''
        return [{
            'id': token.id,
            'name': token.name,
            'hint': token.token_hint,
            'expires_at': local(token.expires_at),
            'last_used_at': local(token.last_used_at),
            'state': 'revoked' if token.revoked else 'active' if token._is_valid() else 'expired',
        } for token in self.search([])]
