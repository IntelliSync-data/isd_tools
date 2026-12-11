{
    'name': 'ISD Photo Studio',
    'version': '18.0.1.1.0',
    'category': 'ISD Tools',
    'summary': 'Chỉnh ảnh ngay trên trình duyệt: sáng/tối, màu, bộ lọc, làm mịn da & làm đẹp 1 chạm, '
               'không cần dịch vụ AI trả phí',
    'description': """
ISD Photo Studio
================
Photo editor chạy hoàn toàn trên trình duyệt của người dùng (WebGL + Canvas):

* Chỉnh cơ bản: phơi sáng, độ sáng, tương phản, vùng sáng/tối, bão hoà, độ rực, nhiệt màu, tint,
  độ nét, làm phai, vignette, hạt film
* Bộ lọc dựng sẵn kiểu app chỉnh ảnh
* Làm đẹp 1 chạm: tìm khuôn mặt (MediaPipe Face Landmarker, chạy local, không gọi internet),
  làm mịn da giữ chi tiết (guided filter), sáng da, hồng da, sắc mắt
* Xoay / lật, so sánh Trước - Sau, xem trước và tải PNG/JPG
* API cho hệ thống khác: gửi ảnh, nhận ảnh đã áp bộ lọc, dùng token có hạn hoặc vô hạn
    """,
    'author': 'IntelliSyncData',
    'website': 'https://intellisyncdata.com',
    'license': 'LGPL-3',
    'depends': ['web', 'isd_tool'],
    'data': [
        'security/ir.model.access.csv',
        'views/photo_studio_views.xml',
        'data/isd_tool_data.xml',
    ],
    'assets': {
        'web.assets_backend': [
            'isd_photo_studio/static/src/js/*.js',
            'isd_photo_studio/static/src/studio/*',
            'isd_photo_studio/static/src/api_docs/*',
        ],
        'web.assets_tests': [
            'isd_photo_studio/static/tests/tours/*.js',
        ],
    },
    'installable': True,
    'application': True,
    'auto_install': False,
}
