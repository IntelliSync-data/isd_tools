from odoo.tests import HttpCase, TransactionCase, tagged


@tagged('post_install', '-at_install', 'isd_photo_studio')
class TestPhotoStudio(TransactionCase):

    def test_tool_card_registered(self):
        tool = self.env.ref('isd_photo_studio.isd_tool_photo_studio')
        self.assertEqual(tool.action_id.id, self.env.ref('isd_photo_studio.action_photo_studio').id)
        self.assertEqual(tool.category_id, self.env.ref('isd_tool.category_image'))
        self.assertTrue(tool.icon)


@tagged('post_install', '-at_install', 'isd_photo_studio')
class TestPhotoStudioTour(HttpCase):

    def test_studio_tour(self):
        self.start_tour('/odoo/action-isd_photo_studio.action_photo_studio', 'isd_photo_studio_tour',
                        login='admin', timeout=180)
