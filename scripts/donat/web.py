"""Ubah hasil render dan peta jadi file ringan untuk web. argv: folder_peta folder_public"""
import sys, json
from PIL import Image, ImageEnhance
import numpy as np
P, O = sys.argv[1:3]
def grade(im, c=1.08, s=1.06, g=1.0):   # sedikit kontras dan warna, latar transparan tidak berubah
    a = im.getchannel("A") if im.mode == "RGBA" else None; r = im.convert("RGB")
    r = ImageEnhance.Color(ImageEnhance.Contrast(r).enhance(1)).enhance(s); x = np.asarray(r)/255.; x = np.clip((x-.42)*c+.42, 0, 1)**g
    r = Image.fromarray((x*255+.5).astype(np.uint8))
    if a: r.putalpha(a)
    return r
def potong(im, box=(90, 120, 850, 700)):
    """Potong rapat, hangatkan warna bayangan, dan pudarkan pinggirnya supaya kotak gambar tidak kelihatan."""
    a = np.asarray(im.crop(box)).astype(np.float32); h, w = a.shape[:2]; y, x = np.mgrid[0:h, 0:w]
    d = np.minimum(np.minimum(x/90, (w-1-x)/200), np.minimum(y/90, (h-1-y)/110)); k = np.clip(d, 0, 1); k = k*k*(3-2*k)
    al = a[..., 3]/255.; solid = np.clip(a[..., :3].max(-1)/26 - .2, 0, 1)[..., None]*(al > .12)[..., None]
    a[..., :3] = a[..., :3]*solid + np.array([74, 34, 24], np.float32)*(1-solid)
    shade = np.clip(al-.03, 0, 1)*.8*k; a[..., 3] = 255*(al*solid[..., 0] + shade*(1-solid[..., 0]))
    return Image.fromarray(a.round().clip(0, 255).astype(np.uint8))
def meja(im):
    """Samakan warna meja dengan maroon brand (#5B0F1A) tanpa mengubah donatnya."""
    x = np.asarray(im.convert("RGB")).astype(np.float32)/255.; r, g, b = x[..., 0], x[..., 1], x[..., 2]
    m = np.clip((r - 3.0*np.maximum(g, b))/(.25*r+1e-3) + 1, 0, 1)[..., None]   # merah pekat = meja
    l = r[..., None]/.36; t = np.array([91, 15, 26], np.float32)/255.*np.clip(l, 0, 1.45)
    return Image.fromarray(((x*(1-m)+t*m)*255).round().clip(0, 255).astype(np.uint8))
for n in json.load(open(f"{P}/donat.json"))["flavors"]:
    potong(grade(Image.open(f"{P}/potong-{n}.png"), 1.12, 1.1, .86)).save(f"{O}/img/foto-{n}.webp", quality=88, method=6)
    grade(Image.open(f"{P}/atas-{n}.png"), 1.1, 1.1, .86).save(f"{O}/img/atas-{n}.webp", quality=84, method=6)
    Image.open(f"{P}/{n}-warna.png").resize((1024, 512), Image.LANCZOS).save(f"{O}/img/donat-{n}-warna.webp", quality=86, method=6)
    Image.open(f"{P}/{n}-normal.png").resize((1024, 512), Image.LANCZOS).save(f"{O}/img/donat-{n}-normal.webp", quality=78, method=6)
    Image.open(f"{P}/{n}-kilap.png").resize((512, 256), Image.LANCZOS).save(f"{O}/img/donat-{n}-kilap.webp", quality=86, method=6)
meja(grade(Image.open(f"{P}/hero.png").convert("RGB"))).save(f"{O}/img/hero.webp", quality=82, method=6)
meja(grade(Image.open(f"{P}/hero-tegak.png").convert("RGB").crop((0, 560, 1000, 1500)))).save(f"{O}/img/hero-tegak.webp", quality=82, method=6)
import os; os.makedirs(f"{O}/data", exist_ok=True); json.dump(json.load(open(f"{P}/donat.json")), open(f"{O}/data/donat.json", "w"), separators=(",", ":"))
