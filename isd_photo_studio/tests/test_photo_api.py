import base64
import io
import json
import re
from datetime import timedelta
from unittest.mock import patch

from PIL import Image, ImageCms

from odoo import fields
from odoo.exceptions import AccessError, UserError
from odoo.tests import HttpCase, TransactionCase, new_test_user, tagged
from odoo.tools import file_open, mute_logger

from ..services import photo_filter, presets

if photo_filter.available():
    import numpy as np


def photo(size=(60, 40), color=(200, 120, 80), fmt='JPEG', mode='RGB', **options):
    out = io.BytesIO()
    Image.new(mode, size, color).save(out, fmt, **options)
    return out.getvalue()


def read(content):
    return Image.open(io.BytesIO(content))


@tagged('post_install', '-at_install', 'isd_photo_studio')
class TestPhotoFilter(TransactionCase):

    def test_same_presets_as_the_studio(self):
        """presets.py and presets.js must not drift apart."""
        with file_open('isd_photo_studio/static/src/js/presets.js') as source:
            js = source.read()
        found = [
            {'key': key, 'label': label,
             'adjust': {name: int(value) for name, value in re.findall(r'(\w+): (-?\d+)', adjust)}}
            for key, label, adjust in re.findall(r'\{ key: "(\w+)", label: "([^"]+)", adjust: \{(.*?)\} \}', js)
        ]
        self.assertEqual(found, presets.PRESETS)
        sliders = {key: (int(low), int(high)) for key, low, high in
                   re.findall(r'\{ key: "(\w+)", label: "[^"]+", min: (-?\d+), max: (\d+) \}', js)}
        self.assertEqual(sliders, presets.ADJUST_RANGES)

    def test_neutral_settings_keep_the_pixels(self):
        pixels = np.random.default_rng(3).integers(0, 256, (30, 50, 3), dtype=np.uint8)
        self.assertTrue((photo_filter.color_filter(pixels, {}) == pixels).all())

    def test_strips_leave_no_seam(self):
        pixels = np.random.default_rng(3).integers(0, 256, (90, 70, 3), dtype=np.uint8)
        adjust = {'sharpen': 60, 'contrast': 20, 'vignette': 30, 'grain': 30, 'vibrance': 20}
        beauty = {'smooth': 70, 'whiten': 30, 'rosy': 20}
        whole = photo_filter.color_filter(pixels, adjust), photo_filter.beautify(pixels, **beauty)
        with patch.object(photo_filter, 'STRIP_ROWS', 7):
            strips = photo_filter.color_filter(pixels, adjust), photo_filter.beautify(pixels, **beauty)
        for one, other in zip(whole, strips):
            self.assertTrue((one == other).all())

    def test_beauty_smooths_skin_only(self):
        noise = np.random.default_rng(3).normal(0, 8, (200, 200, 1))
        picture = np.zeros((200, 200, 3)) + (224, 172, 138)
        picture[:, 100:] = (60, 110, 190)
        picture = np.clip(picture + noise, 0, 255).astype(np.uint8)
        result = photo_filter.beautify(picture, smooth=100, whiten=0, rosy=0)
        skin, sky = np.s_[20:180, 20:80], np.s_[20:180, 120:180]
        self.assertLess(result[skin].std(axis=(0, 1)).max(), picture[skin].std(axis=(0, 1)).max() * 0.6)
        self.assertTrue((result[sky] == picture[sky]).all())

    def test_input_orientation_profile_and_transparency(self):
        exif = Image.Exif()
        exif[0x0112] = 6  # taken with the phone upright
        self.assertEqual(photo_filter.open_image(photo((60, 40), exif=exif)).size, (40, 60))

        profile = ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()
        pixel = photo_filter.open_image(photo(fmt='PNG', icc_profile=profile)).getpixel((5, 5))
        self.assertTrue(all(abs(a - b) <= 2 for a, b in zip(pixel, (200, 120, 80))))
        photo_filter.open_image(photo(icc_profile=b'broken'))

        clear = photo(fmt='PNG', mode='RGBA', color=(10, 20, 30, 0))
        result = photo_filter.process(clear, {'contrast': 10})
        self.assertEqual(read(photo_filter.encode_image(result, 'png')).convert('RGBA').getpixel((0, 0))[3], 0)
        self.assertEqual(read(photo_filter.encode_image(result, 'jpeg')).getpixel((0, 0)), (255, 255, 255))

    def test_transform_turns_clockwise(self):
        image = Image.new('RGB', (4, 2))
        image.putpixel((0, 0), (255, 0, 0))
        turned = photo_filter.transform(image, rotate=90)
        self.assertEqual((turned.size, turned.getpixel((1, 0))), ((2, 4), (255, 0, 0)))
        self.assertEqual(photo_filter.transform(image, flip_x=True).getpixel((3, 0)), (255, 0, 0))

    def test_too_many_pixels(self):
        with patch.object(photo_filter, 'MAX_PIXELS', 1000), self.assertRaises(photo_filter.PhotoError) as caught:
            photo_filter.open_image(photo())
        self.assertEqual(caught.exception.status, 413)


@tagged('post_install', '-at_install', 'isd_photo_studio')
class TestPhotoApiToken(TransactionCase):

    def setUp(self):
        super().setUp()
        self.Token = self.env['isd.photo.api.token'].with_user(self.env.ref('base.user_admin'))

    def test_limited_and_unlimited(self):
        limited = self.Token.generate('App', 7)
        forever = self.Token.generate('Server', False)
        record = self.Token._authenticate(limited)
        self.assertEqual(record.name, 'App')
        self.assertTrue(record.last_used_at)
        self.assertFalse(self.Token._authenticate(forever).expires_at)

        later = fields.Datetime.now() + timedelta(days=8)
        with patch.object(fields.Datetime, 'now', lambda *a: later):
            self.assertFalse(self.Token._authenticate(limited))
            self.assertTrue(self.Token._authenticate(forever))

    def test_revoked(self):
        token = self.Token.generate('App', False)
        self.Token._authenticate(token).with_user(self.env.ref('base.user_admin')).action_revoke()
        self.assertFalse(self.Token._authenticate(token))

    def test_the_key_is_not_stored(self):
        token = self.Token.generate('App', 7)
        record = self.Token.search([('name', '=', 'App')], limit=1)
        stored = record.sudo().read()[0]
        self.assertNotIn(token, str(stored))
        with self.assertRaises(AccessError):
            record.read(['token_hash'])

    def test_bad_input(self):
        for name, days in (('', 7), ('App', -1), ('App', 99999), ('App', 'x')):
            with self.assertRaises(UserError):
                self.Token.generate(name, days)
        self.assertFalse(self.Token._authenticate(''))
        self.assertFalse(self.Token._authenticate('isdps_nope'))

    def test_only_administrators_make_tokens(self):
        user = new_test_user(self.env, 'photo_employee', groups='base.group_user')
        Token = self.env['isd.photo.api.token'].with_user(user)
        with self.assertRaises(AccessError):
            Token.generate('App', 7)
        data = Token.get_docs_data()
        self.assertFalse(data['can_manage'])
        self.assertEqual(data['tokens'], [])
        self.assertTrue(data['presets'])


@tagged('post_install', '-at_install', 'isd_photo_studio')
class TestPhotoApi(HttpCase):

    def setUp(self):
        super().setUp()
        self.token = self.env['isd.photo.api.token'].sudo().generate('Test', False)
        self.headers = {'Authorization': 'Bearer ' + self.token}

    def call(self, data=None, image=None, headers=None, **kwargs):
        return self.url_open('/api/photo/filter', data=data or {},
                             files={'image': ('a.jpg', image or photo())}, headers=headers or self.headers, **kwargs)

    def assertRefused(self, response, status, code):
        self.assertEqual((response.status_code, response.json()['error_code']), (status, code), response.text)

    def test_photo_in_photo_out(self):
        response = self.call({'preset': 'bw'})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.headers['Content-Type'], 'image/jpeg')
        self.assertEqual(response.headers['Access-Control-Allow-Origin'], '*')
        self.assertNotIn('session_id', response.headers.get('Set-Cookie', ''))
        result = read(response.content)
        self.assertEqual((result.format, result.size), ('JPEG', (60, 40)))
        red, green, blue = result.getpixel((30, 20))
        self.assertTrue(max(red, green, blue) - min(red, green, blue) <= 2, 'black and white')

    def test_own_values_replace_those_of_the_preset(self):
        result = read(self.call({'preset': 'bw', 'saturation': '0', 'format': 'png'}).content)
        self.assertEqual(result.format, 'PNG')
        red, _green, blue = result.getpixel((30, 20))
        self.assertGreater(red - blue, 60)

    def test_size_rotation_beauty(self):
        response = self.call({'max_side': '30', 'rotate': '90', 'beauty': 'true', 'smooth': '80', 'format': 'webp'})
        result = read(response.content)
        self.assertEqual((result.format, result.size), ('WEBP', (20, 30)))

    def test_json_base64(self):
        body = {'image': 'data:image/jpeg;base64,' + base64.b64encode(photo()).decode(), 'preset': 'warm',
                'response': 'base64', 'flip_x': True, 'contrast': 10}
        response = self.url_open('/api/photo/filter', data=json.dumps(body),
                                 headers={**self.headers, 'Content-Type': 'application/json'})
        answer = response.json()
        self.assertTrue(answer['success'], answer)
        self.assertEqual((answer['data']['mimetype'], answer['data']['width']), ('image/jpeg', 60))
        self.assertEqual(read(base64.b64decode(answer['data']['image'])).size, (60, 40))

    def test_token_needed(self):
        self.assertRefused(self.call(headers={'X-None': '1'}), 401, 'missing_token')
        self.assertRefused(self.call(headers={'Authorization': 'Bearer nope'}), 401, 'unauthorized')
        self.env['isd.photo.api.token'].sudo().search([('name', '=', 'Test')]).action_revoke()
        self.assertRefused(self.call(), 401, 'unauthorized')

    def test_bad_parameters(self):
        for data in ({'contrast': '101'}, {'contrast': 'abc'}, {'contrast': 'nan'}, {'sharpen': '-1'},
                     {'preset': 'nope'}, {'contrst': '5'}, {'rotate': '45'}, {'format': 'gif'}, {'beauty': 'maybe'},
                     {'max_side': '99999'}):
            with self.subTest(data=data):
                self.assertRefused(self.call(data), 400, 'validation_error')
        self.assertRefused(self.call(image=b'not a photo'), 415, 'unsupported_image')
        good = photo()
        with patch('PIL.ImageFile.ImageFile.load', side_effect=OSError('broken data stream')):
            self.assertRefused(self.call(image=good), 400, 'invalid_image')
        for body in ('{', '[]', '{"preset": "bw"}', '{"image": "***"}', '{"image": 5}'):
            with self.subTest(body=body):
                self.assertRefused(self.url_open(
                    '/api/photo/filter', data=body,
                    headers={**self.headers, 'Content-Type': 'application/json'}), 400, 'validation_error')

    @mute_logger('odoo.addons.isd_photo_studio.controllers.api')
    def test_server_side_trouble(self):
        with patch.object(photo_filter, 'np', None):
            self.assertRefused(self.call(), 503, 'unavailable')
        with patch.object(photo_filter, 'process', side_effect=ValueError('boom')):
            response = self.call()
        self.assertRefused(response, 500, 'server_error')
        self.assertNotIn('boom', response.text)

    def test_presets_list(self):
        answer = self.url_open('/api/photo/presets', headers=self.headers).json()
        self.assertEqual([p['key'] for p in answer['data']['presets']], [p['key'] for p in presets.PRESETS])
        self.assertEqual(self.url_open('/api/photo/presets').status_code, 401)

    def test_browser_preflight(self):
        response = self.opener.options(self.base_url() + '/api/photo/filter')
        self.assertIn('Authorization', response.headers['Access-Control-Allow-Headers'])

    def test_docs_page(self):
        self.start_tour('/odoo/action-isd_photo_studio.action_photo_studio_api_docs', 'isd_photo_studio_api_tour',
                        login='admin')
        token = self.env['isd.photo.api.token'].search([('name', '=', 'Tour app')])
        self.assertEqual(len(token), 1)
        self.assertFalse(token.expires_at)
        self.assertTrue(token.revoked)
