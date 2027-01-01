"""Render foto donat dengan Cycles (paket bpy). argv: folder_peta adegan keluaran lebar tinggi sampel
adegan: uji | potong-<rasa> | atas-<rasa> | hero | hero-tegak"""
import bpy, json, math, sys, random, numpy as np
from mathutils import Vector, Matrix, Euler
P, SHOT, OUT = sys.argv[1:4]; RW, RH, SM = map(int, sys.argv[4:7])
D = json.load(open(f"{P}/donat.json")); R, r = D["R"], D["r"]; S = .01
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
def lin(h):
    c = [int(h[i:i+2], 16)/255 for i in (1, 3, 5)]; return tuple(v/12.92 if v <= .04045 else ((v+.055)/1.055)**2.4 for v in c)+(1,)
def shape(u, v, h, seed):
    c = R+0.9*np.sin(2*u+seed)+0.5*np.sin(3*u+2.1*seed); rad = r+0.7*np.sin(2*u+1.7*seed+1)*np.cos(v)+0.5*np.sin(5*u+seed)+h
    s = np.sin(v); z = rad*s*np.where(s > 0, 1.14, .92)
    return (c+rad*np.cos(v))*np.cos(u), (c+rad*np.cos(v))*np.sin(u), z
def mat(name, col, rough=.5, sss=0, coat=0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = lin(col); b.inputs["Roughness"].default_value = rough
    b.inputs["Subsurface Weight"].default_value = sss; b.inputs["Subsurface Scale"].default_value = .02; b.inputs["Coat Weight"].default_value = coat
    return m
def donut_mesh(name):
    f = D["flavors"][name]; h = np.load(f"{P}/{name}.npz")["h"]; st = 2; h = h[::st, ::st]; GV, GU = h.shape
    u = np.arange(GU)/GU*2*np.pi; v = np.arange(GV)/GV*2*np.pi; U, V = np.meshgrid(u, v)
    co = np.stack(shape(U, V, h, f["seed"]), -1).reshape(-1, 3)*S
    i = np.arange(GU); j = np.arange(GV); I, J = np.meshgrid(i, j); I2, J2 = (I+1) % GU, (J+1) % GV
    faces = np.stack([J*GU+I, J*GU+I2, J2*GU+I2, J2*GU+I], -1).reshape(-1, 4)
    me = bpy.data.meshes.new(name); me.from_pydata(co.tolist(), [], faces.tolist()); uvl = me.uv_layers.new(name="uv")
    uv = np.stack([np.stack([I, J], -1), np.stack([I+1, J], -1), np.stack([I+1, J+1], -1), np.stack([I, J+1], -1)], -2).reshape(-1, 2)/np.array([GU, GV])
    uvl.data.foreach_set("uv", uv.astype(np.float32).ravel()); me.polygons.foreach_set("use_smooth", np.ones(len(faces), bool))
    m = mat(name, "#ffffff"); nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    def tex(fn, nc=False):
        t = nt.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(f"{P}/{fn}")
        if nc: t.image.colorspace_settings.name = "Non-Color"
        return t
    nt.links.new(tex(f"{name}-warna0.png").outputs[0], b.inputs["Base Color"])
    sp = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(tex(f"{name}-kilap.png", True).outputs[0], sp.inputs[0])
    nt.links.new(sp.outputs[1], b.inputs["Roughness"]); k = nt.nodes.new("ShaderNodeMath"); k.operation = "MULTIPLY"; k.inputs[1].default_value = .55
    nt.links.new(sp.outputs[0], k.inputs[0]); nt.links.new(k.outputs[0], b.inputs["Coat Weight"]); b.inputs["Coat Roughness"].default_value = .07
    b.inputs["Subsurface Weight"].default_value = .25; b.inputs["Subsurface Scale"].default_value = .025; b.inputs["Subsurface Radius"].default_value = (1, .45, .2)
    me.materials.append(m)
    # topping digabung satu mesh
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=8, radius=1); cap = bpy.context.object
    cv = np.array([x.co[:] for x in cap.data.vertices]); cf = [list(p.vertices) for p in cap.data.polygons]; bpy.data.objects.remove(cap)
    capv = cv*np.array([.78, .78, .78]); capv[:, 0] += np.sign(np.round(cv[:, 0], 3))*1.45
    rng = np.random.default_rng(7); vs, fs, mi, mats = [], [], [], {}; tm = bpy.data.meshes.new(name+"t"); off = 0
    for kind, c, a, b_, t, hh, s in f["tops"]:
        if c not in mats: mats[c] = len(mats); tm.materials.append(mat("t"+c, c, {"meses": .32, "almond": .42}.get(kind, .6), .1, .25 if kind == "meses" else 0))
        p = np.array(shape(a, b_, hh+{"almond": .35, "keping": .7}.get(kind, .48), f["seed"])); nrm = np.array([math.cos(b_)*math.cos(a), math.cos(b_)*math.sin(a), math.sin(b_)])
        e1 = np.array([-math.sin(a), math.cos(a), 0]); e2 = np.cross(nrm, e1); x = e1*math.cos(t)+e2*math.sin(t); y = np.cross(nrm, x)
        if kind == "meses": q = capv*s
        elif kind == "almond":   # irisan tipis berbentuk tetes, agak melengkung
            q = cv*np.array([3.3, 2.1, .3]); q[:, 1] *= 1-.28*cv[:, 0]; q[:, 2] += .5-.07*q[:, 0]**2; tl = rng.uniform(-.16, .16); q[:, 2] += q[:, 1]*tl; q = q*s
        elif kind == "keping":   # pecahan biskuit atau kacang: bersudut
            k3 = np.sign(cv)*np.abs(cv)**.55; k3 = k3/np.abs(k3).max(0); q = k3*np.array([1.75, 1.3, .95])*(1+.3*np.sin(cv@rng.uniform(-3, 3, 3)+rng.uniform(0, 6)))[:, None]*s
        else: q = cv*(1+.28*np.sin(cv@rng.uniform(-4, 4, 3)+rng.uniform(0, 6)))[:, None]*np.array([1.35, 1.0, .85])*s*.95
        vs.append((p+q[:, :1]*x+q[:, 1:2]*y+q[:, 2:3]*nrm)*S); fs += [[i+off for i in g] for g in cf]; mi += [mats[c]]*len(cf); off += len(cv)
    if vs: tm.from_pydata(np.concatenate(vs).tolist(), [], fs); tm.polygons.foreach_set("material_index", mi); tm.polygons.foreach_set("use_smooth", [True]*len(fs))
    return me, tm
MESH = {}
def donut(name, x, y, z=0, rz=0, rx=0, ry=0, sc_=1):
    if name not in MESH: MESH[name] = donut_mesh(name)
    for me in MESH[name]:
        o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); o.location = Vector((x, y, z+r*.92))*S; o.rotation_euler = Euler((rx, ry, rz)); o.scale = (sc_,)*3
def area(loc, tgt, size, e, col=(1, 1, 1)):
    l = bpy.data.lights.new("a", "AREA"); l.energy = e; l.color = col; l.shape = "RECTANGLE"; l.size, l.size_y = size[0]*S, size[1]*S
    o = bpy.data.objects.new("a", l); sc.collection.objects.link(o); o.location = Vector(loc)*S; o.rotation_euler = (Vector(tgt)-Vector(loc)).to_track_quat("-Z", "Y").to_euler()
def cam(loc, tgt, lens, fstop=0, focus=None):
    c = bpy.data.cameras.new("c"); c.lens = lens; o = bpy.data.objects.new("c", c); sc.collection.objects.link(o); sc.camera = o; c.clip_end = 1000
    o.location = Vector(loc)*S; o.rotation_euler = (Vector(tgt)-Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    if fstop: c.dof.use_dof = True; c.dof.aperture_fstop = fstop; c.dof.focus_distance = (Vector(focus or tgt)-Vector(loc)).length*S
def plane(col, rough=.8, catcher=False, tex=None):
    bpy.ops.mesh.primitive_plane_add(size=60); o = bpy.context.object; m = mat("lantai", col, rough); o.data.materials.append(m); o.is_shadow_catcher = catcher
    if tex:
        nt = m.node_tree; nz = nt.nodes.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 1.4; nz.inputs["Detail"].default_value = 3
        bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = tex; bp.inputs["Distance"].default_value = .05; nt.links.new(nz.outputs[0], bp.inputs["Height"]); nt.links.new(bp.outputs[0], nt.nodes["Principled BSDF"].inputs["Normal"])
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (1, .93, .85, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .35
NM = list(D["flavors"]); random.seed(4)
if SHOT == "uji":
    plane("#EBDCC2")
    for i, n in enumerate(NM): donut(n, (i % 4-1.5)*98, 50-100*(i//4), rz=.4+i)
    cam((0, -430, 390), (0, -4, 8), 50); area((-260, 160, 330), (0, 0, 0), (220, 160), 42); area((300, -60, 200), (0, 0, 10), (80, 200), 9, (1, .9, .8))
elif SHOT.startswith("atas-"):   # tampak atas, untuk cadangan tanpa 3D
    sc.render.film_transparent = True; donut(SHOT[5:], 0, 0, rz=.9); cam((0, -1, 480), (0, 0, 13), 165); area((-260, 160, 330), (0, 0, 0), (220, 160), 42)
elif SHOT.startswith("potong-"):
    plane("#ffffff", catcher=True); sc.render.film_transparent = True
    donut(SHOT[7:], 0, 0, rz=.9, rx=0); cam((0, -270, 250), (0, 2, 13), 78); area((-260, 160, 330), (0, 0, 0), (220, 160), 42); area((300, -60, 200), (0, 0, 10), (80, 200), 9, (1, .9, .8))
else:
    # meja maroon: donat rapat di satu sisi, sisi lain kosong untuk judul
    tegak = SHOT == "hero-tegak"; plane("#5A0D19", 1, tex=.1); bpy.data.materials["lantai"].node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = .05
    fok = (20, -130) if tegak else (150, 0); pos = []
    for j in range(-5, 6):
        for i in range(-5, 7):
            x, y = i*99+(j % 2)*49.5, j*87
            if not (y > -35 if tegak else x+.16*y < 58): pos.append((x, y))
    taruh = []   # dari tengah foto ke luar: pilih rasa yang donat serasanya paling jauh, supaya tidak menggerombol
    for x, y in sorted(pos, key=lambda p: math.dist(p, fok)):
        jauh = {n: min([math.dist((x, y), q) for m, q in taruh if m == n], default=999) for n in NM}; n = max(NM, key=lambda n: (round(jauh[n]), -sum(m == n for m, _ in taruh), random.random())); taruh.append((n, (x, y)))
        donut(n, x+random.uniform(-3, 3), y+random.uniform(-3, 3), rz=random.uniform(0, 6.28), rx=random.uniform(-.04, .04), ry=random.uniform(-.04, .04), sc_=random.uniform(.97, 1.03))
    if tegak: cam((20, -400, 560), (20, -46, 0), 56, .6, (0, -130, 35)); area((-330, 260, 330), (0, -60, 0), (260, 160), 75, (1, .95, .88)); area((340, -140, 200), (0, -100, 10), (90, 240), 10, (1, .88, .76))
    else: cam((64, -400, 500), (64, 6, 0), 48, .6, (150, 0, 35)); area((-180, 330, 340), (130, 0, 0), (280, 180), 92, (1, .95, .88)); area((480, -80, 220), (160, 0, 10), (90, 240), 14, (1, .88, .76))
sc.render.engine = "CYCLES"; c = sc.cycles; c.samples = SM; c.use_denoising = True; c.adaptive_threshold = .03; c.max_bounces = 6; c.caustics_reflective = c.caustics_refractive = False
sc.view_settings.view_transform = "AgX" if "AgX" in [v.name for v in sc.view_settings.bl_rna.properties["view_transform"].enum_items] else "Filmic"
try: sc.view_settings.look = "AgX - Medium High Contrast"
except TypeError: pass
sc.view_settings.exposure = .85
sc.render.resolution_x, sc.render.resolution_y = RW, RH; sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"; sc.render.filepath = OUT; bpy.ops.render.render(write_still=True); print("SELESAI")
