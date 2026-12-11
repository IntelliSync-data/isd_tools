# -*- coding: utf-8 -*-
{
    'name': 'PDF Studio',
    'version': '18.0.1.0.0',
    'category': 'ISD Tools',
    'summary': 'Bộ 21 công cụ xử lý PDF 100% Client-Side: PDF sang Word, Ghép, Tách, Nén, Ký tên, Watermark & OCR Tiếng Việt',
    'description': """
PDF Studio by IntelliSyncData for Odoo 18
=========================================
Tích hợp trọn bộ 21 công cụ PDF bảo mật 100% Client-Side vào Hub IntelliSyncData Tools:
- Chuyển PDF sang Word (.docx & .md), Ảnh sang PDF, PDF sang Ảnh (ZIP)
- Ghép, Tách, Nén, Khóa/Mở khóa AES, Xoay, Cắt lề, Đánh số trang
- Ký PDF, Đóng dấu Watermark, Xóa Metadata, Che thông tin nhạy cảm (Redact)
- OCR Tiếng Việt ngay trên trình duyệt (Tesseract WebAssembly)
    """,
    'author': 'IntelliSyncData',
    'license': 'LGPL-3',
    'depends': ['web', 'isd_tool'],
    'data': [
        'security/security.xml',
        'views/pdf_studio_actions.xml',
        'data/isd_tool_data.xml',
    ],
    'assets': {
        'web.assets_backend': [
            'isd_pdf_studio/static/src/pdf_studio_client/*',
        ],
    },
    'application': True,
    'installable': True,
    'auto_install': False,
}
