# Z-Anatomy의 Startup.blend에서 근육 부위별로 나뉜 muscle_body.glb를 만든다.
# 실행: blender -b -P scripts/build-body-model.py -- <Startup.blend> <muscle_body.glb>
import bpy, bmesh, re, sys, os
from mathutils import Vector

SRC, OUT = sys.argv[-2], sys.argv[-1]
# (MuscleId, 이름 규칙, 부풀리기 mm). 원본은 마른 체형이라 겉근육을 조금 키운다. 위에서부터 먼저 맞는 규칙을 쓴다.
GROUPS = [
    ('chest_upper', r'Clavicular head of pectoralis major', 7), ('chest', r'Sternocostal head of pectoralis major', 9), ('chest', r'Abdominal part of pectoralis major', 2),
    ('delt_front', r'Clavicular part of deltoid', 9), ('delt_side', r'Acromial part of deltoid', 9), ('delt_rear', r'spinal part of deltoid', 9),
    ('biceps', r'biceps brachii|Brachialis muscle', 7), ('triceps', r'triceps brachii|Anconeus', 8),
    ('lats', r'Latissimus dorsi|Teres major', 5), ('traps', r'trapezius', 2), ('upper_back', r'Rhomboid|Infraspinatus|Teres minor', 3),
    ('abs', r'Rectus abdominis|External abdominal oblique|Linea alba', 3), ('lower_back', r'thoracolumbar|Iliocostalis lumb|Longissimus thor', 2),
    ('glutes', r'Gluteus maximus', 5), ('abductors', r'Gluteus (medius|minimus)|Tensor fasciae latae', 3),
    ('quads', r'Rectus femoris|Vastus', 8), ('adductors', r'Adductor (longus|brevis|magnus|minimus)|Gracilis|Pectineus', 3),
    ('hamstrings', r'biceps femoris|Semitendinosus|Semimembranosus', 6), ('calves', r'gastrocnemius|Soleus', 6),
    ('forearms', r'Brachioradialis|(carpi|digitorum superficialis|digitorum profundus|digiti minimi|pollicis longus|indicis|Palmaris longus).*|Pronator teres|Extensor digitorum muscle', 3),
]
BODY = r'Sternocleidomastoid|Splenius|Scalen|Levator scapulae|Semispinalis|Serratus anterior|Sartorius|Tibialis|Fibularis|Peroneus|Extensor (digitorum|hallucis) longus|Flexor (digitorum|hallucis) longus|Supraspinatus|Coracobrachialis|Popliteus'
SKIP = r'fascia of|bursa|sheath|septum|aponeurosis|ligament|retinacul|insertion|foot|hallucis brevis|\.(j|g|t|s|o\w*|e\w*)$'
SKIN = r'hand|palm|foot|sole|heel|digit|finger|thumb|toe|nail'

bpy.ops.wm.open_mainfile(filepath=os.path.abspath(SRC), load_ui=False)
bpy.context.view_layer.update()

def meshes(prefix):
    c = next(c for c in bpy.data.collections if c.name.startswith(prefix))
    return [o for o in c.all_objects if o.type == 'MESH' and len(o.data.polygons) > 3]

def center(o):
    return sum((o.matrix_world @ Vector(c) for c in o.bound_box), Vector()) / 8

picked = []  # (출력 이름, 오브젝트, 부풀리기 m). 눈은 비워 두므로 눈알을 넣지 않는다.
for o in meshes('4: Muscular'):
    n, x = o.name, center(o).x
    if re.search(SKIP, n, re.I) and not re.search('thoracolumbar', n): continue
    side = '' if abs(x) < .004 else ('_l' if x > 0 else '_r')
    g = next(((k, mm) for k, rx, mm in GROUPS if re.search(rx, n, re.I)), None)
    if g: picked.append((g[0] + side, o, g[1] / 1000))
    elif re.search(BODY, n, re.I): picked.append(('body_other', o, 0))
for o in meshes('1: Skeletal'):
    if center(o).z < 1.47: picked.append(('body_bone', o, 0))
for o in meshes('9: Regions'):
    if (center(o).z > 1.485 or re.search(SKIN, o.name, re.I)) and not re.search('hair', o.name, re.I): picked.append(('body_skin', o, 0))

parts = {}
def put(name, t):
    me = bpy.data.meshes.new('t'); t.to_mesh(me); parts.setdefault(name, bmesh.new()).from_mesh(me); bpy.data.meshes.remove(me)

def is_lower_back(f):  # 광배에 붙은 허리 쪽 막은 허리로 칠한다
    c = f.calc_center_median(); return c.z < 1.16 and abs(c.x) < .03 + (1.16 - c.z) * .25

for name, o, amt in picked:
    if abs(center(o).x) > .45: continue  # 몸에서 떨어져 있는 보조 조각은 뺀다
    t = bmesh.new(); t.from_mesh(o.data); t.transform(o.matrix_world)
    if o.matrix_world.determinant() < 0: bmesh.ops.reverse_faces(t, faces=t.faces)
    bmesh.ops.remove_doubles(t, verts=t.verts, dist=1e-5)
    for _ in range(4 if amt else 0): bmesh.ops.smooth_vert(t, verts=t.verts, factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    t.normal_update()
    for v in t.verts: v.co += v.normal * amt
    if 'Latissimus' in o.name:
        low = t.copy(); bmesh.ops.delete(low, geom=[f for f in low.faces if not is_lower_back(f)], context='FACES')
        put('lower_back' + name[-2:], low); low.free()
        bmesh.ops.delete(t, geom=[f for f in t.faces if is_lower_back(f)], context='FACES')
    put(name, t); t.free()

scene = bpy.data.scenes.new('export'); bpy.context.window.scene = scene
total = sum(len(b.faces) for b in parts.values()); BUDGET = 260_000
for name, bm in sorted(parts.items()):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    old = bpy.data.objects.get(name)
    if old: old.name = "x_" + name
    ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob)
    for p in me.polygons: p.use_smooth = True
    if total > BUDGET:
        m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, BUDGET / total)
    ob.select_set(True)
print('부위', len(parts), '면', total, sorted(parts))
os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=os.path.abspath(OUT), export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
    export_materials='NONE', export_texcoords=False, export_animations=False, export_skins=False, export_morph=False,
    export_copyright='Z-Anatomy (CC BY-SA 4.0), BodyParts3D (c) DBCLS (CC BY-SA 2.1 JP), modified')
print('저장', OUT, round(os.path.getsize(OUT) / 1e6, 1), 'MB')
