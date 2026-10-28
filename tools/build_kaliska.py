"""
Dworzec Łódź Kaliska w stanie z 2012 r. (część otoczenia, wywoływana z tools/build_okolica.py).
Wzory: zdjecia/kaliska_commons (Wikimedia Commons 2005–2015), zdjecia/okolica_sv (Street View 09.2011), ortofotomapa 2012;
tekstury rysowane procedurą (generate_kaliska_textures), nie wycinane ze zdjęć.
- budynek dworca (OSM 101005080): kremowa bryła z pasami okien w turkusowych ramach, przeszklony portal z łukiem
  od strony placu (południe), przeszklony świetlik łukowy nad halą, napis „ŁÓDŹ KALISKA” na dachu,
- perony z OSM 2013 (wielokąty) podniesione o PLATFORM_H, trzy krótkie wiaty z 2012 r. (ortofotomapa) z łukowymi czołami,
- pawilon przy al. Unii, ceglana nastawnia przy wiadukcie, turkusowa wiata dworca autobusowego,
- dwa elektryczne zespoły trakcyjne w barwach Przewozów Regionalnych na torach przy peronach (skośne czoła z szybą),
- tory z OSM 2013: podsypka z podkładami (tekstura) i szyny, sieć trakcyjna (słupy z wysięgnikiem, przewód jezdny),
  tablice peronowe z zegarem,
- kładka dla pieszych nad al. Bandurskiego (OSM: kladka.json) na słupach, z czerwonym gzymsem i balustradą, schody
  z kładki na plac przed dworcem i na chodniki.
Układ stadionu: X — wschód, Y — północ, metry, początek w środku boiska.
"""
import math
import os

import bmesh
import mathutils

import build_okolica as bo
from generate_stadium_textures import KALISKA_FACADE_M, KALISKA_GLASS_M, TRAIN_TEX_M, TRACK_TEX_M

STATION, PAVILION, NASTAWNIA, BUS_CANOPY = 101005080, 101005230, 133400716, 103270453
STATION_H, PORTAL_W, PORTAL_D, PORTAL_H = 8.5, 12.0, 4.0, 7.5
SKYLIGHT_R = 4.0
SIGN_W, SIGN_H = 13.0, 1.6
PLATFORM_H = 0.55
PLATFORM_NAMES = ("Peron 1", "Peron 2", "Peron 3", "Peron 4", "Peron 5", "Peron 6")
# wiaty peronowe z 2012 r. (ortofotomapa): środek (X, Y) i długość; oś wzdłuż torów
CANOPIES_2012 = [((132.5, -53.5), 33.0), ((150.0, -51.0), 38.0), ((170.0, -56.5), 33.0)]
CANOPY_W, CANOPY_TOP = 8.0, PLATFORM_H + 3.8
# pociągi: punkt na torze (środek składu) i liczba wagonów
TRAINS = [((141.0, -25.0), 3), ((160.5, 5.0), 2)]
CAR_L, CAR_W, CAR_H, CAR_GAP = TRAIN_TEX_M, 2.9, 4.0, 0.8
NOSE_L = 1.6                                        # skos czoła wagonu sterowniczego
# tory: podsypka (szerokość, wierzch), szyny (rozstaw osi, przekrój), krok próbkowania osi
BALLAST_W, BALLAST_Z = TRACK_TEX_M[0], 0.05
GAUGE, RAIL_W, RAIL_H = 1.50, 0.07, 0.16
TRACK_STEP = 4.0
# sieć trakcyjna: słup co MAST_STEP z boku toru (odstęp od osi), przewód jezdny na WIRE_Z
MAST_STEP, MAST_OFF, MAST_H, WIRE_Z = 55.0, 2.6, 7.6, 5.6
MAST_CLEAR = 2.3                                    # minimalna odległość słupa od osi innego toru
SIGN_POLE_H = 3.4
# kładka: obszar (x0, x1, y0, y1), wierzch pomostu, szerokość, grubość, rozstaw słupów, wejście schodami na plac
FOOTBRIDGE_AREA = (175.0, 235.0, -400.0, -215.0)
DECK_Z, DECK_W, DECK_T, DECK_PIER_STEP = 5.5, 4.0, 0.7, 12.0
STEP_RISE, STEP_RUN, STAIR_W = 0.16, 0.32, 2.6


def _obb(ring):
    """Prostokąt wzdłuż najdłuższej krawędzi: (narożniki CCW, oś długa, oś poprzeczna, długość, szerokość, środek)."""
    a, b = max(zip(ring, ring[1:] + ring[:1]), key=lambda e: math.dist(*e))
    L = math.dist(a, b)
    ax = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
    px = (-ax[1], ax[0])
    us = [p[0] * ax[0] + p[1] * ax[1] for p in ring]
    vs = [p[0] * px[0] + p[1] * px[1] for p in ring]
    u0, u1, v0, v1 = min(us), max(us), min(vs), max(vs)
    P = lambda u, v: (u * ax[0] + v * px[0], u * ax[1] + v * px[1])
    c = P((u0 + u1) / 2, (v0 + v1) / 2)
    return [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)], ax, px, u1 - u0, v1 - v0, c


def _ccw(r):
    return r if sum(r[i][0] * r[i - 1][1] - r[i - 1][0] * r[i][1] for i in range(len(r))) < 0 else r[::-1]


class Meshes:
    """Jedna siatka na klucz; materiał przypisany do klucza."""

    def __init__(self):
        self.parts = {}

    def get(self, key, mat):
        if key not in self.parts:
            bm = bmesh.new()
            self.parts[key] = (bm, bm.loops.layers.uv.new("UVMap"), mat)
        return self.parts[key][:2]

    def face(self, key, mat, pts, uvs=None):
        bm, uv = self.get(key, mat)
        f = bm.faces.new([bm.verts.new(p) for p in pts])
        if uvs:
            for loop, t in zip(f.loops, uvs):
                loop[uv].uv = t
        return f

    def finish(self, col):
        for key, (bm, _, mat) in self.parts.items():
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bo._to_object(col, f"Kaliska_{key}", bm, [mat])


def prism(m, key, mat, ring, z0, z1, tile=None, cap=None):
    """Ściany graniastosłupa (UV w kaflach tile=(w, h) albo 0..1) i opcjonalny dach cap=(klucz, materiał)."""
    s = 0.0
    for p0, p1 in zip(ring, ring[1:] + ring[:1]):
        L = math.dist(p0, p1)
        if tile:
            uvs = [(s / tile[0], z0 / tile[1]), ((s + L) / tile[0], z0 / tile[1]),
                   ((s + L) / tile[0], z1 / tile[1]), (s / tile[0], z1 / tile[1])]
        else:
            uvs = [(0, 0), (1, 0), (1, 1), (0, 1)]
        m.face(key, mat, [(*p0, z0), (*p1, z0), (*p1, z1), (*p0, z1)], uvs)
        s += L
    if cap:
        m.face(*cap, [(*p, z1) for p in ring])


def vault(m, key, mat, c, ax, px, length, r, z, tile, seg=12, cap_ends=True):
    """Półwalec (łuk) o osi ax długości length, promieniu r, na wysokości z; UV w metrach / tile."""
    ring = [(math.cos(math.pi * i / seg), math.sin(math.pi * i / seg)) for i in range(seg + 1)]
    for (c0, s0), (c1, s1) in zip(ring, ring[1:]):
        pts, uvs = [], []
        for t, (cc, ss) in ((-1, (c0, s0)), (1, (c0, s0)), (1, (c1, s1)), (-1, (c1, s1))):
            pts.append((c[0] + ax[0] * t * length / 2 + px[0] * cc * r, c[1] + ax[1] * t * length / 2 + px[1] * cc * r,
                        z + ss * r))
            uvs.append((t * length / 2 / tile, math.atan2(ss, cc) * r / tile))
        m.face(key, mat, pts, uvs)
    if cap_ends:
        for t in (-1, 1):
            pts = [(c[0] + ax[0] * t * length / 2 + px[0] * cc * r, c[1] + ax[1] * t * length / 2 + px[1] * cc * r,
                    z + ss * r) for cc, ss in ring]
            m.face(key, mat, pts, [((p[0] * px[0] + p[1] * px[1]) / tile, (p[2] - z) / tile) for p in pts])


def _mats():
    return {
        'facade': bo._material("Mat_Kaliska_Elewacja", image="kaliska_elewacja.png", roughness=0.85),
        'glass': bo._material("Mat_Kaliska_Szklo", image="kaliska_szklo.png", roughness=0.2),
        'roof': bo._material("Mat_Kaliska_Dach", color=(0.32, 0.32, 0.33), roughness=0.9),
        'sign': bo._material("Mat_Kaliska_Napis", image="kaliska_napis.png", roughness=0.5, alpha=True),
        'teal': bo._material("Mat_Kaliska_Turkus", color=(0.10, 0.42, 0.40), roughness=0.5),
        'cream': bo._material("Mat_Kaliska_Wiata", color=(0.84, 0.80, 0.68), roughness=0.8),
        'blue': bo._material("Mat_Kaliska_Slupy", color=(0.12, 0.30, 0.62), roughness=0.5),
        'platform': bo._material("Mat_Kaliska_Peron", image="chodnik_plyty.png", roughness=0.9, factor=(0.95, 0.66, 0.60)),
        'edge': bo._material("Mat_Kaliska_Krawedz", color=(0.62, 0.61, 0.58), roughness=0.9),
        'yellow': bo._material("Mat_Kaliska_Pawilon", image="facade_niska.png", roughness=0.9, factor=(0.95, 0.78, 0.40)),
        'sheet': bo._material("Mat_Kaliska_Blacha", color=(0.80, 0.72, 0.52), roughness=0.7),
        'dark_glass': bo._material("Mat_Kaliska_Szyby", color=(0.12, 0.16, 0.18), roughness=0.25),
        'wood': bo._material("Mat_Kaliska_Deski", color=(0.30, 0.19, 0.11), roughness=0.8),
        'brick': bo._material("Mat_Kaliska_Cegla", image="facade_niska.png", roughness=0.9, factor=(0.62, 0.34, 0.24)),
        'tin': bo._material("Mat_Kaliska_Dach_Blacha", color=(0.34, 0.31, 0.30), roughness=0.7),
        'train': bo._material("Mat_Pociag_PR", image="pociag_pr.png", roughness=0.45),
        'train_end': bo._material("Mat_Pociag_Czolo", color=(0.78, 0.10, 0.14), roughness=0.45),
        'train_roof': bo._material("Mat_Pociag_Dach", color=(0.55, 0.56, 0.58), roughness=0.6),
        'windscreen': bo._material("Mat_Pociag_Szyba", color=(0.06, 0.08, 0.10), roughness=0.15),
        'ballast': bo._material("Mat_Tory_Podsypka", image="tory.png", roughness=0.95),
        'rail': bo._material("Mat_Tory_Szyny", color=(0.36, 0.33, 0.31), roughness=0.5),
        'mast': bo._material("Mat_Trakcja_Slupy", color=(0.40, 0.42, 0.40), roughness=0.6),
        'wire': bo._material("Mat_Trakcja_Przewod", color=(0.20, 0.22, 0.20), roughness=0.5),
        'board': bo._material("Mat_Tablica_Peronowa", image="tablica_peronowa.png", roughness=0.5),
        'clock': bo._material("Mat_Zegar_Peronowy", image="zegar_peronowy.png", roughness=0.5),
        'deck': bo._material("Mat_Kladka_Beton", color=(0.62, 0.61, 0.58), roughness=0.85),
        'deck_top': bo._material("Mat_Kladka_Nawierzchnia", image="chodnik_plyty.png", roughness=0.9,
                                 factor=(0.80, 0.52, 0.46)),
        'fascia': bo._material("Mat_Kladka_Gzyms", color=(0.55, 0.16, 0.12), roughness=0.7),
        'railing': bo._material("Mat_Kladka_Balustrada", color=(0.70, 0.72, 0.72), roughness=0.5),
    }


def _ring_of(name, osm_id):
    return next(bo._ring(w) for w in bo._load_ways(name) if w["id"] == osm_id)


def build_station(m, M):
    """Budynek dworca: bryła, portal z łukiem od placu (południe), świetlik nad halą, napis na dachu."""
    rect, ax, px, L, W, c = _obb(_ring_of("budynki_2013.json", STATION))
    if ax[1] > 0:                                   # ax ku południowi: tam plac i wejście
        ax, px = (-ax[0], -ax[1]), (-px[0], -px[1])
    P = lambda u, v: (c[0] + ax[0] * u + px[0] * v, c[1] + ax[1] * u + px[1] * v)
    z0 = bo.BASE_Z
    prism(m, "Dworzec", M['facade'], _ccw([P(-L / 2, -W / 2), P(L / 2, -W / 2), P(L / 2, W / 2), P(-L / 2, W / 2)]),
          z0, STATION_H, tile=KALISKA_FACADE_M, cap=("Dworzec_Dach", M['roof']))
    # portal: przeszklony prostopadłościan wysunięty przed fasadę i łuk nad nim (oś prostopadła do fasady)
    hw = PORTAL_W / 2
    front = L / 2 + PORTAL_D
    prism(m, "Szklo", M['glass'], _ccw([P(L / 2 - 1, -hw), P(front, -hw), P(front, hw), P(L / 2 - 1, hw)]),
          z0, PORTAL_H, tile=(KALISKA_GLASS_M, KALISKA_GLASS_M))
    vault(m, "Szklo", M['glass'], P(L / 2 + PORTAL_D / 2 - 4, 0), ax, px, PORTAL_D + 8, hw, PORTAL_H, KALISKA_GLASS_M)
    # świetlik nad halą wzdłuż osi budynku
    vault(m, "Szklo", M['glass'], P(-2, 0), ax, px, L - 16, SKYLIGHT_R, STATION_H, KALISKA_GLASS_M)
    # napis na krawędzi dachu fasady, na zachodnim skrzydle (obie strony płyty), na słupkach
    v0, v1 = hw + 1.0, hw + 1.0 + SIGN_W
    for side in (1, -1):
        a, b = P(L / 2 + 0.05 * side, v1 if side > 0 else v0), P(L / 2 + 0.05 * side, v0 if side > 0 else v1)
        u = (1, 0) if side > 0 else (0, 1)          # od placu (side > 0) napis czytelny
        m.face("Napis", M['sign'], [(*a, STATION_H + 0.3), (*b, STATION_H + 0.3), (*b, STATION_H + 0.3 + SIGN_H),
                                    (*a, STATION_H + 0.3 + SIGN_H)],
               [(u[0], 0), (u[1], 0), (u[1], 1), (u[0], 1)])
    for v in (v0 + 1, (v0 + v1) / 2, v1 - 1):
        p = P(L / 2, v)
        bm, _ = m.get("Turkus", M['teal'])
        bmesh.ops.create_cube(bm, size=1.0, matrix=mathutils.Matrix.Translation((*p, STATION_H + 0.15)) @
                              mathutils.Matrix.Diagonal((0.08, 0.08, 0.3, 1)))
    # turkusowe daszki nad oknami parteru zachodniego skrzydła (Lodz Kaliska train station (7993452209).jpg)
    for v in (hw + 3, hw + 9, -hw - 3, -hw - 9):
        a, b = P(L / 2, v - 1.5), P(L / 2, v + 1.5)
        oa, ob = P(L / 2 + 1.0, v - 1.5), P(L / 2 + 1.0, v + 1.5)
        m.face("Turkus", M['teal'], [(*a, 3.4), (*b, 3.4), (*ob, 2.8), (*oa, 2.8)])


def build_platforms(m, M):
    """Perony z OSM 2013 (zamknięte wielokąty) podniesione o PLATFORM_H: płyty na wierzchu, krawędź z betonu."""
    for w in bo._load_ways("kolej_2013.json"):
        if w["tags"].get("name") not in PLATFORM_NAMES:
            continue
        ring = _ccw(bo._ring(w))
        if len(ring) < 3:
            continue
        prism(m, "Perony_Krawedz", M['edge'], ring, bo.BASE_Z, PLATFORM_H)
        m.face("Perony", M['platform'], [(*p, PLATFORM_H) for p in ring], [(p[0] / 2, p[1] / 2) for p in ring])


def _track_dir(p):
    """Kierunek najbliższego toru (z OSM 2013) w punkcie p."""
    best = None
    for w in bo._load_ways("kolej_2013.json"):
        if w["tags"].get("railway") != "rail":
            continue
        line = [bo.to_stadium(*g) for g in w["geometry"]]
        for a, b in zip(line, line[1:]):
            q = bo._closest(p, [a, b])
            d = math.dist(p, q)
            if best is None or d < best[0]:
                L = math.dist(a, b)
                best = (d, q, ((b[0] - a[0]) / L, (b[1] - a[1]) / L))
    return best[1], best[2]


def _canopy(m, M, c, ax, length, width, top, fascia, arches):
    """Wiata: płyta z gzymsem na słupach w osi co 9 m; arches — półkoliste czoła na końcach (2012: perony)."""
    px = (-ax[1], ax[0])
    P = lambda u, v: (c[0] + ax[0] * u + px[0] * v, c[1] + ax[1] * u + px[1] * v)
    slab = _ccw([P(-length / 2, -width / 2), P(length / 2, -width / 2), P(length / 2, width / 2), P(-length / 2, width / 2)])
    prism(m, fascia[0], fascia[1], slab, top - 0.5, top, cap=fascia)
    m.face(*fascia, [(*p, top - 0.5) for p in slab[::-1]])
    n = max(2, int(length // 9) + 1)
    for k in range(n):
        u = -length / 2 + 2 + (length - 4) * k / (n - 1)
        prism(m, "Slupy", M['blue'], _ccw([P(u - 0.15, -0.15), P(u + 0.15, -0.15), P(u + 0.15, 0.15), P(u - 0.15, 0.15)]),
              PLATFORM_H if arches else bo.BASE_Z, top - 0.5)
    if arches:
        r = min(width / 2, 3.5)
        for u in (-length / 2, length / 2):
            pts = [(*P(u, r * math.cos(math.pi * i / 12)), top + r * 0.8 * math.sin(math.pi * i / 12)) for i in range(13)]
            m.face(*fascia, pts)
            m.face(*fascia, pts[::-1])


def build_canopies(m, M):
    for c, length in CANOPIES_2012:
        _, ax = _track_dir(c)
        _canopy(m, M, c, ax, length, CANOPY_W, CANOPY_TOP, ("Wiaty_Peronowe", M['cream']), arches=True)
    rect, ax, _, L, W, c = _obb(_ring_of("budynki_2013.json", BUS_CANOPY))
    _canopy(m, M, c, ax, L, W, 3.8, ("Wiata_Autobusowa", M['teal']), arches=False)


def build_pavilion(m, M):
    """Pawilon przy al. Unii: północna połowa — niski żółty budynek, południowa — hala z pasem okien
    i dachem wysuniętym na południe (spód z desek, wznosi się ku krawędzi)."""
    rect, ax, px, L, W, c = _obb(_ring_of("budynki_2013.json", PAVILION))
    if ax[1] > 0:
        ax, px = (-ax[0], -ax[1]), (-px[0], -px[1])
    P = lambda u, v: (c[0] + ax[0] * u + px[0] * v, c[1] + ax[1] * u + px[1] * v)
    box = lambda u0, u1, v0, v1: _ccw([P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)])
    z = bo.BASE_Z
    prism(m, "Pawilon_Zolty", M['yellow'], box(-L / 2, 0, -W / 2, W / 2), z, 4.3, tile=(6.0, 6.4),
          cap=("Dworzec_Dach", M['roof']))
    hall = box(0, L / 2, -W / 2, W / 2)
    prism(m, "Pawilon_Blacha", M['sheet'], hall, z, 3.8)
    prism(m, "Szyby", M['dark_glass'], hall, 3.8, 5.5)
    u0, u1, v0, v1 = -2.0, L / 2 + 9.0, -W / 2 - 2.0, W / 2 + 2.0
    zb = lambda u: 5.7 + 1.5 * (u - u0) / (u1 - u0)
    corners = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    bot = [(*P(u, v), zb(u)) for u, v in corners]
    top = [(*P(u, v), zb(u) + 0.6) for u, v in corners]
    m.face("Deski", M['wood'], bot[::-1])
    m.face("Dworzec_Dach", M['roof'], top)
    for i in range(4):
        j = (i + 1) % 4
        m.face("Dworzec_Dach", M['roof'], [bot[i], bot[j], top[j], top[i]])


def build_nastawnia(m, M):
    ring = _ccw(_ring_of("budynki_2013.json", NASTAWNIA))
    prism(m, "Nastawnia", M['brick'], ring, bo.BASE_Z, 7.5, tile=(6.0, 6.4))
    c = bo._centroid(ring)
    inner = [(c[0] + (p[0] - c[0]) * 0.25, c[1] + (p[1] - c[1]) * 0.25) for p in ring]
    for (a, b), (ia, ib) in zip(zip(ring, ring[1:] + ring[:1]), zip(inner, inner[1:] + inner[:1])):
        m.face("Dach_Blacha", M['tin'], [(*a, 7.5), (*b, 7.5), (*ib, 10.0), (*ia, 10.0)])
    m.face("Dach_Blacha", M['tin'], [(*p, 10.0) for p in inner])


def build_trains(m, M):
    """Zespoły trakcyjne: wagony-prostopadłościany wzdłuż toru, bok z teksturą (UV na długość wagonu)."""
    z0, z1 = 0.05, CAR_H
    for p, cars in TRAINS:
        c, ax = _track_dir(p)
        px = (-ax[1], ax[0])
        total = cars * CAR_L + (cars - 1) * CAR_GAP
        for k in range(cars):
            u0 = -total / 2 + k * (CAR_L + CAR_GAP)
            u1 = u0 + CAR_L
            P = lambda u, v: (c[0] + ax[0] * u + px[0] * v, c[1] + ax[1] * u + px[1] * v)
            a, b, cc, d = P(u0, -CAR_W / 2), P(u1, -CAR_W / 2), P(u1, CAR_W / 2), P(u0, CAR_W / 2)
            m.face("Pociagi", M['train'], [(*a, z0), (*b, z0), (*b, z1), (*a, z1)], [(0, 0), (1, 0), (1, 1), (0, 1)])
            m.face("Pociagi", M['train'], [(*cc, z0), (*d, z0), (*d, z1), (*cc, z1)], [(0, 0), (1, 0), (1, 1), (0, 1)])
            m.face("Pociagi_Dach", M['train_roof'], [(*a, z1), (*b, z1), (*cc, z1), (*d, z1)])
            for end, (p0, p1), sgn in ((k == 0, (d, a), -1), (k == cars - 1, (b, cc), 1)):
                if not end:
                    m.face("Pociagi_Czolo", M['train_end'], [(*p0, z0), (*p1, z0), (*p1, z1), (*p0, z1)])
                    continue
                # czoło: pion do 1,6 m, wyżej skos cofnięty o NOSE_L z szybą, dach skrócony
                back = (-ax[0] * sgn * NOSE_L, -ax[1] * sgn * NOSE_L)
                q0, q1 = (p0[0] + back[0], p0[1] + back[1]), (p1[0] + back[0], p1[1] + back[1])
                zm = 1.6
                m.face("Pociagi_Czolo", M['train_end'], [(*p0, z0), (*p1, z0), (*p1, zm), (*p0, zm)])
                m.face("Pociagi_Szyba", M['windscreen'], [(*p0, zm), (*p1, zm), (*q1, z1), (*q0, z1)])
                for pa, qa in ((p0, q0), (p1, q1)):                  # trójkąty boczne skosu
                    m.face("Pociagi_Czolo", M['train_end'], [(*pa, zm), (*qa, z1), (*pa, z1)])
                m.face("Pociagi_Dach", M['train_roof'], [(*q0, z1), (*q1, z1), (*p1, z1), (*p0, z1)])


def _track_lines():
    return [[bo.to_stadium(*g) for g in w["geometry"]] for w in bo._load_ways("kolej_2013.json")
            if w["tags"].get("railway") == "rail" and len(w["geometry"]) >= 2]


def _ribbon(m, key, mat, pts, off0, off1, z, v_scale=None):
    """Pas wzdłuż polilinii pts między przesunięciami off0, off1 (w lewo od kierunku), na wysokości z."""
    acc = 0.0
    prev = None
    for i, p in enumerate(pts):
        a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]
        L = math.dist(a, b) or 1.0
        n = (-(b[1] - a[1]) / L, (b[0] - a[0]) / L)
        if i:
            acc += math.dist(pts[i - 1], p)
        cur = ((p[0] + n[0] * off0, p[1] + n[1] * off0), (p[0] + n[0] * off1, p[1] + n[1] * off1), acc)
        if prev:
            v0, v1 = (prev[2] / v_scale, cur[2] / v_scale) if v_scale else (0, 1)
            m.face(key, mat, [(*prev[0], z), (*prev[1], z), (*cur[1], z), (*cur[0], z)],
                   [(0, v0), (1, v0), (1, v1), (0, v1)])
        prev = cur


def build_tracks(m, M):
    """Podsypka z podkładami (tekstura wzdłuż toru) i dwie szyny (wierzch i boki) dla każdego toru z OSM 2013."""
    for line in _track_lines():
        pts = bo._resample(line, TRACK_STEP)
        if len(pts) < 2:
            continue
        _ribbon(m, "Tory_Podsypka", M['ballast'], pts, BALLAST_W / 2, -BALLAST_W / 2, BALLAST_Z, TRACK_TEX_M[1])
        for side in (-1, 1):
            o = side * GAUGE / 2
            zt = BALLAST_Z + RAIL_H
            _ribbon(m, "Tory_Szyny", M['rail'], pts, o + RAIL_W / 2, o - RAIL_W / 2, zt)
            for e in (o + RAIL_W / 2, o - RAIL_W / 2):                 # boki szyny: pionowe pasy
                acc_prev = None
                for i, p in enumerate(pts):
                    a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]
                    L = math.dist(a, b) or 1.0
                    q = (p[0] - (b[1] - a[1]) / L * e, p[1] + (b[0] - a[0]) / L * e)
                    if acc_prev:
                        m.face("Tory_Szyny", M['rail'], [(*acc_prev, BALLAST_Z), (*q, BALLAST_Z), (*q, zt), (*acc_prev, zt)])
                    acc_prev = q


def build_catenary(m, M):
    """Słupy trakcyjne co MAST_STEP z boku toru (strona bez sąsiedniego toru), wysięgnik nad oś, przewód jezdny
    nad każdym torem. Słupy nie stają na międzytorzu węższym niż MAST_CLEAR ani na peronach pod wiatami."""
    lines = _track_lines()
    for li, line in enumerate(lines):
        pts = bo._resample(line, TRACK_STEP)
        if len(pts) < 2:
            continue
        # przewód jezdny
        _ribbon(m, "Trakcja_Przewod", M['wire'], pts, 0.03, -0.03, WIRE_Z)
        others = [l for k, l in enumerate(lines) if k != li]
        s_next = MAST_STEP / 2
        acc = 0.0
        for i in range(1, len(pts) - 1):
            acc += math.dist(pts[i - 1], pts[i])
            if acc < s_next:
                continue
            s_next += MAST_STEP
            a, b, p = pts[i - 1], pts[i + 1], pts[i]
            L = math.dist(a, b)
            n = (-(b[1] - a[1]) / L, (b[0] - a[0]) / L)
            for side in (1, -1):
                q = (p[0] + n[0] * side * MAST_OFF, p[1] + n[1] * side * MAST_OFF)
                if all(math.dist(q, bo._closest(q, o)) > MAST_CLEAR for o in others if
                       min(math.dist(q, v) for v in o[::max(1, len(o) // 20)]) < 60 or len(o) < 40):
                    break
            else:
                continue
            bm, _ = m.get("Trakcja_Slupy", M['mast'])
            bmesh.ops.create_cube(bm, size=1.0, matrix=mathutils.Matrix.Translation((*q, (bo.BASE_Z + MAST_H) / 2)) @
                                  mathutils.Matrix.Rotation(math.atan2(n[1], n[0]), 4, 'Z') @
                                  mathutils.Matrix.Diagonal((0.25, 0.35, MAST_H - bo.BASE_Z, 1)))
            # wysięgnik: od słupa nad oś toru, na wysokości przewodu + 1 m
            mid = ((q[0] + p[0]) / 2, (q[1] + p[1]) / 2)
            bmesh.ops.create_cube(bm, size=1.0, matrix=mathutils.Matrix.Translation((*mid, WIRE_Z + 1.0)) @
                                  mathutils.Matrix.Rotation(math.atan2(n[1], n[0]), 4, 'Z') @
                                  mathutils.Matrix.Diagonal((MAST_OFF + 0.4, 0.08, 0.08, 1)))


def build_platform_signs(m, M):
    """Tablica „peron | ŁÓDŹ KALISKA” z zegarem pod spodem na słupie, w środku każdego peronu, wzdłuż torów."""
    for w in bo._load_ways("kolej_2013.json"):
        if w["tags"].get("name") not in PLATFORM_NAMES:
            continue
        ring = bo._ring(w)
        c = bo._centroid(ring)
        _, ax = _track_dir(c)
        px = (-ax[1], ax[0])
        z0 = PLATFORM_H
        bm, _ = m.get("Trakcja_Slupy", M['mast'])
        bmesh.ops.create_cube(bm, size=1.0, matrix=mathutils.Matrix.Translation((*c, z0 + SIGN_POLE_H / 2)) @
                              mathutils.Matrix.Diagonal((0.1, 0.1, SIGN_POLE_H, 1)))
        for side in (1, -1):                                         # dwustronnie, lico wzdłuż osi toru
            e = (px[0] * 0.06 * side, px[1] * 0.06 * side)
            A = (c[0] - ax[0] * 1.6 * side + e[0], c[1] - ax[1] * 1.6 * side + e[1])
            B = (c[0] + ax[0] * 1.6 * side + e[0], c[1] + ax[1] * 1.6 * side + e[1])
            zt = z0 + SIGN_POLE_H
            m.face("Tablice", M['board'], [(*A, zt - 0.8), (*B, zt - 0.8), (*B, zt), (*A, zt)],
                   [(0, 0), (1, 0), (1, 1), (0, 1)])
            A2 = (c[0] - ax[0] * 0.3 * side + e[0], c[1] - ax[1] * 0.3 * side + e[1])
            B2 = (c[0] + ax[0] * 0.3 * side + e[0], c[1] + ax[1] * 0.3 * side + e[1])
            m.face("Zegary", M['clock'], [(*A2, zt - 1.45), (*B2, zt - 1.45), (*B2, zt - 0.85), (*A2, zt - 0.85)],
                   [(0, 0), (1, 0), (1, 1), (0, 1)])


def _box(m, key, mat, c, size, yaw):
    bm, _ = m.get(key, mat)
    bmesh.ops.create_cube(bm, size=1.0, matrix=mathutils.Matrix.Translation(c) @
                          mathutils.Matrix.Rotation(yaw, 4, 'Z') @ mathutils.Matrix.Diagonal((*size, 1)))


def build_footbridge(m, M):
    """Pomost wzdłuż kładek z OSM (w FOOTBRIDGE_AREA): płyta z gzymsem, nawierzchnia, balustrady, słupy;
    schody z OSM, których jeden koniec jest przy pomoście, a drugi dalej niż 3 m — od pomostu do gruntu."""
    x0, x1, y0, y1 = FOOTBRIDGE_AREA
    inside = lambda pts: all(x0 < p[0] < x1 and y0 < p[1] < y1 for p in pts)
    ways = bo._load_ways("kladka.json")
    decks = [[bo.to_stadium(*g) for g in w["geometry"]] for w in ways if w["tags"].get("highway") == "footway"]
    decks = [d for d in decks if len(d) >= 2 and inside(d)]
    for line in decks:
        pts = bo._resample(line, 2.0)
        if len(pts) < 2:
            continue
        _ribbon(m, "Kladka_Nawierzchnia", M['deck_top'], pts, DECK_W / 2, -DECK_W / 2, DECK_Z, 2.0)
        _ribbon(m, "Kladka", M['deck'], pts, -DECK_W / 2, DECK_W / 2, DECK_Z - DECK_T)
        for side in (1, -1):                                    # gzyms i balustrada po obu stronach
            o = side * DECK_W / 2
            prev = None
            acc = 0.0
            for i, p in enumerate(pts):
                a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]
                L = math.dist(a, b) or 1.0
                q = (p[0] - (b[1] - a[1]) / L * o, p[1] + (b[0] - a[0]) / L * o)
                if prev:
                    m.face("Kladka_Gzyms", M['fascia'], [(*prev, DECK_Z - DECK_T), (*q, DECK_Z - DECK_T), (*q, DECK_Z + 0.15),
                                                       (*prev, DECK_Z + 0.15)])
                    m.face("Kladka_Balustrada", M['railing'], [(*prev, DECK_Z + 1.05), (*q, DECK_Z + 1.05),
                                                              (*q, DECK_Z + 1.12), (*prev, DECK_Z + 1.12)])
                    acc += math.dist(prev, q)
                    if acc > 1.2:                               # słupki balustrady
                        _box(m, "Kladka_Balustrada", M['railing'], (*q, DECK_Z + 0.6), (0.05, 0.05, 1.0), 0.0)
                        acc = 0.0
                prev = q
        acc = DECK_PIER_STEP / 2
        for a, b in zip(pts, pts[1:]):
            acc += math.dist(a, b)
            if acc >= DECK_PIER_STEP:
                acc = 0.0
                bm, _ = m.get("Kladka", M['deck'])
                bmesh.ops.create_cone(bm, cap_ends=True, segments=12, radius1=0.45, radius2=0.45,
                                      depth=DECK_Z - DECK_T - bo.BASE_Z,
                                      matrix=mathutils.Matrix.Translation((*b, (DECK_Z - DECK_T + bo.BASE_Z) / 2)))
    near = lambda p: min(math.dist(p, bo._closest(p, d)) for d in decks) if decks else 99.0
    for w in ways:
        if w["tags"].get("highway") != "steps":
            continue
        line = [bo.to_stadium(*g) for g in w["geometry"]]
        if len(line) < 2 or not inside(line):
            continue
        top, bot = (line[0], line[-1]) if near(line[0]) < near(line[-1]) else (line[-1], line[0])
        if near(top) > 3.0 or near(bot) < 3.0:
            continue
        _stairs(m, M, top, bot)
    # wolne końce pomostu (bez kładki ani schodów obok): schody dalej w kierunku pomostu do gruntu
    tops = [p for w in ways if w["tags"].get("highway") == "steps"
            for p in ([bo.to_stadium(*g) for g in w["geometry"]][0], [bo.to_stadium(*g) for g in w["geometry"]][-1])]
    for d in decks:
        for end, prev in ((d[0], d[1]), (d[-1], d[-2])):
            others = [o for o in decks if o is not d]
            if any(math.dist(end, bo._closest(end, o)) < 3.0 for o in others) or \
                    any(math.dist(end, t) < 3.0 for t in tops):
                continue
            L = math.dist(prev, end)
            ax = ((end[0] - prev[0]) / L, (end[1] - prev[1]) / L)
            run = round(DECK_Z / STEP_RISE) * STEP_RUN
            _stairs(m, M, end, (end[0] + ax[0] * run, end[1] + ax[1] * run))


def _stairs(m, M, top, bot):
    """Bieg schodów od pomostu (top, wysokość DECK_Z) do gruntu (bot) z poręczami."""
    L = math.dist(top, bot)
    n = max(1, round(DECK_Z / STEP_RISE))
    ax = ((bot[0] - top[0]) / L, (bot[1] - top[1]) / L)
    yaw = math.atan2(ax[1], ax[0])
    for i in range(n):                                      # stopnie od pomostu w dół
        t = (i + 0.5) / n
        z = DECK_Z - STEP_RISE * (i + 1)
        c = (top[0] + ax[0] * L * t, top[1] + ax[1] * L * t)
        _box(m, "Kladka_Schody", M['deck'], (*c, (z + bo.BASE_Z) / 2), (L / n + 0.02, STAIR_W, z - bo.BASE_Z), yaw)
    for side in (1, -1):                                    # poręcze
        o = (-ax[1] * side * STAIR_W / 2, ax[0] * side * STAIR_W / 2)
        a = (top[0] + o[0], top[1] + o[1], DECK_Z + 1.0)
        b = (bot[0] + o[0], bot[1] + o[1], 1.0)
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
        ln = math.dist(a, b)
        bm, _ = m.get("Kladka_Balustrada", M['railing'])
        rot = (mathutils.Vector(b) - mathutils.Vector(a)).to_track_quat('X', 'Z').to_matrix().to_4x4()
        bmesh.ops.create_cube(bm, size=1.0, matrix=mathutils.Matrix.Translation(mid) @ rot @
                              mathutils.Matrix.Diagonal((ln, 0.05, 0.05, 1)))


def build_kaliska(col):
    M = _mats()
    m = Meshes()
    build_station(m, M)
    build_platforms(m, M)
    build_canopies(m, M)
    build_pavilion(m, M)
    build_nastawnia(m, M)
    build_trains(m, M)
    build_tracks(m, M)
    build_catenary(m, M)
    build_platform_signs(m, M)
    build_footbridge(m, M)
    m.finish(col)
    print("Łódź Kaliska: dworzec, perony, wiaty, pawilon, nastawnia, pociągi, tory, trakcja, tablice, kładka")
