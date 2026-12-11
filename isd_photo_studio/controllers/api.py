import base64
import binascii
import json
import logging

from odoo import http
from odoo.http import request

from ..services import photo_filter
from ..services.photo_filter import PhotoError
from ..services.presets import ADJUST_RANGES, BEAUTY_DEFAULTS, PRESETS, PRESETS_BY_KEY

_logger = logging.getLogger(__name__)

MAX_IMAGE_BYTES = 25 * 1024 * 1024
MAX_REQUEST_BYTES = 36 * 1024 * 1024  # a 25 MB photo in base64, and some room

OTHER_PARAMS = {'image', 'preset', 'beauty', 'rotate', 'flip_x', 'flip_y', 'max_side', 'format', 'quality',
                'response'}
KNOWN_PARAMS = OTHER_PARAMS | set(ADJUST_RANGES) | set(BEAUTY_DEFAULTS)

ROUTE = {'type': 'http', 'auth': 'public', 'csrf': False, 'cors': '*', 'save_session': False}


def _error(message, code, status):
    return request.make_json_response({'success': False, 'error': message, 'error_code': code}, status=status)


def _invalid(message):
    return PhotoError(message, 'validation_error', 400)


def _number(params, key, low, high, default):
    value = params.get(key)
    if value is None or value == '':
        return default
    try:
        number = float(value) if not isinstance(value, bool) else None
    except (TypeError, ValueError):
        number = None
    if number is None or not low <= number <= high:  # also refuses nan
        raise _invalid('%s must be a number from %s to %s' % (key, low, high))
    return number


def _flag(params, key):
    value = str(params.get(key) if params.get(key) is not None else '').strip().lower()
    if value in ('1', 'true', 'yes', 'on'):
        return True
    if value in ('', '0', 'false', 'no', 'off'):
        return False
    raise _invalid('%s must be true or false' % key)


def _choice(params, key, choices, default):
    value = params.get(key)
    if value is None or value == '':
        return default
    if str(value).lower() not in choices:
        raise _invalid('%s must be one of: %s' % (key, ', '.join(choices)))
    return str(value).lower()


class PhotoStudioApi(http.Controller):

    @http.route('/api/photo/filter', methods=['POST'], max_content_length=MAX_REQUEST_BYTES, **ROUTE)
    def photo_filter(self, **params):
        denied = self._check_token()
        if denied:
            return denied
        if not photo_filter.available():
            return _error('The server lacks the Python package numpy', 'unavailable', 503)
        try:
            params, data = self._read_request(params)
            options = self._read_options(params)
            fmt = _choice(params, 'format', tuple(photo_filter.OUTPUT_FORMATS), 'jpeg')
            quality = int(_number(params, 'quality', 1, 100, 92))
            answer = _choice(params, 'response', ('binary', 'base64'), 'binary')
            image = photo_filter.process(data, **options)
            content = photo_filter.encode_image(image, fmt, quality)
        except PhotoError as error:
            return _error(str(error), error.code, error.status)
        except Exception:  # noqa: BLE001 - the caller is a program: always answer in JSON
            _logger.exception('Photo API: the filter failed')
            return _error('The photo could not be processed', 'server_error', 500)

        mimetype, extension = photo_filter.OUTPUT_FORMATS[fmt][1:]
        if answer == 'base64':
            return request.make_json_response({
                'success': True,
                'data': {
                    'image': base64.b64encode(content).decode(),
                    'mimetype': mimetype,
                    'width': image.width,
                    'height': image.height,
                },
            })
        return request.make_response(content, headers=[
            ('Content-Type', mimetype),
            ('Content-Length', str(len(content))),
            ('Content-Disposition', 'inline; filename="photo.%s"' % extension),
            ('Cache-Control', 'no-store'),
        ])

    @http.route('/api/photo/presets', methods=['GET'], **ROUTE)
    def photo_presets(self, **params):
        denied = self._check_token()
        if denied:
            return denied
        return request.make_json_response({
            'success': True,
            'data': {
                'presets': PRESETS,
                'adjust': {key: {'min': low, 'max': high} for key, (low, high) in ADJUST_RANGES.items()},
                'beauty': {key: {'min': 0, 'max': 100, 'default': value}
                           for key, value in BEAUTY_DEFAULTS.items()},
            },
        })

    # ------------------------------------------------------------------ helpers
    def _check_token(self):
        """An error response, or None when the token is good. Header only: a token in the
        address would end up in the logs of every proxy on the way."""
        scheme, _, token = request.httprequest.headers.get('Authorization', '').partition(' ')
        token = token.strip()
        if scheme.lower() != 'bearer' or not token:
            return _error('Send the token in the header "Authorization: Bearer <token>"', 'missing_token', 401)
        if not request.env['isd.photo.api.token']._authenticate(token):
            return _error('Invalid, expired or revoked token', 'unauthorized', 401)
        return None

    def _read_request(self, params):
        """(parameters, image bytes) of a multipart form or of a JSON body."""
        if request.httprequest.mimetype == 'application/json':
            try:
                body = json.loads(request.httprequest.get_data())
            except ValueError:
                raise _invalid('The body is not valid JSON') from None
            if not isinstance(body, dict):
                raise _invalid('The JSON body must be an object')
            params = body
        unknown = sorted(set(params) - KNOWN_PARAMS)
        if unknown:
            raise _invalid('Unknown parameter: %s' % ', '.join(unknown))

        image = params.get('image')
        if hasattr(image, 'read'):
            data = image.read(MAX_IMAGE_BYTES + 1)
        elif image and isinstance(image, str):
            if image.startswith('data:'):
                image = image.partition(',')[2]
            try:
                data = base64.b64decode(''.join(image.split()), validate=True)
            except (binascii.Error, ValueError):
                raise _invalid('image is not valid base64') from None
        else:
            data = b''
        if not data:
            raise _invalid('image is required: a file in a multipart form, or base64 in JSON')
        if len(data) > MAX_IMAGE_BYTES:
            raise PhotoError('The image is larger than 25 MB', 'image_too_large', 413)
        return params, data

    def _read_options(self, params):
        preset = _choice(params, 'preset', tuple(PRESETS_BY_KEY), 'none')
        adjust = dict(PRESETS_BY_KEY[preset]['adjust'])
        for key, (low, high) in ADJUST_RANGES.items():
            adjust[key] = _number(params, key, low, high, adjust.get(key, 0))
        beauty = None
        if _flag(params, 'beauty'):
            beauty = {key: _number(params, key, 0, 100, default) for key, default in BEAUTY_DEFAULTS.items()}
        rotate = _number(params, 'rotate', 0, 270, 0)
        if rotate % 90:
            raise _invalid('rotate must be 0, 90, 180 or 270')
        return {
            'adjust': adjust,
            'beauty': beauty,
            'rotate': int(rotate),
            'flip_x': _flag(params, 'flip_x'),
            'flip_y': _flag(params, 'flip_y'),
            'max_side': int(_number(params, 'max_side', 16, photo_filter.MAX_SIDE, photo_filter.MAX_SIDE)),
        }
