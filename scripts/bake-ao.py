"""Panggang ambient occlusion sisi dalam box (butuh paket bpy). argv: meta.json folder_hasil"""
import bpy, bmesh, json, math, sys
from mathutils import Vector, Matrix
META = json.load(open(sys.argv[1])); OUT = sys.argv[2]
for n in ("3", "6", "9"):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
    sc.render.engine = "CYCLES"; sc.cycles.samples = 256; sc.cycles.device = "CPU"
    w = bpy.data.worlds.new("w"); sc.world = w; w.light_settings.distance = .16
    m = META[n]; L, W, H = m["L"], m["W"], m["H"]; _, x1, x2, _ = m["x"]; _, y1, y2, y3, y4, _ = m["y"]
    tw, th = m["size"][0] + 20, m["size"][1] + 20; o = .7
    f = {"base": lambda a, b: (a-x1, b-y1, 0), "low": lambda a, b: (a-x1, 0, y1-b), "back": lambda a, b: (a-x1, W, b-y2),
         "left": lambda a, b: (0, b-y1, x1-a), "right": lambda a, b: (L, b-y1, a-x2),
         "top": lambda a, b: (a-x1, W-(b-y3)*(W+o)/W, H+.3), "flap": lambda a, b: (a-x1, -o, H+.3-(b-y4)),
         "earL": lambda a, b: (.9, -o+(x1-a), H+.3-(b-y4)), "earR": lambda a, b: (L-.9, -o+(a-x2), H+.3-(b-y4))}
    R = Matrix.Translation((0, W, H+.3)) @ Matrix.Rotation(math.radians(-104), 4, "X") @ Matrix.Translation((0, -W, -H-.3))
    me = bpy.data.meshes.new("box"); bm = bmesh.new(); uv = bm.loops.layers.uv.new("uv")
    for k, pts in m["poly"].items():
        area = sum(p[0]*q[1]-q[0]*p[1] for p, q in zip(pts, pts[1:]+pts[:1]))
        if area < 0: pts = pts[::-1]  # normal menghadap ke dalam
        vs = []
        for a, b in pts:
            v = Vector(f[k](a, b)); v = R @ v if k in ("top", "flap", "earL", "earR") else v
            vs.append(bm.verts.new(v * .001))
        for lp, (a, b) in zip(bm.faces.new(vs).loops, pts): lp[uv].uv = ((a+10)/tw, 1-(b+10)/th)
    bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new("box", me); sc.collection.objects.link(ob)
    img = bpy.data.images.new("ao", 512, round(512*th/tw)); img.colorspace_settings.name = "Non-Color"
    mat = bpy.data.materials.new("m"); mat.use_nodes = True; t = mat.node_tree.nodes.new("ShaderNodeTexImage"); t.image = img
    mat.node_tree.nodes.active = t; me.materials.append(mat)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    sc.render.bake.margin = 12
    bpy.ops.object.bake(type="AO"); img.filepath_raw = f"{OUT}/ao-{n}.png"; img.file_format = "PNG"; img.save(); print("OK", n)
