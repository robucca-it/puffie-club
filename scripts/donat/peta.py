"""Membuat peta permukaan donat (warna, kasar/kilap, normal, tinggi) dan data topping.
Permukaan = torus (u keliling, v penampang; v=0 sisi luar, 90 derajat = puncak) yang diberi tinggi.
argv: folder_hasil [rasa ...]  (tanpa rasa = semua; dengan rasa = hanya itu, sisanya dipakai dari donat.json lama)"""
import numpy as np, json, sys
from PIL import Image
OUT = sys.argv[1]
W, H = 2048, 1024                 # u, v
GU, GV = 96, 48                   # kisi kasar untuk model 3D di web
R, r = 26.5, 18.0
LU, LV = 2*np.pi*R, 2*np.pi*r     # panjang rata-rata (mm)
u = np.arange(W)/W*2*np.pi; v = np.arange(H)/H*2*np.pi
U, V = np.meshgrid(u, v)
fu = np.fft.fftfreq(W, LU/W)[None, :]; fv = np.fft.fftfreq(H, LV/H)[:, None]; F = np.hypot(fu, fv)
def noise(rng, size, slope=1.0):   # acak halus tanpa sambungan, butir kira-kira `size` mm
    n = np.fft.fft2(rng.standard_normal((H, W))); f0 = 1/size
    x = np.real(np.fft.ifft2(n*np.exp(-(F/f0)**2/2)*(F > 0)))
    return x/x.std()
def blur(a, mm): return np.real(np.fft.ifft2(np.fft.fft2(a)*np.exp(-2*(np.pi*mm*F)**2)))
ss = lambda a, b, x: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a), 0, 1))
hexc = lambda h: np.array([int(h[i:i+2], 16) for i in (1, 3, 5)])/255.
mix = lambda a, b, t: a+(b-a)*t[..., None] if np.ndim(t) else a+(b-a)*t
def shape(u, v, h, seed):          # dipakai sama persis di model web (src/donut.js)
    c = R+0.9*np.sin(2*u+seed)+0.5*np.sin(3*u+2.1*seed); rad = r+0.7*np.sin(2*u+1.7*seed+1)*np.cos(v)+0.5*np.sin(5*u+seed)+h
    s = np.sin(v); z = rad*s*np.where(s > 0, 1.14, .92)
    return (c+rad*np.cos(v))*np.cos(u), (c+rad*np.cos(v))*np.sin(u), z
# glaze: warna dasar. tebal: 1 = glaze kental, kecil = olesan tipis. coat: kilap lapisan atas.
# tabur: bubuk yang menempel di permukaan (warna, warna2, rapat 0..1, butir mm).
# garis: (warna, arah, jarak). tops: (warna, jumlah, bentuk, besar) dengan bentuk meses | remah | almond | keping.
FL = {
 "klasik-dancow": dict(seed=1.3, glaze="#E0AC62", glaze2="#CB8B40", rough=.5, tebal=.3, coat=.15, tabur=("#FBF0D2", "#F1DDAE", .9, .8), tops=[("#FFF6DF", 70, "remah")]),
 "klasik-oreo": dict(seed=2.2, glaze="#E3B877", glaze2="#CF9650", rough=.5, tebal=.3, coat=.15, tabur=("#2C2220", "#43352F", .68, 1.3), tops=[("#241B19", 190, "remah"), ("#3B2E2A", 70, "remah"), ("#F1E8DA", 34, "remah")]),
 "matcha": dict(seed=3.1, glaze="#8FA24A", glaze2="#768A37", rough=.26, garis=("#F6EEDA", .5, 11.5), tabur=("#6C8230", "#7C923C", .16, .7)),
 "almond": dict(seed=4.4, glaze="#C98E4E", glaze2="#AC6F33", rough=.2, tops=[("#F2DDB4", 34, "almond", 1.45), ("#DDB77C", 26, "almond", 1.45), ("#F2DDB4", 26, "remah")]),
 "ube": dict(seed=5.2, glaze="#7D5E9C", glaze2="#654783", rough=.22, tops=[("#5A3A85", 90, "remah"), ("#B79AD2", 55, "remah"), ("#F4ECF4", 30, "remah")]),
 "chocomint": dict(seed=6.1, glaze="#A8DCC4", glaze2="#8ECBB0", rough=.22, garis=("#3A1F16", 2.3, 13), tops=[("#331A12", 80, "remah"), ("#4B2A1D", 16, "keping")]),
 "pistachio": dict(seed=7.3, glaze="#DDD9A8", glaze2="#C9C58A", rough=.24, tops=[("#8CA548", 130, "remah"), ("#AFBF62", 62, "keping", 1.15), ("#6F8A35", 46, "keping", 1.15), ("#7A4A45", 26, "remah")]),
 "oreo": dict(seed=8.5, glaze="#F8F0E1", glaze2="#EBDFC9", rough=.24, tabur=("#3A302D", "#54463F", .1, .55), tops=[("#2A201E", 30, "keping", 1.9), ("#2A201E", 30, "keping"), ("#2A201E", 80, "remah"), ("#FBF6EA", 12, "keping")]),
}
GAP = dict(meses=2.1, remah=1.6, almond=4.3, keping=3.1)
data = {"R": R, "r": r, "gu": GU, "gv": GV, "flavors": {}}
if sys.argv[2:]: data = json.load(open(f"{OUT}/donat.json"))
for name, f in FL.items():
    if sys.argv[2:] and name not in sys.argv[2:]: continue
    rng = np.random.default_rng(int(f["seed"]*100)); sd = f["seed"]
    # adonan: cincin pucat di tengah (bekas garis minyak), kulit keriput halus dan pori kecil
    d1, d2, d3, d4 = noise(rng, 14), noise(rng, 4.5), noise(rng, 1.5), noise(rng, .6)
    dough_h = .28*d1+.13*d2+.07*d3+.03*d4-.22*ss(1.7, 2.6, d3)
    vv = np.where(V > np.pi, V-2*np.pi, V)                     # -180..180 derajat
    ring = np.exp(-((vv+.10+.05*np.sin(3*u+sd)[None, :]+.05*d1)/.24)**2)
    tone = np.clip(.5+.22*d1+.14*d2+.08*d3, 0, 1)
    dough = mix(hexc("#A85F22"), hexc("#CB8438"), tone); dough = mix(dough, hexc("#EFC88B"), np.clip(ring*.92, 0, 1))
    dough = mix(dough, hexc("#7C3E14"), .45*ss(1.1, 2.6, d3+.5*d2))
    # tepi glaze luar: gelombang ditambah lelehan acak
    edge = 5.2+1.5*np.sin(3*u+sd)+1.1*np.sin(7*u+2*sd)+.6*np.sin(13*u+3*sd)
    for _ in range(8):
        a, w, l = rng.uniform(0, 2*np.pi), rng.uniform(.09, .16), rng.uniform(2, 5.5); dd = np.angle(np.exp(1j*(u-a))); edge = edge-l*np.exp(-(dd/w)**2)
    dist_out = vv*r-edge[None, :]                              # mm di atas tepi luar
    inner = np.pi+.5+.12*np.sin(4*u+sd)+.07*np.sin(9*u)
    dist_in = (inner[None, :]-np.where(V < 0, V+2*np.pi, V))*r
    upper = (V < np.pi+.9)
    dist = np.where(upper, np.minimum(np.where(V <= np.pi, dist_out, 99), dist_in), -9)
    dist = blur(dist, .35)+.22*d2
    mask = ss(0, .5, dist); tebal, coat = f.get("tebal", 1), np.full_like(dist, f.get("coat", 1))
    t = np.clip(dist/3.0, 0, 1); thick = 1.55*np.sqrt(np.clip(1-(1-t)**2, 0, 1))+.42*np.exp(-((dist-2.6)/2.0)**2)*(dist > 0)
    wave = .16*noise(rng, 16)+.05*noise(rng, 6)
    gl = mix(hexc(f["glaze"]), hexc(f["glaze2"]), np.clip(.35+.25*noise(rng, 11)+.1*noise(rng, 3), 0, 1))
    gl = mix(gl, hexc(f["glaze2"])*.92, .55*(1-ss(.3, 2.2, dist)))
    col = mix(dough, gl, mask); hgt = (dough_h*(1-.85*mask*min(1, tebal*1.6))+mask*(thick+wave)*tebal)
    rough = .62*(1-mask)+f["rough"]*mask
    if "tabur" in f:
        c1, c2, rapat, butir = f["tabur"]; nz = .75*noise(rng, butir)+.45*noise(rng, butir*.45)+.55*noise(rng, 8)
        lim = np.quantile(nz, 1-rapat); tb = ss(lim-.12, lim+.22, nz-1.6*(1-ss(-.8, 4.5, dist)))*ss(-1.6, .4, dist)
        col = mix(col, mix(hexc(c1), hexc(c2), np.clip(.5+.35*noise(rng, butir*.7), 0, 1)), tb); rough = rough*(1-tb)+.93*tb; coat = coat*(1-tb)
        hgt = hgt+tb*(.22+.13*noise(rng, butir*.6))
    if "garis" in f:
        gc, ang, per = f["garis"]; x = (R+r*np.cos(V))*np.cos(U); y = (R+r*np.cos(V))*np.sin(U); p = x*np.cos(ang)+y*np.sin(ang); q = -x*np.sin(ang)+y*np.cos(ang)
        wob = p+1.6*np.sin(q*.11+1)+.8*np.sin(q*.31); dl = np.abs((wob/per-np.floor(wob/per))-.5)*per; wid = 1.35+.25*np.sin(q*.2+np.floor(wob/per)*2)
        dr = ss(0, .5, wid-dl)*ss(2.0, 4, dist)*(np.sin(V) > .18); hh = np.sqrt(np.clip(1-(dl/wid)**2, 0, 1))*.95*dr
        col = mix(col, hexc(gc), dr); hgt = hgt+blur(hh, .12); rough = rough*(1-dr)+.25*dr; coat = np.maximum(coat, dr)
    # teduh bawaan: dalam lubang dan sisi bawah lebih gelap, plus garis gelap di bawah bibir glaze
    ao = 1-.55*ss(.35, 1, -np.cos(V))*ss(-1.0, .9, -np.sin(V)+.35)-.35*ss(.3, 1, -np.sin(V)); ao *= 1-.35*np.exp(-((dist+.5)/.7)**2)*(dist < .3)
    # kisi kasar + sisa detail jadi normal map
    low = blur(hgt, .55); gi = (np.arange(GV)*H//GV)[:, None], (np.arange(GU)*W//GU)[None, :]; grid = low[gi]
    yy = np.arange(H)/H*GV; xx = np.arange(W)/W*GU; y0 = np.floor(yy).astype(int); x0 = np.floor(xx).astype(int); ty = (yy-y0)[:, None]; tx = (xx-x0)[None, :]
    g = lambda a, b: grid[np.ix_(a % GV, b % GU)]
    up = (g(y0, x0)*(1-tx)+g(y0, x0+1)*tx)*(1-ty)+(g(y0+1, x0)*(1-tx)+g(y0+1, x0+1)*tx)*ty
    res = hgt-blur(up, 1.0)
    cu = (R+r*np.cos(V))*2*np.pi/W; dhu = (np.roll(res, -1, 1)-np.roll(res, 1, 1))/2/cu; dhv = (np.roll(res, -1, 0)-np.roll(res, 1, 0))/2/(LV/H)
    n = np.stack([-dhu, -dhv, np.ones_like(dhu)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    # topping: tersebar acak di atas glaze, tidak saling tindih
    tops, pts = [], []
    for c, cnt, kind, big in sorted(((*t, 1)[:4] for t in f.get("tops", [])), key=lambda t: -GAP[t[2]]*t[3]):
        k = 0; tries = 0
        while k < cnt and tries < 20000:
            tries += 1; a = rng.uniform(0, 2*np.pi); b = np.arccos(rng.uniform(-.93, .93)); b = b if rng.random() < .97 else b
            if rng.random() > (R+r*np.cos(b))/(R+r): continue
            iy, ix = int(b/(2*np.pi)*H) % H, int(a/(2*np.pi)*W) % W
            if dist[iy, ix] < 3.0: continue
            p = np.array(shape(a, b, 1.5, sd)); gap = GAP[kind]*big
            if any(np.linalg.norm(p-q) < (gap+g2)/2 for q, g2 in pts): continue
            pts.append((p, gap)); s = rng.uniform(.68, .98)*big; tops.append([kind, c, round(a, 3), round(b, 3), round(rng.uniform(0, 6.28), 2), round(float(hgt[iy, ix]), 2), round(s, 2)]); k += 1
    np.savez_compressed(f"{OUT}/{name}.npz", h=hgt.astype(np.float32))
    # pusat v=0 di tengah gambar supaya sambungan ada di bawah donat: geser setengah
    sv = lambda a, fn, **k: Image.fromarray((np.clip(a, 0, 1)*255+.5).astype(np.uint8)[::-1]).save(f"{OUT}/{fn}", **k)
    sv(col*np.clip(ao, 0, 1)[..., None], f"{name}-warna.png"); sv(col, f"{name}-warna0.png")
    sv(np.stack([mask*coat, rough, np.zeros_like(mask)], -1), f"{name}-kilap.png"); sv(n*.5+.5, f"{name}-normal.png")
    data["flavors"][name] = dict(seed=sd, h=[round(float(x), 2) for x in grid.ravel()], tops=tops); print(name, hgt.min().round(2), hgt.max().round(2), len(tops))
json.dump(data, open(f"{OUT}/donat.json", "w"), separators=(",", ":"))
