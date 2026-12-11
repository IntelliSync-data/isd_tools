{
    'name': 'QR Studio',
    'version': '18.0.1.0.0',
    'category': 'ISD Tools',
    'summary': 'Tạo QR Tĩnh, QR Động (/r/slug), VietQR (NAPAS 247) & Analytics trong Odoo',
    'description': """
QR Studio by IntelliSyncData for Odoo 18
=============================
- Tạo mã QR Tĩnh (URL, VietQR chuẩn EMVCo NAPAS 247, Wi-Fi, vCard, Văn bản, Email).
- Tạo & quản lý mã QR Động (/r/<slug>): đổi URL đích sau khi in, tạm dừng/kích hoạt.
- Theo dõi thống kê lượt quét (OS, trình duyệt, thiết bị, biểu đồ 7 ngày) lưu trực tiếp trên PostgreSQL.
- Tùy biến kiểu dáng, màu sắc, gradient, logo, khung viền và xuất PNG/SVG/WEBP.
    """,
    'author': 'IntelliSyncData',
    'license': 'LGPL-3',
    'depends': ['web', 'mail', 'isd_tool'],
    'data': [
        'security/security.xml',
        'security/ir.model.access.csv',
        'views/qr_code_views.xml',
        'views/qr_templates.xml',
        'data/isd_tool_data.xml',
    ],
    'assets': {
        'web.assets_backend': [
            'isd_qr_studio/static/src/qr_studio_client/*',
        ],
    },
    'application': True,
    'installable': True,
    'auto_install': False,
}
