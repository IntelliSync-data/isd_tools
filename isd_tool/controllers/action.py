# -*- coding: utf-8 -*-
from odoo.http import request, route

from odoo.addons.web.controllers.action import Action


class IsdToolAction(Action):
    """Stop a user from opening a tool blocked for them by URL, bookmark or
    menu, not only from the hub."""

    @route()
    def load(self, action_id, context=None):
        result = super().load(action_id, context=context)
        if isinstance(result, dict):
            request.env['isd.tool']._check_action_not_blocked(result.get('id'))
        return result

    @route()
    def run(self, action_id, context=None):
        try:
            action_id = int(action_id)
        except (TypeError, ValueError):
            action_id = False
        request.env['isd.tool']._check_action_not_blocked(action_id)
        return super().run(action_id, context=context)
