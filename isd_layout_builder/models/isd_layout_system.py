from odoo import api, fields, models


class IsdLayoutSystem(models.Model):
    _name = 'isd.layout.system'
    _description = 'Layout System Frame'
    _order = 'no asc'

    layout_type_id = fields.Many2one(
        comodel_name='isd.layout.type',
        string='Layout Type',
        required=True,
        ondelete='cascade',
    )
    no = fields.Integer(string='No.')
    frame_type = fields.Selection(
        selection=[('image', 'Image'), ('qr', 'QR')],
        string='Type',
        default='image',
    )
    name = fields.Char(
        string='Name',
        compute='_compute_name',
        store=True,
    )
    is_qr = fields.Boolean(
        string='Is QR',
        compute='_compute_is_qr',
        store=True,
    )
    x = fields.Float(string='Left (X)')
    y = fields.Float(string='Top (Y)')
    width = fields.Float(string='Width')
    height = fields.Float(string='Height')

    @api.depends('frame_type')
    def _compute_name(self):
        for rec in self:
            rec.name = 'rect' if rec.frame_type == 'qr' else 'image'

    @api.depends('frame_type')
    def _compute_is_qr(self):
        for rec in self:
            rec.is_qr = rec.frame_type == 'qr'

    # A frame typed into the Frame List keeps the layout's ratio: change the
    # width and the height follows, change the height and the width follows
    @api.onchange('width')
    def _onchange_width_keep_ratio(self):
        for rec in self:
            ratio = rec._layout_ratio()
            if ratio and rec.width > 0:
                rec.height = round(rec.width * ratio[1] / ratio[0], 2)

    @api.onchange('height')
    def _onchange_height_keep_ratio(self):
        for rec in self:
            ratio = rec._layout_ratio()
            if ratio and rec.height > 0:
                rec.width = round(rec.height * ratio[0] / ratio[1], 2)

    @api.onchange('frame_type')
    def _onchange_frame_type_keep_ratio(self):
        for rec in self:
            if rec.frame_type == 'qr':
                if rec.width > 0:
                    rec.height = rec.width
            else:
                ratio = rec._layout_ratio()
                if ratio and rec.width > 0:
                    rec.height = round(rec.width * ratio[1] / ratio[0], 2)

    def _layout_ratio(self):
        """(width, height) this frame must keep, or None for a QR frame.

        The form passes the ratio as typed in the context, since the row does
        not know its layout's unsaved values; otherwise it comes from the layout.
        """
        self.ensure_one()
        if self.frame_type == 'qr':
            return None
        ratio = self.env.context.get('isd_frame_ratio')
        if not ratio and self.layout_type_id:
            ratio = (self.layout_type_id.frame_ratio_w, self.layout_type_id.frame_ratio_h)
        if ratio and len(ratio) == 2 and all(isinstance(v, int) and v > 0 for v in ratio):
            return tuple(ratio)
        return None
