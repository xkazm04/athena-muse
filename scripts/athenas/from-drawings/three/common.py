"""What the three share: reading a drawing, and writing data files a being can load."""
import base64, gzip, io, os, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd

ROOT = Path(__file__).resolve().parents[4]
FORMS = Path(os.environ.get("ATHENA_IDEAS", ROOT / "docs/local/athena-ideas")) / "originals/forms"
BEINGS = ROOT / "apps/desktop/public/athenas/beings"
PICTURES = ROOT / "docs/concepts/athenas/pictures"
Y, X = np.mgrid[0:1402, 0:1122].astype(np.float32)


def drawing(name):
    return np.asarray(Image.open(FORMS / f"{name}.png").convert("RGB")).astype(np.float32) / 255


def blur(a, s):
    return nd.gaussian_filter(a, (s, s, 0) if a.ndim == 3 else s)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def fill(img, hole, s=6, rounds=9):
    """Paints over `hole` with what lies around it, from coarse to fine."""
    out, keep = img.copy(), (~hole).astype(np.float32)
    done = np.zeros(hole.shape, bool)
    for i in range(rounds):
        r = s * 1.7**i
        w = blur(keep, r)
        ok = hole & ~done & (w > 0.08)
        for c in range(img.shape[2]):
            out[..., c][ok] = (blur(img[..., c] * keep, r) / np.maximum(w, 1e-6))[ok]
        done |= ok
    return out


def _js(being, name, text):
    d = BEINGS / being / "data"
    d.mkdir(parents=True, exist_ok=True)
    (d / f"{name}.js").write_text(
        f"(window.AVATAR_DATA=window.AVATAR_DATA||{{}})['{being}/{name}']='{text}';\n", encoding="utf8", newline="\n")
    print(f"{being}/{name} {len(text) // 1024} kB")


def webp(img, q=92):
    b = io.BytesIO()
    a = (np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(a).save(b, "WEBP", quality=q, method=6, exact=True)
    return base64.b64encode(b.getvalue()).decode()


def picture(being, name, img, q=92):
    _js(being, name, webp(img, q))


def numbers(being, name, arr):
    _js(being, name, base64.b64encode(gzip.compress(arr.tobytes(), 9, mtime=0)).decode())


def reference(being, src):
    (PICTURES / f"{being}.js").write_text(
        f"(window.AVATAR_DATA=window.AVATAR_DATA||{{}})['picture/{being}']='{webp(drawing(src), 95)}';\n",
        encoding="utf8", newline="\n")


def peaks(lum, size=5, least=0.1, border=2):
    m = (lum == nd.maximum_filter(lum, size)) & (lum > least)
    m[:border] = m[-border:] = False
    m[:, :border] = m[:, -border:] = False
    y, x = np.nonzero(m)
    return x, y


def beside(e):
    """Beside an eye its two edges meet in the corner: a jump to 0 would open a hole in the columns between."""
    xs = np.arange(len(e))
    have = xs[e[:, 1] > 0]
    near = have[np.abs(have[None] - xs[:, None]).argmin(1)]
    return np.where((e[:, 1] > 0)[:, None], e, e[near].mean(1, keepdims=True)).astype(np.float32)


def edges(being, name, hole, eyes):
    """Upper and lower edge of each eye, column by column, as two numbers per column."""
    e = np.zeros((1122, 2), np.float32)
    for a, b in eyes:
        for x in range(a, b):
            y = np.nonzero(hole[:, x])[0]
            if len(y):
                e[x] = y.min() - 0.5, y.max() + 0.5
        xs = np.arange(a, b)
        ok = e[a:b, 1] > 0
        for c in range(2):
            e[a:b, c] = nd.gaussian_filter1d(np.interp(xs, xs[ok], e[a:b, c][ok]), 2.0)
        print("eye", xs[ok][0], xs[ok][-1], e[(a + b) // 2])
    numbers(being, name, beside(e))
