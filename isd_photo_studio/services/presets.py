"""Filter presets and sliders, the same values as static/src/js/presets.js.

A test compares the two files, so a change in one must be made in the other.
"""

# slider: (min, max)
ADJUST_RANGES = {
    'exposure': (-100, 100),
    'brightness': (-100, 100),
    'contrast': (-100, 100),
    'highlights': (-100, 100),
    'shadows': (-100, 100),
    'saturation': (-100, 100),
    'vibrance': (-100, 100),
    'temperature': (-100, 100),
    'tint': (-100, 100),
    'sharpen': (0, 100),
    'fade': (0, 100),
    'vignette': (-100, 100),
    'grain': (0, 100),
}

ADJUST_LABELS = {
    'exposure': 'Phơi sáng',
    'brightness': 'Độ sáng',
    'contrast': 'Tương phản',
    'highlights': 'Vùng sáng',
    'shadows': 'Vùng tối',
    'saturation': 'Bão hoà',
    'vibrance': 'Độ rực',
    'temperature': 'Nhiệt màu',
    'tint': 'Tông xanh/hồng',
    'sharpen': 'Độ nét',
    'fade': 'Làm phai',
    'vignette': 'Tối viền',
    'grain': 'Hạt film',
}

# The studio also has "eyes", which needs the face landmarks found in the browser
BEAUTY_DEFAULTS = {'smooth': 60, 'whiten': 35, 'rosy': 25}

BEAUTY_LABELS = {'smooth': 'Mịn da', 'whiten': 'Sáng da', 'rosy': 'Hồng hào'}

PRESETS = [
    {'key': 'none', 'label': 'Gốc', 'adjust': {}},
    {'key': 'clear', 'label': 'Trong trẻo',
     'adjust': {'exposure': 8, 'contrast': 10, 'vibrance': 20, 'sharpen': 20, 'shadows': 10}},
    {'key': 'warm', 'label': 'Nắng ấm',
     'adjust': {'temperature': 35, 'tint': 5, 'vibrance': 15, 'highlights': -10, 'brightness': 5}},
    {'key': 'cool', 'label': 'Mát lạnh',
     'adjust': {'temperature': -30, 'tint': -5, 'contrast': 8, 'saturation': -5}},
    {'key': 'soft', 'label': 'Dịu nhẹ',
     'adjust': {'contrast': -15, 'fade': 25, 'brightness': 8, 'saturation': -10, 'highlights': -15}},
    {'key': 'vivid', 'label': 'Rực rỡ',
     'adjust': {'contrast': 20, 'saturation': 25, 'vibrance': 25, 'sharpen': 15}},
    {'key': 'film', 'label': 'Film',
     'adjust': {'contrast': 12, 'fade': 20, 'grain': 30, 'temperature': 10, 'saturation': -12, 'vignette': 20}},
    {'key': 'vintage', 'label': 'Hoài cổ',
     'adjust': {'temperature': 30, 'tint': 10, 'fade': 35, 'contrast': -10, 'saturation': -25, 'vignette': 30,
                'grain': 20}},
    {'key': 'pink', 'label': 'Hồng pastel',
     'adjust': {'tint': 25, 'brightness': 10, 'fade': 15, 'contrast': -10, 'highlights': -10}},
    {'key': 'food', 'label': 'Món ăn',
     'adjust': {'temperature': 15, 'saturation': 20, 'vibrance': 20, 'contrast': 10, 'sharpen': 25}},
    {'key': 'moody', 'label': 'Trầm',
     'adjust': {'exposure': -10, 'contrast': 25, 'shadows': -20, 'saturation': -20, 'vignette': 35}},
    {'key': 'bw', 'label': 'Đen trắng', 'adjust': {'saturation': -100, 'contrast': 20, 'sharpen': 10}},
    {'key': 'bw_soft', 'label': 'Trắng đen mềm',
     'adjust': {'saturation': -100, 'fade': 25, 'contrast': -5, 'grain': 15}},
]

PRESETS_BY_KEY = {preset['key']: preset for preset in PRESETS}
