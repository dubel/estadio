"""
Otoczenie stadionu w stanie z 2012 r. (docs/otoczenie.md) -> build/okolica.raw.glb.
Uruchomienie: npm run okolica:build (Blender w tle + gltf-transform optimize do public/assets/okolica.glb).
Osobny plik od modelu stadionu: doczytywany po nim w src/main.ts, bez kolizji i bez cieni.

- Budynki: obrysy z OpenStreetMap (tools/data/osm, pobiera tools/fetch_okolica_data.py). Stan obecny bez budynków
  postawionych po 2012 r. (NEW_AFTER_2012, przegląd na ortofotomapie 2012) plus budynki ze stanu OSM z 06.2013,
  których dziś w OSM nie ma (rozebrane albo przerysowane). Wysokości z tagów height / building:levels, inaczej
  domyślne wg rodzaju budynku.
- Estakada al. Włókniarzy (z przedłużeniem al. Jana Pawła II) wg przebiegu jezdni z OSM 2013; profil wysokości
  przyjęty (ESTAKADA_*), brak pomiaru.
- Grunt: ortofotomapa z 2012 r. (GUGiK) z otworem na teren stadionu z modelu (SITE_HOLE).
- Latarnie uliczne wzdłuż osi jezdni z OSM 2013 (po zewnętrznej stronie, co LAMP_STEP) i wysokie maszty z OSM;
  pozycje głowic w extras obiektu Okolica_Latarnie (src/streetLamps.ts: nocą sodowa poświata i plamy światła).
Układ stadionu: X — wschód (oś poprzeczna boiska), Y — północ (oś długa), metry, początek w środku boiska.
"""
import json
import math
import os
import random
import sys

import bmesh
import bpy
import mathutils

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_surroundings import ATLAS_CENTER, ATLAS_RADIUS
from build_south_entrance import UNDERPASS_HOLES
from fetch_okolica_data import BBOX as ORTHO_BBOX
from ortho_calibration import AXIS_DEG
from era import arg
import fbx_export

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OSM_DIR = os.path.join(ROOT, "tools", "data", "osm")
TEX_DIR = os.path.join(ROOT, "assets", "textures")
OUT_PATH = os.path.join(ROOT, "build", "okolica.raw.glb")

# Środek boiska w WGS84. Wyznaczony z obrysu Atlas Areny w OSM (środek okręgu = ATLAS_CENTER z ortofotomapy 2013)
# i przesunięty o 7 m wzdłuż osi X: wtedy siatka Galery (X = 45) leży na granicy murawy na ortofotomapie 2012,
# a al. Unii z OSM na X 79–94, jak w modelu. Dokładność ok. ±2 m.
STADIUM_LATLON = (51.7577638, 19.4275283)

SITE_HOLE = (-112.0, 78.0, -127.0, 127.0)   # (x0, x1, y0, y1): plac wokół stadionu i chodnik do al. Unii
GROUND_Z = -0.15                             # między terenem (-0.25) a placem (-0.05) modelu stadionu
BASE_Z = -0.3                                # podstawa budynków i podpór, pod gruntem
ORTHO_GRID = (48, 34)
ORTHO_ALBEDO = (0.62, 0.62, 0.64)            # zdjęcie lotnicze ma jasność „naświetloną”: albedo bliżej asfaltu i trawy

# Budynki z obecnego OSM, których w 2012 r. nie było (ortofotomapa 2012: pusta działka, budowa, zieleń)
NEW_AFTER_2012 = {
    456383096,                                          # Sport Arena
    1047605463, 1047605464,                             # nowy stadion ŁKS
    690588545,                                          # Lidl przy al. Unii
    1215632554, 1215632555, 1215632556,                 # wieża 51 m przy estakadzie
    360186811, 360186813,                               # bloki przy al. Mickiewicza (zieleń w 2012)
    818484870, 818484871, 985136502, 1068750629,        # bloki przy al. Mickiewicza (pusta działka w 2012)
    474679813, 474679815, 474679816, 474679818,         # osiedle w budowie w 2012
    788292850, 1133070947, 679230464,                   # nowe bloki i hala
    1303214838, 1303214839, 1307280670, 1307280672, 1307280703, 1422906398,  # przebudowa Łodzi Kaliskiej
    328318937, 338763671, 414102569, 414102570, 850582006, 850582007,
    1210952385, 1210952397,                             # wiaty peronowe Łodzi Kaliskiej (nowe, ok. 2020)
}
SKIP_TYPES = {"roof", "construction", "ruins"}
# budynki Łodzi Kaliskiej modelowane szczegółowo w tools/build_kaliska.py (dworzec, pawilon, nastawnia)
KALISKA_IDS = {101005080, 1422906400, 101005230, 133400716}

TALL_M = 20.0                       # od tej wysokości elewacja bloku z wielkiej płyty
FACADES = {                         # tekstura, kafel (szerokość, wysokość) [m]
    "blok": ("facade_blok.png", 5.6, 6.0),
    "niska": ("facade_niska.png", 6.0, 6.4),
}
TALL_COLORS = [(0.30, 0.58, 0.70), (0.93, 0.68, 0.36), (0.72, 0.72, 0.74), (0.80, 0.76, 0.68),
               (0.92, 0.92, 0.92), (0.86, 0.81, 0.70), (0.90, 0.58, 0.34), (0.48, 0.62, 0.78)]
LOW_COLORS = [(0.86, 0.82, 0.72), (0.78, 0.74, 0.66), (0.70, 0.70, 0.70), (0.84, 0.72, 0.56),
              (0.62, 0.42, 0.34), (0.80, 0.80, 0.76), (0.74, 0.66, 0.58)]
ROOF_COLORS = [(0.22, 0.22, 0.23), (0.30, 0.30, 0.31), (0.36, 0.25, 0.20), (0.45, 0.45, 0.44)]
DEFAULT_HEIGHT = {"house": 7.0, "detached": 7.0, "semidetached_house": 7.0, "garage": 3.0, "garages": 3.0,
                  "shed": 3.0, "kiosk": 3.0, "service": 4.0, "apartments": 15.0}

# Estakada: końce na wysokości ESTAKADA_END, rampy o spadku ESTAKADA_GRADE do ESTAKADA_TOP (wierzch jezdni)
ESTAKADA_TOP, ESTAKADA_END, ESTAKADA_GRADE = 7.8, 2.0, 0.05
ESTAKADA_DECK_T = 1.4               # grubość ustroju nośnego
ESTAKADA_CARRIAGEWAY = 9.0          # szerokość jezdni z poboczem (oś jezdni OSM w środku)
ESTAKADA_PIER_STEP = 30.0
ESTAKADA_STEP = 5.0

# Latarnie: (wysokość słupa, wysięg ramienia) wg rodzaju ulicy; rozstaw wzdłuż jezdni, odstęp od krawędzi jezdni
LAMP_TYPES = {"primary": (10.0, 2.0), "trunk": (10.0, 2.0), "secondary": (9.0, 1.8), "tertiary": (9.0, 1.8),
              "residential": (7.0, 1.2), "unclassified": (7.0, 1.2)}
LANE_W, LAMP_STEP, LAMP_CURB, LAMP_MIN_GAP = 3.25, 32.0, 1.0, 14.0
HIGH_MAST_H = 18.0


# --- Geografia: WGS84 <-> układ stadionu (lokalne odwzorowanie równoodległościowe, błąd < 0.1 m na 800 m) ---
_A = math.radians(AXIS_DEG)
_E2 = 0.00669437999014
_LAT0 = math.radians(STADIUM_LATLON[0])
_R_E = 6378137.0 / math.sqrt(1 - _E2 * math.sin(_LAT0) ** 2) * math.cos(_LAT0)
_R_N = 6378137.0 * (1 - _E2) / (1 - _E2 * math.sin(_LAT0) ** 2) ** 1.5


def to_stadium(lat, lon):
    e = math.radians(lon - STADIUM_LATLON[1]) * _R_E
    n = math.radians(lat - STADIUM_LATLON[0]) * _R_N
    return e * math.cos(_A) + n * math.sin(_A), -e * math.sin(_A) + n * math.cos(_A)


def to_latlon(x, y):
    e = x * math.cos(_A) - y * math.sin(_A)
    n = x * math.sin(_A) + y * math.cos(_A)
    return STADIUM_LATLON[0] + math.degrees(n / _R_N), STADIUM_LATLON[1] + math.degrees(e / _R_E)


# --- Materiały ---
def _material(name, color=None, image=None, roughness=0.9, vertex_tint=False, factor=None, alpha=False):
    """Principled BSDF: kolor stały albo tekstura; vertex_tint mnoży przez atrybut koloru „Col” (COLOR_0),
    factor — przez stały kolor (eksporter glTF zapisuje go jako baseColorFactor)."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    bsdf.inputs['Roughness'].default_value = roughness
    base = None
    if image:
        tex = nodes.new('ShaderNodeTexImage')
        tex.image = bpy.data.images.load(os.path.join(TEX_DIR, image))
        base = tex.outputs['Color']
        if alpha:                                   # przezroczystość z kanału alfa (glTF: alphaMode MASK)
            links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
            mat.blend_method = "CLIP"
    elif color:
        bsdf.inputs['Base Color'].default_value = (*color, 1.0)
    if vertex_tint:
        col = nodes.new('ShaderNodeVertexColor')
        col.layer_name = "Col"
        if base is None:
            base = col.outputs['Color']
        else:
            mix = nodes.new('ShaderNodeMix')
            mix.data_type = 'RGBA'
            mix.blend_type = 'MULTIPLY'
            mix.inputs['Factor'].default_value = 1.0
            links.new(base, mix.inputs[6])
            links.new(col.outputs['Color'], mix.inputs[7])
            base = mix.outputs[2]
    elif factor:
        mix = nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1.0
        links.new(base, mix.inputs[6])
        mix.inputs[7].default_value = (*factor, 1.0)
        base = mix.outputs[2]
    if base is not None:
        links.new(base, bsdf.inputs['Base Color'])
    return mat


def _to_object(col, name, bm, mats):
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    for m in mats:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    return obj


# --- Budynki ---
def _load_ways(name):
    with open(os.path.join(OSM_DIR, name)) as f:
        return json.load(f)["ways"]


def _ring(way):
    """Obrys w układzie stadionu, bez powtórzonego końca i bez zdublowanych wierzchołków, przeciwnie do wskazówek."""
    pts = []
    for lat, lon in way["geometry"]:
        p = to_stadium(lat, lon)
        if not pts or math.dist(p, pts[-1]) > 0.05:
            pts.append(p)
    if len(pts) > 1 and math.dist(pts[0], pts[-1]) < 0.05:
        pts.pop()
    area2 = sum(pts[i][0] * pts[i - 1][1] - pts[i - 1][0] * pts[i][1] for i in range(len(pts)))
    return pts if area2 < 0 else pts[::-1]


def _centroid(ring):
    return sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring)


def _inside(pt, ring):
    x, y = pt
    c = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1):
            c = not c
    return c


def _height(tags):
    try:
        return float(tags["height"].split()[0].replace(",", "."))
    except (KeyError, ValueError):
        pass
    try:
        levels = float(tags["building:levels"])
        roof = float(tags.get("roof:levels", 0) or 0)
        return 2.9 * levels + 1.2 + 2.0 * roof
    except (KeyError, ValueError):
        return DEFAULT_HEIGHT.get(tags.get("building"), 8.0)


def _in_model_area(c):
    x0, x1, y0, y1 = SITE_HOLE
    return (x0 - 5 < c[0] < x1 and y0 - 5 < c[1] < y1 + 5) or \
        math.dist(c, ATLAS_CENTER) < ATLAS_RADIUS + 5            # Atlas Arena jest w modelu stadionu


def select_buildings():
    """[(osm_id, obrys, wysokość, rodzaj)] — stan z 2012 r."""
    now = [w for w in _load_ways("budynki_2026.json")
           if w["id"] not in NEW_AFTER_2012 | KALISKA_IDS and w["tags"].get("building") not in SKIP_TYPES]
    old = _load_ways("budynki_2013.json")
    now_ids = {w["id"] for w in now} | NEW_AFTER_2012 | KALISKA_IDS
    rings_now = [_ring(w) for w in now]
    cents_now = [_centroid(r) for r in rings_now]
    out = [(w["id"], r, _height(w["tags"])) for w, r in zip(now, rings_now)]
    for w in old:
        if w["id"] in now_ids or w["tags"].get("building") in SKIP_TYPES:
            continue
        r = _ring(w)
        c = _centroid(r)
        near = [(rn, cn) for rn, cn in zip(rings_now, cents_now) if math.dist(c, cn) < 150]
        if any(_inside(c, rn) or _inside(cn, r) for rn, cn in near):
            continue                                            # ten sam budynek przerysowany w nowszym OSM
        out.append((w["id"], r, _height(w["tags"])))
    return [b for b in out if len(b[1]) >= 3 and not _in_model_area(_centroid(b[1]))]


def build_buildings(col):
    roof_mat = _material("Mat_Okolica_Dach", roughness=0.92, vertex_tint=True)
    groups = {}
    for key, (image, tw, th) in FACADES.items():
        bm = bmesh.new()
        groups[key] = (bm, bm.loops.layers.uv.new("UVMap"), bm.loops.layers.color.new("Col"), tw, th,
                       _material(f"Mat_Okolica_Elewacja_{key}", image=image, roughness=0.9, vertex_tint=True))

    buildings = select_buildings()
    for osm_id, ring, h in buildings:
        rnd = random.Random(osm_id)
        tall = h >= TALL_M
        bm, uv, colr, tw, th, _ = groups["blok" if tall else "niska"]
        wall = (*rnd.choice(TALL_COLORS if tall else LOW_COLORS), 1.0)
        roof = (*rnd.choice(ROOF_COLORS), 1.0)
        top = BASE_Z + h
        s = 0.0
        for p0, p1 in zip(ring, ring[1:] + ring[:1]):
            L = math.dist(p0, p1)
            f = bm.faces.new([bm.verts.new((*p0, BASE_Z)), bm.verts.new((*p1, BASE_Z)),
                              bm.verts.new((*p1, top)), bm.verts.new((*p0, top))])
            f.material_index = 0
            for loop, (u, v) in zip(f.loops, [(s, 0), (s + L, 0), (s + L, h), (s, h)]):
                loop[uv].uv = (u / tw, v / th)
                loop[colr] = wall
            s += L
        try:
            f = bm.faces.new([bm.verts.new((*p, top)) for p in ring])
        except ValueError:
            continue
        f.material_index = 1
        for loop in f.loops:
            loop[uv].uv = (loop.vert.co.x / 10.0, loop.vert.co.y / 10.0)
            loop[colr] = roof

    for key, (bm, _, _, _, _, mat) in groups.items():
        _to_object(col, f"Okolica_Budynki_{key}", bm, [mat, roof_mat])
    print(f"Budynki otoczenia: {len(buildings)}")


# --- Estakada al. Włókniarzy ---
def _chain(ways):
    """Łączy odcinki jezdni o wspólnych końcach w polilinie (układ stadionu)."""
    lines = [[to_stadium(*g) for g in w["geometry"]] for w in ways]
    out = []
    while lines:
        cur = lines.pop(0)
        merged = True
        while merged:
            merged = False
            for i, ln in enumerate(lines):
                if math.dist(cur[-1], ln[0]) < 0.5:
                    cur += ln[1:]
                elif math.dist(cur[0], ln[-1]) < 0.5:
                    cur = ln[:-1] + cur
                else:
                    continue
                lines.pop(i)
                merged = True
                break
        out.append(cur)
    return out


def _resample(line, step):
    out = [line[0]]
    acc = 0.0
    for a, b in zip(line, line[1:]):
        L = math.dist(a, b)
        t = step - acc
        while t <= L:
            out.append((a[0] + (b[0] - a[0]) * t / L, a[1] + (b[1] - a[1]) * t / L))
            t += step
        acc = (acc + L) % step
    if math.dist(out[-1], line[-1]) > 0.5:
        out.append(line[-1])
    return out


def _closest(p, line):
    best = None
    for a, b in zip(line, line[1:]):
        dx, dy = b[0] - a[0], b[1] - a[1]
        t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)))
        q = (a[0] + t * dx, a[1] + t * dy)
        if best is None or math.dist(p, q) < math.dist(p, best):
            best = q
    return best


def _box(bm, center, size, rot):
    m = bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=m['verts'])
    bmesh.ops.rotate(bm, verts=m['verts'], cent=(0, 0, 0), matrix=mathutils.Matrix.Rotation(rot, 3, 'Z'))
    bmesh.ops.translate(bm, vec=center, verts=m['verts'])
    return {f for v in m['verts'] for f in v.link_faces}


def build_estakada(col):
    """Jedna płyta pod obiema jezdniami (oś = środek między osiami jezdni OSM), bariery, podpory co 30 m."""
    lines = _chain(_load_ways("estakada_wlokniarzy_2013.json"))
    lines.sort(key=len, reverse=True)
    a, b = lines[0], lines[1]
    pts = []
    for p in _resample(a, ESTAKADA_STEP):
        q = _closest(p, b)
        pts.append((((p[0] + q[0]) / 2, (p[1] + q[1]) / 2), math.dist(p, q) + ESTAKADA_CARRIAGEWAY))
    s_acc = [0.0]
    for (p, _), (q, _) in zip(pts, pts[1:]):
        s_acc.append(s_acc[-1] + math.dist(p, q))
    total = s_acc[-1]

    def z_top(s):
        return min(ESTAKADA_TOP, ESTAKADA_END + ESTAKADA_GRADE * min(s, total - s))

    road = _material("Mat_Estakada_Jezdnia", color=(0.11, 0.11, 0.12), roughness=0.88)
    concrete = _material("Mat_Estakada_Beton", color=(0.56, 0.55, 0.52), roughness=0.85)
    bm = bmesh.new()
    sections = []
    for i, ((c, w), s) in enumerate(zip(pts, s_acc)):
        p_prev, p_next = pts[max(0, i - 1)][0], pts[min(len(pts) - 1, i + 1)][0]
        dx, dy = p_next[0] - p_prev[0], p_next[1] - p_prev[1]
        L = math.hypot(dx, dy)
        n = (-dy / L, dx / L)
        zt = z_top(s)
        # przekrój: jezdnia, bariery na krawędziach (0.3 x 1.0 m), spód płyty
        prof = [(-w / 2 - 0.3, zt + 1.0), (-w / 2, zt + 1.0), (-w / 2, zt), (w / 2, zt), (w / 2, zt + 1.0),
                (w / 2 + 0.3, zt + 1.0), (w / 2 + 0.3, zt - ESTAKADA_DECK_T), (-w / 2 - 0.3, zt - ESTAKADA_DECK_T)]
        sections.append([bm.verts.new((c[0] + n[0] * o, c[1] + n[1] * o, z)) for o, z in prof])
    k = len(sections[0])
    for s0, s1 in zip(sections, sections[1:]):
        for j in range(k):
            f = bm.faces.new([s0[j], s0[(j + 1) % k], s1[(j + 1) % k], s1[j]])
            f.material_index = 0 if j == 2 else 1
    for sec in (sections[0], sections[-1][::-1]):
        bm.faces.new(sec[::-1]).material_index = 1
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # podpory: dwie słupy pod płytą, w miejscach, gdzie spód płyty jest wyżej niż 1 m nad gruntem
    s_next = ESTAKADA_PIER_STEP / 2
    for i, ((c, w), s) in enumerate(zip(pts, s_acc)):
        if s < s_next:
            continue
        s_next += ESTAKADA_PIER_STEP
        bottom = z_top(s) - ESTAKADA_DECK_T
        if bottom < 1.0:
            continue
        p_next = pts[min(len(pts) - 1, i + 1)][0]
        ang = math.atan2(p_next[1] - c[1], p_next[0] - c[0])
        for off in (-w / 4, w / 4):
            x = c[0] - math.sin(ang) * off
            y = c[1] + math.cos(ang) * off
            for f in _box(bm, (x, y, (BASE_Z + bottom) / 2), (1.2, 1.6, bottom - BASE_Z), ang):
                f.material_index = 1
    _to_object(col, "Okolica_Estakada_Wlokniarzy", bm, [road, concrete])
    print(f"Estakada: {total:.0f} m")


# --- Latarnie uliczne ---
def _lamp_offset(tags):
    """Odległość latarni od osi jezdni OSM (w prawo od kierunku obrysu)."""
    try:
        lanes = float(tags.get("lanes", ""))
    except ValueError:
        lanes = 2.0 if tags.get("oneway") == "yes" or tags.get("highway") in ("primary", "trunk") else 2.0
    if tags.get("oneway") == "yes":
        return lanes * LANE_W / 2 + LAMP_CURB
    return max(lanes, 2.0) * LANE_W / 2 + LAMP_CURB


def lamp_positions(building_rings):
    """[(x, y, kierunek ramienia (dx, dy), wysokość, wysięg)] — latarnie wzdłuż ulic z OSM 2013 i wysokie maszty."""
    out = []

    def free(p):
        x0, x1, y0, y1 = SITE_HOLE
        if x0 - 3 < p[0] < x1 + 1 and y0 - 3 < p[1] < y1 + 3:
            return False
        if math.dist(p, ATLAS_CENTER) < ATLAS_RADIUS + 3 or any(math.dist(p, q[:2]) < LAMP_MIN_GAP for q in out):
            return False
        return not any(math.dist(p, c) < r and _inside(p, ring) for ring, c, r in building_rings)

    for w in _load_ways("drogi_2013.json"):
        tags = w["tags"]
        if tags.get("bridge") or tags.get("highway") not in LAMP_TYPES:
            continue
        h, arm = LAMP_TYPES[tags["highway"]]
        line = [to_stadium(*g) for g in w["geometry"]]
        if len(line) < 2:
            continue
        off = _lamp_offset(tags)
        pts = _resample(line, LAMP_STEP)
        for i, p in enumerate(pts[1:-1], 1):
            a, b = pts[i - 1], pts[i + 1]
            L = math.dist(a, b)
            if L < 1e-3:
                continue
            right = ((b[1] - a[1]) / L, -(b[0] - a[0]) / L)
            q = (p[0] + right[0] * off, p[1] + right[1] * off)
            if free(q):
                out.append((q[0], q[1], (-right[0], -right[1]), h, arm))
    for m in _load_ways("maszty_oswietleniowe.json"):
        q = to_stadium(*m["geometry"][0])
        if free(q):
            out.append((q[0], q[1], None, HIGH_MAST_H, 0.0))
    return out


def build_lamps(col):
    """Słupy z wygiętym ramieniem i oprawą (spód oprawy: materiał świecący nocą), wysokie maszty z wieńcem opraw."""
    rings = []
    for _, ring, _ in select_buildings():
        c = _centroid(ring)
        rings.append((ring, c, max(math.dist(c, p) for p in ring)))
    lamps = lamp_positions(rings)
    steel = _material("Mat_Latarnia_Stal", color=(0.52, 0.53, 0.54), roughness=0.55)
    glow = _material("Mat_Lampa_Sodowa", color=(0.75, 0.72, 0.62), roughness=0.4)
    bm = bmesh.new()
    heads = []

    def tube(p0, p1, r0, r1, seg=6):
        v = mathutils.Vector(p1) - mathutils.Vector(p0)
        m = mathutils.Matrix.Translation((mathutils.Vector(p0) + mathutils.Vector(p1)) / 2) @ \
            v.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        return bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r0, radius2=r1, depth=v.length,
                                     matrix=m)['verts']

    def head(x, y, z, yaw, size=(0.75, 0.32, 0.16)):
        vs = bmesh.ops.create_cube(bm, size=1.0, matrix=mathutils.Matrix.Translation((x, y, z)) @
                                   mathutils.Matrix.Rotation(yaw, 4, 'Z') @ mathutils.Matrix.Diagonal((*size, 1)))['verts']
        for f in {f for v in vs for f in v.link_faces}:
            f.material_index = 1
        heads.append((round(x, 2), round(z - size[2] / 2, 2), round(-y, 2)))     # three.js: (X, Z, -Y)

    for x, y, d, h, arm in lamps:
        z0 = BASE_Z
        tube((x, y, z0), (x, y, h - 0.4), 0.11, 0.06)
        if d is None:                                                       # wysoki maszt: wieniec 4 opraw
            for k in range(4):
                a = math.pi / 2 * k + 0.4
                head(x + 0.7 * math.cos(a), y + 0.7 * math.sin(a), h, a, (0.6, 0.5, 0.25))
            continue
        # ramię: łuk od szczytu słupa do oprawy (wysięg arm w stronę jezdni, lekko w górę)
        prev = (x, y, h - 0.4)
        for k in range(1, 5):
            t = k / 4
            p = (x + d[0] * arm * t, y + d[1] * arm * t, h - 0.4 + 0.4 * math.sin(t * math.pi / 2))
            tube(prev, p, 0.05, 0.045, 5)
            prev = p
        head(prev[0] + d[0] * 0.3, prev[1] + d[1] * 0.3, prev[2] - 0.05, math.atan2(d[1], d[0]))
    obj = _to_object(col, "Okolica_Latarnie", bm, [steel, glow])
    obj["glowice"] = [c for p in heads for c in p]                         # extras glTF -> userData.glowice
    print(f"Latarnie: {len(lamps)}, oprawy: {len(heads)}")


# --- Grunt z ortofotomapy ---
def build_ortho_ground(col):
    lat0, lon0, lat1, lon1 = ORTHO_BBOX
    nu, nv = ORTHO_GRID
    bm = bmesh.new()
    grid = [[bm.verts.new((*to_stadium(lat0 + (lat1 - lat0) * j / nv, lon0 + (lon1 - lon0) * i / nu), GROUND_Z))
             for i in range(nu + 1)] for j in range(nv + 1)]
    for j in range(nv):
        for i in range(nu):
            bm.faces.new([grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]])
    holes = [SITE_HOLE] + UNDERPASS_HOLES                  # teren stadionu i otwory przejścia pod Bandurskiego
    for x0, x1, y0, y1 in holes:
        for co, no in (((x0, 0, 0), (1, 0, 0)), ((x1, 0, 0), (1, 0, 0)), ((0, y0, 0), (0, 1, 0)), ((0, y1, 0), (0, 1, 0))):
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
    hole = [f for f in bm.faces if any(x0 < f.calc_center_median().x < x1 and y0 < f.calc_center_median().y < y1
                                       for x0, x1, y0, y1 in holes)]
    bmesh.ops.delete(bm, geom=hole, context='FACES')
    uv = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for loop in f.loops:
            lat, lon = to_latlon(loop.vert.co.x, loop.vert.co.y)
            loop[uv].uv = ((lon - lon0) / (lon1 - lon0), (lat - lat0) / (lat1 - lat0))
    mat = _material("Mat_Okolica_Ortofoto_2012", image="orto_2012_okolica.jpg", roughness=1.0, factor=ORTHO_ALBEDO)
    _to_object(col, "Okolica_Grunt_Ortofoto", bm, [mat])


def build_okolica():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    col = bpy.data.collections.new("Okolica")
    bpy.context.scene.collection.children.link(col)
    build_ortho_ground(col)
    build_buildings(col)
    build_estakada(col)
    build_lamps(col)
    from build_kaliska import build_kaliska        # build_kaliska importuje ten moduł
    build_kaliska(col)
    fbx_path = arg("fbx")
    if fbx_path:
        # port do Unity (tools/fbx_export.py); otoczenie na razie w stanie z 2012 r. także przy --era 1998
        # (filtr budynków i archiwalna ortofotomapa: audyt docs/stan_1998.md)
        fbx_export.export(fbx_path)
        return
    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=OUT_PATH, export_format='GLB', export_apply=True, export_yup=True,
                              export_extras=True)
    print(f"Wyeksportowano otoczenie: {OUT_PATH} ({os.path.getsize(OUT_PATH) / 1024 / 1024:.2f} MB)")


if __name__ == "__main__":
    build_okolica()
