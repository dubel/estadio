"""
Stadion Pogoni przy Twardowskiego, 1998 (docs/areny/pogon.md): niecka w wyrobisku, podkowa otwarta na wschód (południe gry),
całość w krzesełkach od 1995 r. z napisem POGOŃ, dwa daszki na pylonach, maszty 51 m. Rzut z ortofotomap 2003 i 2009
(obrót 268°: góra gry to zachód), LiDAR 2012: trybuna kryta i łuk 12,8 m, prosta naprzeciw 6 m, daszki 18,7 do 20,4 m.
Mozaika z 2003 r., w 1998 r. niepotwierdzona. Oszacowane: sektory kibiców. Teren za koroną w grze jest płaski,
w rzeczywistości leży na jej wysokości (z boiska niewidoczne).
"""
import math
import random

import arena_manifest as am
from arena_kit import Profile, flat
from arena_stands import (_beam, ad_boards, arc, board, buildings, dugouts, facade_material, fence, finish_mesh, ground, lattice_mast,
                          lettering, line, mesh_fence_material, nest, partition, scatter, seat_colors, side_roof, stand, trees)
import bmesh

HIGH = Profile(front_walk=1.0, row0_h=0.7, steps=30, depth=24.0, height=12.7, back_run=14.0)
EAST = Profile(front_walk=1.0, row0_h=0.6, steps=18, depth=14.5, height=6.4, back_run=8.0)
C, R = (-4.0, 50.0), 43.0
A_E = 8.6                                      # koniec łuku: prosta wschodnia odchylona od osi boiska
MASTS = [(79.5, 74.0), (91.0, -51.0), (-75.5, -65.0), (-78.5, 58.0)]
BLOCK = 9.4


def build(col, mats):
    colors = seat_colors(granat=(0.04, 0.09, 0.27), czerwone=(0.55, 0.12, 0.07), kremowe=(0.72, 0.68, 0.55), bordowe=(0.30, 0.05, 0.08))
    p0 = (C[0] + R * math.cos(math.radians(A_E)), C[1] + R * math.sin(math.radians(A_E)))
    west = line((-47.0, -62.0), (-47.0, C[1]), aisles=(10.0, 21.5, 33.0, 44.5, 56.0, 67.5, 79.0, 90.5, 102.0))
    bowl = arc(C, R, 180.0, 52.0, aisles=(164.0, 148.0, 132.0, 116.0, 100.0, 84.0, 68.0))
    ne = arc(C, R, 51.0, A_E, aisles=(30.0,))
    east = line(p0, (55.6, -57.0), aisles=tuple(BLOCK * k for k in range(1, 12)))
    name = {1: "P", 2: "O", 3: "G", 4: "O", 5: "N"}

    def checker(pal):
        def pick(j, i, u):
            sec = (west, bowl)[j]
            return pal[(sum(u > a for a in sec.aisles) + (i >= HIGH.steps // 2) + j) % len(pal)]
        return pick

    def east_seats(j, i, u):
        if j == 0:
            return ('kremowe', 'granat')[(u > 30.0) ^ (i >= 9)]
        k = int(u / BLOCK)
        if k in name:
            on = lettering(name[k], i, int((u - k * BLOCK - 0.95) / 0.5) if u - k * BLOCK > 0.95 else -1, 2, scale=3)
            return 'granat' if on else 'czerwone' if k == 3 else 'kremowe'
        return ('granat', 'kremowe', 'czerwone')[k % 3]

    concrete, steel, slope = mats['concrete'], mats['metal'], mats['ground_grass']
    stand(col, "Niecka", [west, bowl], HIGH, concrete, checker(('granat', 'czerwone', 'kremowe')), colors, slope=slope)
    stand(col, "Prosta", [ne, east], EAST, concrete, east_seats, colors, slope=slope)
    # dwa daszki na pylonach z odciągami
    sheet = flat("Mat_Blacha_Dach_Jasna", (0.36, 0.39, 0.39), 0.6)
    bm = bmesh.new()
    for k, y in enumerate((-12.5, 2.5)):
        side_roof(col, f"Daszek_{k}", -52.0, -70.5, 20.4, 18.8, y - 6.8, y + 6.8, sheet, steel, every=6.8)
        for s in (-6.0, 6.0):
            _beam(bm, (-73.0, y + s, 0.0), (-73.0, y + s, 26.0), 0.5, 0.5)
            for x, z in ((-53.0, 20.4), (-62.0, 19.6)):
                _beam(bm, (-73.0, y + s, 25.6), (x, y + s, z), 0.12, 0.12)
    finish_mesh(col, bm, "Daszki_Pylony", [steel])

    mesh = mesh_fence_material()
    fence(col, "Niecka", [west, bowl], 2.2, mesh, steel, -0.4)
    fence(col, "Prosta", [ne, east], 2.2, mesh, steel, -0.4)
    fence(col, "Otwarta", [line((60.0, -84.0), (-60.0, -84.0))], 2.4, mesh, steel)
    partition(col, "Goscie", bowl, 84.0, HIGH, 2.6, mesh)
    masts = [lattice_mast(col, mats, f"Maszt_{k}", x, y, 45.0, base=4.0, top=1.6, panel=(5.5, 7.0), lamps=(6, 7), candela=10000.0)
             for k, (x, y) in enumerate(MASTS)]
    # tablica przy końcu trybuny krytej (ortofotomapa 2009), licem do boiska
    clock = board(col, mats, "pogon", "tablica_pogon", -38.0, -71.0, 0.0, 4.0, 12.0, 6.0, 65.0, steel)
    dugouts(col, mats, -40.5)
    ad_boards(col, [(0.42, 0.43, 0.44), (0.55, 0.56, 0.57), (0.33, 0.34, 0.36)], x_side=37.6, y_end=58.0, half_w=28.0)

    wall, roof = facade_material(), flat("Mat_Dach_Papa", (0.16, 0.16, 0.17), 0.95)
    asphalt = flat("Mat_Asfalt_Areny", (0.20, 0.20, 0.20), 0.95)
    ground(col, mats, [("Plac", asphalt, [(-120, -100), (-90, -100), (-90, 60), (-120, 60)], -0.03),
                       ("Ulica", asphalt, [(118, -200), (132, -200), (132, 200), (118, 200)], -0.03)])
    buildings(col, "Budynek_Klubowy", [(-26.0, -90.0, 26.0, 9.0, 6.0, 0)], wall, roof)
    buildings(col, "Domy", [(150, 60, 12, 40, 11, 0), (150, 0, 12, 40, 11, 0), (150, -70, 12, 50, 11, 0)], wall, roof)
    rng = random.Random(1948)
    trees(col, scatter(rng, (-70, -112, 100, -97), 30, ["lipa", "topola", "dab"], (1.0, 1.4), gap=5.5)
          + scatter(rng, (92, -40, 114, 110), 24, ["lipa", "dab", "brzoza"], (1.0, 1.4), gap=7)
          # za koroną niecki drzewa stoją w rzeczywistości ok. 12 m wyżej: tu za to większe topole
          + scatter(rng, (-108, 70, -76, 130), 12, ["topola"], (1.5, 1.9), gap=8) + scatter(rng, (-60, 136, 80, 150), 20, ["topola"], (1.4, 1.8), gap=6))
    terraces = [
        west.strip("home", 0.7, HIGH), bowl.strip("home", 0.6, HIGH, u0=85.0, u1=116.0), bowl.strip("home_ultras", 0.95, HIGH, u0=116.0, u1=180.0), bowl.strip("away", 0.9, HIGH, u0=52.0, u1=83.0),
        ne.strip("home", 0.6, EAST), east.strip("home", 0.3, EAST),
    ]
    hf, hc = HIGH.front_walk, HIGH.front_walk + HIGH.depth
    zones = [
        am.zone("kociol", bowl.line3(hf, HIGH.row0_h, 180.0, 116.0)), am.zone("klatka_gosci", bowl.line3(hf, HIGH.row0_h, 84.0, 52.0), 2.6),
        am.zone("plot", bowl.line3(-0.4, 0.0, 180.0, 116.0), 2.2), am.zone("plot", bowl.line3(-0.4, 0.0, 84.0, 52.0), 2.2),
        am.zone("korona", bowl.line3(hc, HIGH.height, 180.0, 116.0)), am.zone("korona", bowl.line3(hc, HIGH.height, 84.0, 52.0)),
        nest(col, mats, C[0] - 26.0, C[1] + 30.0, 0.0, -50.0),
    ]
    return am.arena("pogon", "Pogoń Szczecin, ul. Twardowskiego", 268.0, masts, am.TV_HEIGHTS, terraces, zones, clock)
