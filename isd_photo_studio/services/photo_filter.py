"""The studio's filters on the server, for the API.

``color_filter`` follows the fragment shader of static/src/js/gl_renderer.js step by step, and
``beautify`` follows static/src/js/beauty.js for a photo where no face was found: the server has no
face detection, so the skin is told by its colour only.

Big photos are worked on in strips of rows, which keeps the memory of a worker low.
"""
import io
import math

from PIL import Image, ImageCms, ImageOps
from PIL import WebPImagePlugin  # noqa: F401 - Odoo keeps Pillow from loading it by itself

try:
    import numpy as np
except ImportError:  # not in Odoo's own requirements: the API answers 503 until it is installed
    np = None

MAX_SIDE = 4096
MAX_PIXELS = 60_000_000  # refuses "decompression bombs" before any pixel is decoded
STRIP_ROWS = 256
LOW_SIZE = 1024
INPUT_FORMATS = ('JPEG', 'PNG', 'WEBP')
OUTPUT_FORMATS = {
    'jpeg': ('JPEG', 'image/jpeg', 'jpg'),
    'png': ('PNG', 'image/png', 'png'),
    'webp': ('WEBP', 'image/webp', 'webp'),
}


class PhotoError(Exception):
    """The caller sent something that cannot be processed."""

    def __init__(self, message, code='invalid_image', status=400):
        super().__init__(message)
        self.code = code
        self.status = status


def available():
    return np is not None


# ---------------------------------------------------------------- in / out

def open_image(data, max_side=MAX_SIDE):
    """Bytes -> upright sRGB image, 'RGB' or 'RGBA', at most ``max_side`` on its long side."""
    try:
        image = Image.open(io.BytesIO(data), formats=INPUT_FORMATS)
    except Image.DecompressionBombError:
        raise PhotoError('The image has too many pixels', 'image_too_large', 413) from None
    except Exception:  # noqa: BLE001 - Pillow raises many kinds on a broken file
        raise PhotoError('Not a readable JPG, PNG or WEBP image', 'unsupported_image', 415) from None
    if image.width * image.height > MAX_PIXELS:
        raise PhotoError('The image has too many pixels (max %d megapixels)' % (MAX_PIXELS // 1_000_000),
                         'image_too_large', 413)
    try:
        image.draft(None, (max_side, max_side))  # JPEG: decode straight to a smaller size when it can
        image.load()
        profile = image.info.get('icc_profile')
        image = ImageOps.exif_transpose(image)
    except Exception:  # noqa: BLE001
        raise PhotoError('The image file is damaged', 'invalid_image') from None
    has_alpha = image.mode in ('RGBA', 'LA', 'PA') or 'transparency' in image.info
    image = _to_srgb(image, profile, 'RGBA' if has_alpha else 'RGB')
    if max(image.size) > max_side:
        scale = max_side / max(image.size)
        image = image.resize((max(1, round(image.width * scale)), max(1, round(image.height * scale))),
                             Image.Resampling.LANCZOS)
    return image


def _to_srgb(image, profile, mode):
    """Phones save in wider colour spaces (Display P3): browsers convert them, so do we."""
    if profile and image.mode in ('RGB', 'RGBA', 'CMYK'):
        try:
            return ImageCms.profileToProfile(
                image, ImageCms.ImageCmsProfile(io.BytesIO(profile)), ImageCms.createProfile('sRGB'),
                outputMode=mode if image.mode != 'CMYK' else 'RGB').convert(mode)
        except (ImageCms.PyCMSError, OSError, ValueError):
            pass  # a broken profile is no reason to refuse the photo
    return image.convert(mode)


def encode_image(image, fmt='jpeg', quality=92):
    """No EXIF is written back, so the position where a photo was taken does not leak."""
    pil_format = OUTPUT_FORMATS[fmt][0]
    if pil_format == 'JPEG' and image.mode == 'RGBA':
        flat = Image.new('RGB', image.size, (255, 255, 255))
        flat.paste(image, mask=image.getchannel('A'))
        image = flat
    out = io.BytesIO()
    options = {} if pil_format == 'PNG' else {'quality': quality}
    image.save(out, pil_format, **options)
    return out.getvalue()


def transform(image, rotate=0, flip_x=False, flip_y=False):
    """Mirror first, then turn clockwise, as the studio does."""
    if flip_x:
        image = image.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    if flip_y:
        image = image.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    turn = {90: Image.Transpose.ROTATE_270, 180: Image.Transpose.ROTATE_180,
            270: Image.Transpose.ROTATE_90}.get(rotate)
    return image.transpose(turn) if turn is not None else image


def process(data, adjust=None, beauty=None, rotate=0, flip_x=False, flip_y=False, max_side=MAX_SIDE):
    """The whole pipeline. ``beauty`` is None or a dict smooth/whiten/rosy (0..100)."""
    image = transform(open_image(data, max_side), rotate, flip_x, flip_y)
    alpha = image.getchannel('A') if image.mode == 'RGBA' else None
    pixels = np.asarray(image.convert('RGB'))
    if beauty:
        pixels = beautify(pixels, **beauty)
    if any((adjust or {}).values()):
        pixels = color_filter(pixels, adjust)
    result = Image.fromarray(pixels)
    if alpha is not None:
        result.putalpha(alpha)
    return result


# ---------------------------------------------------------------- colour filter

def _to_bytes(values):
    return (np.clip(values, 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8)


def _smoothstep(low, high, x):
    t = np.clip((x - low) / (high - low), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _luma(c):
    return (c[..., 0] * 0.2126 + c[..., 1] * 0.7152 + c[..., 2] * 0.0722)[..., None]


def _shifted_mean(pixels, rows, radius):
    """Mean of the 4 neighbours at ``radius`` pixels (may be fractional, read like a linear texture)."""
    height, width = pixels.shape[:2]
    near = math.floor(radius)
    part = radius - near
    total = 0.0
    for distance, weight in ((near, 1.0 - part), (near + 1, part)):
        if not weight:
            continue
        for sign in (-1, 1):
            by_row = pixels[np.clip(rows + sign * distance, 0, height - 1)]
            by_col = pixels[rows][:, np.clip(np.arange(width) + sign * distance, 0, width - 1)]
            total = total + (by_row.astype(np.float32) + by_col) * np.float32(weight)
    return total / np.float32(4 * 255)


def color_filter(pixels, adjust):
    """uint8 (h, w, 3) -> uint8 (h, w, 3). ``adjust``: slider values, the missing ones are 0."""
    a = {key: float(value) / 100.0 for key, value in adjust.items()}
    height, width = pixels.shape[:2]
    out = np.empty_like(pixels)
    radius = max(1.0, max(width, height) / 1600.0)
    grain = np.random.default_rng(1)  # same photo + same settings = same result
    for top in range(0, height, STRIP_ROWS):
        rows = np.arange(top, min(height, top + STRIP_ROWS))
        out[rows] = _to_bytes(_color_strip(pixels, rows, a.get, radius, grain))
    return out


def _color_strip(pixels, rows, get, radius, grain):
    height, width = pixels.shape[:2]
    c = pixels[rows].astype(np.float32) / np.float32(255.0)

    if get('sharpen', 0.0) > 0:
        c += (c - _shifted_mean(pixels, rows, radius)) * np.float32(get('sharpen') * 1.6)

    exposure, brightness = get('exposure', 0.0), get('brightness', 0.0)
    if exposure:
        c *= np.float32(2.0 ** (exposure * 1.2))
    np.maximum(c, 0.0, out=c)
    if brightness:
        c = np.power(c, np.float32(2.0 ** (-brightness * 0.75)))

    shadows, highlights = get('shadows', 0.0), get('highlights', 0.0)
    if shadows or highlights:
        luma = _luma(c)
        c += np.float32(shadows * 0.3) * (1.0 - _smoothstep(0.0, 0.55, luma))
        c += np.float32(highlights * 0.3) * _smoothstep(0.45, 1.0, luma)

    contrast = get('contrast', 0.0)
    if contrast:
        c = (c - 0.5) * np.float32(1.0 + contrast * (0.9 if contrast > 0 else 0.7)) + 0.5

    temperature, tint = get('temperature', 0.0), get('tint', 0.0)
    c[..., 0] += np.float32(temperature * 0.10)
    c[..., 2] -= np.float32(temperature * 0.10)
    c[..., 1] -= np.float32(tint * 0.08)

    saturation, vibrance = get('saturation', 0.0), get('vibrance', 0.0)
    if saturation or vibrance:
        luma = _luma(c)
        c = luma + (c - luma) * np.float32(1.0 + saturation)
        spread = np.clip(c.max(axis=-1, keepdims=True) - c.min(axis=-1, keepdims=True), 0.0, 1.0)
        c = luma + (c - luma) * (1.0 + np.float32(vibrance * 1.3) * (1.0 - spread))

    fade = get('fade', 0.0)
    if fade:
        c = c * np.float32(1.0 - fade * 0.22) + np.float32(fade * 0.11)

    vignette = get('vignette', 0.0)
    if vignette:
        x = (np.arange(width, dtype=np.float32) + 0.5) / width - 0.5
        y = (rows.astype(np.float32) + 0.5) / height - 0.5
        v = _smoothstep(0.35, 1.05, np.sqrt(x[None, :] ** 2 + y[:, None] ** 2) * 1.4142)[..., None]
        if vignette > 0:
            c = c * (1.0 - np.float32(vignette * 0.75) * v)
        else:
            c = c + (1.0 - c) * np.float32(-vignette * 0.6) * v

    if get('grain', 0.0) > 0:
        c += (grain.random((len(rows), width, 1), dtype=np.float32) - 0.5) * np.float32(get('grain') * 0.16)
    return c


# ---------------------------------------------------------------- beauty

def _box_blur(src, radius):
    """Box blur whose mean is right at the borders too."""
    radius = max(0, round(radius))
    if not radius:
        return src
    for axis in (0, 1):
        size = src.shape[axis]
        total = np.cumsum(src, axis=axis, dtype=np.float64)
        total = np.concatenate([np.zeros_like(np.take(total, [0], axis=axis)), total], axis=axis)
        index = np.arange(size)
        high = np.minimum(index + radius + 1, size)
        low = np.maximum(index - radius, 0)
        count = (high - low).reshape((-1, 1) if axis == 0 else (1, -1))
        src = ((np.take(total, high, axis=axis) - np.take(total, low, axis=axis)) / count).astype(np.float32)
    return src


def _guided_coefficients(guide, radius, eps):
    mean = _box_blur(guide, radius)
    variance = np.maximum(0.0, _box_blur(guide * guide, radius) - mean * mean)
    a = variance / (variance + np.float32(eps))
    return _box_blur(a, radius), _box_blur(mean - a * mean, radius)


def _skin_mask(low, radius):
    """Where the colour is the usual one of skin (Chai & Ngan), 0..1."""
    r, g, b = (low[..., i].astype(np.float32) for i in range(3))
    cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b
    cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b
    luma = 0.299 * r + 0.587 * g + 0.114 * b
    tolerance = 2.6
    d_cb = (cb - 108) / (11 * tolerance)
    d_cr = (cr - 150) / (10 * tolerance)
    skin = np.exp(-2.0 * (d_cb * d_cb + d_cr * d_cr))
    skin *= np.clip((luma - 25) / 30, 0, 1) * np.clip((252 - luma) / 12, 0, 1)
    return _box_blur(skin.astype(np.float32), max(1, round(radius / 2)))


def beautify(pixels, smooth=60, whiten=35, rosy=25):
    """Smoother, lighter, rosier skin. uint8 (h, w, 3) -> uint8 (h, w, 3)."""
    height, width = pixels.shape[:2]
    scale = min(1.0, LOW_SIZE / max(width, height))
    w, h = max(1, round(width * scale)), max(1, round(height * scale))
    low = pixels if scale == 1.0 else np.asarray(
        Image.fromarray(pixels).resize((w, h), Image.Resampling.LANCZOS))
    radius = max(2, round(max(w, h) * 0.012))
    skin = _skin_mask(low, radius)

    s = smooth / 100.0
    whiten, rosy = whiten / 100.0, rosy / 100.0
    amount, detail_keep = min(1.0, s * 1.15), 0.45 - 0.25 * s
    guides = [_guided_coefficients(low[..., i].astype(np.float32) / 255.0, radius, 0.0006 + 0.009 * s * s)
              for i in range(3)]
    # mask and coefficients side by side, read together: (h, w, 7)
    grid = np.stack([skin] + [g[0] for g in guides] + [g[1] for g in guides], axis=-1)

    gx = np.clip((np.arange(width) + 0.5) * scale - 0.5, 0, w - 1)
    x0 = np.floor(gx).astype(int)
    x1 = np.minimum(w - 1, x0 + 1)
    fx = (gx - x0).astype(np.float32)[None, :, None]
    out = np.empty_like(pixels)
    for top in range(0, height, STRIP_ROWS):
        rows = np.arange(top, min(height, top + STRIP_ROWS))
        gy = np.clip((rows + 0.5) * scale - 0.5, 0, h - 1)
        y0 = np.floor(gy).astype(int)
        y1 = np.minimum(h - 1, y0 + 1)
        fy = (gy - y0).astype(np.float32)[:, None, None]
        band = grid[y0] * (1 - fy) + grid[y1] * fy
        band = band[:, x0] * (1 - fx) + band[:, x1] * fx
        mask, a, b = band[..., :1], band[..., 1:4], band[..., 4:7]

        value = pixels[rows].astype(np.float32) / np.float32(255.0)
        detail = value - _shifted_mean(pixels, rows, 1.0)
        smoothed = a * value + b + detail * np.float32(detail_keep)
        c = value + (smoothed - value) * mask * np.float32(amount)
        c += mask * np.float32(whiten * 0.44) * c * (1.0 - c)
        c += mask * np.float32(rosy) * np.array([0.035, -0.012, 0.006], dtype=np.float32)
        out[rows] = _to_bytes(c)
    return out
