import json

from lxml import etree

from odoo.exceptions import ValidationError
from odoo.tests import Form, HttpCase, TransactionCase, tagged

from ..models import layout_svg

SIZES = ('144.57', '289.13', '430.87')
NS = {'svg': 'http://www.w3.org/2000/svg'}


@tagged('post_install', '-at_install')
class TestFrameRatio(TransactionCase):

    def _layout(self, width='289.13', height='430.87', count=3, ratio=(2, 3)):
        layout = self.env['isd.layout.type'].create({
            'name': 'Ratio', 'view_box_width': width, 'view_box_height': height, 'frame_count': count,
            'frame_ratio_w': ratio[0], 'frame_ratio_h': ratio[1]})
        layout.action_init_systems()
        return layout

    def assertOnRatio(self, frame, w, h, msg=None):
        self.assertAlmostEqual(frame.height, round(frame.width * h / w, 2), places=2, msg=msg)

    def test_initialize_frames_follows_the_ratio(self):
        for width in SIZES:
            for height in SIZES:
                for ratio in ((2, 3), (3, 2), (1, 1), (4, 5)):
                    for count in (1, 2, 4):
                        layout = self._layout(width, height, count, ratio)
                        label = '%s x %s, %s photos at %s:%s' % (width, height, count, *ratio)
                        left, top, right, bottom = layout._safe_area()
                        photos = layout.system_ids.filtered(lambda f: not f.is_qr)
                        self.assertEqual(len(photos), count, label)
                        for f in layout.system_ids:
                            self.assertTrue(f.width > 0 and f.height > 0, label)
                            self.assertGreaterEqual(f.x, left - 0.01, label)
                            self.assertGreaterEqual(f.y, top - 0.01, label)
                            self.assertLessEqual(f.x + f.width, right + 0.01, label)
                            self.assertLessEqual(f.y + f.height, bottom + 0.01, label)
                        for f in photos:
                            self.assertOnRatio(f, *ratio, msg=label)
                        for a in layout.system_ids:
                            for b in layout.system_ids:
                                if a.id < b.id:
                                    overlap = (a.x < b.x + b.width - 0.01 and b.x < a.x + a.width - 0.01
                                               and a.y < b.y + b.height - 0.01 and b.y < a.y + a.height - 0.01)
                                    self.assertFalse(overlap, '%s: #%s and #%s overlap' % (label, a.no, b.no))
                        qr = layout.system_ids.filtered('is_qr')
                        self.assertEqual(qr.width, qr.height, label)

    def test_changing_the_ratio_keeps_the_width(self):
        layout = self._layout(ratio=(2, 3))
        photos = layout.system_ids.filtered(lambda f: not f.is_qr)
        photos.write({'width': 60, 'height': 90})
        qr = layout.system_ids.filtered('is_qr')
        qr_size = qr.width
        layout.write({'frame_ratio_w': 2, 'frame_ratio_h': 2})
        self.assertEqual(photos.mapped('width'), [60] * 3)
        self.assertEqual(photos.mapped('height'), [60] * 3)
        self.assertEqual((qr.width, qr.height), (qr_size, qr_size))

    def test_form_keeps_the_ratio(self):
        layout = self._layout(ratio=(2, 3))
        with Form(layout) as form:
            with form.system_ids.edit(0) as line:
                line.width = 40
                self.assertEqual(line.height, 60)
                line.height = 90
                self.assertEqual(line.width, 60)
            # A new ratio, not saved yet: the lines follow it, width fixed
            form.frame_ratio_w = 3
            form.frame_ratio_h = 2
            with form.system_ids.edit(0) as line:
                self.assertEqual((line.width, line.height), (60, 40))
                line.width = 30
                self.assertEqual(line.height, 20)
        first = layout.system_ids.sorted('no')[0]
        self.assertEqual((first.width, first.height), (30, 20))

    def test_qr_is_not_forced(self):
        layout = self._layout(ratio=(2, 3))
        qr = layout.system_ids.filtered('is_qr')
        with Form(layout) as form:
            with form.system_ids.edit(len(layout.system_ids) - 1) as line:
                self.assertEqual(line.frame_type, 'qr')
                line.width = 25
                self.assertEqual(line.height, qr.height)

    def test_ratio_is_whole_numbers_from_one(self):
        layout = self._layout(ratio=(2, 3))
        for bad in ((0, 3), (2, 0), (-2, 3), (0, 0)):
            with self.assertRaises(ValidationError):
                with self.env.cr.savepoint():
                    layout.write({'frame_ratio_w': bad[0], 'frame_ratio_h': bad[1]})
        # A new layout starts at 3:2
        fresh = self.env['isd.layout.type'].create({
            'name': 'Fresh', 'view_box_width': '289.13', 'view_box_height': '430.87'})
        self.assertEqual((fresh.frame_ratio_w, fresh.frame_ratio_h), (3, 2))

    def test_svg_carries_name_and_ratio(self):
        layout = self._layout(ratio=(2, 3))
        root = etree.fromstring(layout_svg.build_svg(layout))
        data = json.loads(root.find('svg:metadata[@id="isd-layout"]', NS).text)
        self.assertEqual(data['name'], 'Ratio')
        self.assertEqual(data['frame_ratio'], {'width': 2, 'height': 3})


@tagged('post_install', '-at_install')
class TestFrameRatioEditor(HttpCase):

    def test_ratio_in_the_browser(self):
        layout = self.env['isd.layout.type'].create({
            'name': 'Ratio Tour', 'view_box_width': '289.13', 'view_box_height': '430.87', 'frame_count': 3,
            'frame_ratio_w': 2, 'frame_ratio_h': 3})
        layout.action_init_systems()
        self.start_tour('/odoo/action-isd_layout_builder.action_isd_layout_type/%s' % layout.id,
                        'isd_layout_ratio_tour', login='admin')
        layout.invalidate_recordset()
        photos = layout.system_ids.filtered(lambda f: not f.is_qr).sorted('no')
        # Typed 40 into the first width, the ratio went to 2:2, then the right
        # edge was dragged out in the preview: wider, and still square
        self.assertGreater(photos[0].width, 40)
        for f in photos:
            self.assertEqual(f.width, f.height)
