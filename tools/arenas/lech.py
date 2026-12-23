"""
Stadion przy Bułgarskiej, 1998 (docs/areny/lech.md): podkowa bez dachu otwarta na północ, cztery „łabędzie” 56 m.
Obrys, sektory i barwy z kafla satelitarnego 2000/01 (obrót 35°, środek boiska +4,5 m w osi), wysokość wałów
oszacowana (LiDAR dopiero z 2012 r., po przebudowie). Niepewne: sektory kibiców i dokładny kształt „koguta”.
"""
import random

import arena_manifest as am
from arena_kit import Profile, flat
from arena_stands import (ad_boards, arc, board, buildings, dugouts, facade_material, fence, ground, line,
                          mesh_fence_material, nest, partition, scatter, seat_colors, stand, swan_mast, trees)

WALL = Profile(front_walk=1.0, row0_h=0.9, steps=30, depth=26.0, height=10.8, back_run=12.0)
R, Y_C = 50.0, -32.0                         # łuk południowy: promień czoła i środek
W_SEATS, W_END, E_END = 82.0, 106.0, 98.0    # długości od łuku: koniec krzesełek W, koniec wału W i E
CAGE_U = 24.0                                # klatka gości: północny koniec trybuny wschodniej


def build(col, mats):
    colors = seat_colors(biale=(0.80, 0.82, 0.82), bezowe=(0.58, 0.50, 0.36), granat=(0.05, 0.08, 0.16), szare=(0.33, 0.34, 0.34))
    e = line((R, Y_C + E_END), (R, Y_C), aisles=(CAGE_U, 47.0, 68.0))
    s = arc((0.0, Y_C), R, 0.0, -180.0, aisles=(-22.0, -45.0, -66.0, -92.0, -114.0, -140.0, -160.0))
    w = line((-R, Y_C), (-R, Y_C + W_END), aisles=(20.0, 28.0, 54.0, W_SEATS))

    def seats(j, i, u):
        if j == 0:
            return 'granat' if u > 6 else None
        if j == 1:
            return 'granat' if u > -66 else 'bezowe' if u > -140 else 'biale'
        if u > W_SEATS:
            return None
        return 'bench' if 28.0 < u < 54.0 and i < 21 else 'biale'

    stand(col, "Podkowa", [e, s, w], WALL, mats['concrete'], seats, colors, mats['wood'], slope=mats['ground_grass'])
    mesh = mesh_fence_material()
    fence(col, "Podkowa", [e, s, w], 2.2, mesh, mats['metal'], -0.4)
    fence(col, "Polnoc", [line((-76.0, 84.0), (76.0, 84.0))], 2.4, mesh, mats['metal'])
    partition(col, "E", e, CAGE_U, WALL, 2.6, mesh)

    white = flat("Mat_Labedz_Bialy", (0.80, 0.81, 0.80), 0.55)
    masts = [swan_mast(col, mats, f"Labedz_{k}", (sx * 78.0, y), [(sx * 101.0, y + a), (sx * 99.0, y + b)], 53.0, white, 9000.0)
             for k, (sx, y, a, b) in enumerate([(1, 63.0, 8.0, -7.0), (1, -39.0, -10.0, -24.0), (-1, -37.0, -10.0, -24.0), (-1, 68.0, 8.0, -7.0)])]
    wall, roof = facade_material(), flat("Mat_Dach_Papa", (0.16, 0.16, 0.17), 0.95)
    # „kogut”: wieża obsługi nad koroną trybuny wschodniej
    buildings(col, "Kogut", [(81.0, 5.0, 8.0, 17.0, 17.5, 0)], wall, roof)
    clock = board(col, mats, "lech", "tablica_lech", -5.0, Y_C - R - 28.5, 8.0, 13.5, 13.0, 6.5, 90.0, mats['metal'], posts=3)
    dugouts(col, mats, -42.0)
    ad_boards(col, [(0.42, 0.43, 0.44), (0.55, 0.56, 0.57), (0.33, 0.34, 0.36)], x_side=41.0, y_end=58.5)

    asphalt = flat("Mat_Asfalt_Areny", (0.20, 0.20, 0.20), 0.95)
    ground(col, mats, [("Plac_Polnoc", asphalt, [(-150, 86), (150, 86), (150, 190), (-150, 190)], -0.03),
                       ("Ulica_Zachod", asphalt, [(-150, -200), (-135, -200), (-135, 86), (-150, 86)], -0.03)])
    buildings(col, "Zabudowa", [(-90, 225, 60, 12, 16, 6), (20, 230, 80, 12, 16, 0), (130, 220, 60, 12, 31, -8), (-215, 40, 14, 80, 16, 0),
                                (-215, -80, 14, 80, 16, 0)], wall, roof)
    rng = random.Random(1922)
    ring = lambda x, y: (x * x + (min(y, 0.0) - Y_C) ** 2) ** 0.5 > 100.0 if y < 0 else abs(x) > 112.0
    trees(col, scatter(rng, (-125, -175, 125, -110), 45, ["lipa", "brzoza", "topola"], gap=8, keep=ring)
          + scatter(rng, (112, -100, 165, 80), 22, ["brzoza", "lipa"], gap=9)
          + scatter(rng, (-132, -100, -112, 80), 14, ["brzoza", "lipa"], gap=9)
          + scatter(rng, (-140, 192, 150, 208), 14, ["topola", "lipa"], gap=9))

    terraces = [
        e.strip("away", 0.9, WALL, u1=CAGE_U - 1.0), e.strip("home", 0.65, WALL, u0=CAGE_U + 1.0),
        s.strip("home", 0.65, WALL, u0=-66.0, u1=0.0), s.strip("home_ultras", 0.95, WALL, u0=-140.0, u1=-66.0),
        s.strip("home", 0.6, WALL, u0=-180.0, u1=-140.0), w.strip("home", 0.6, WALL, u1=W_SEATS),
    ]
    front, crown = WALL.front_walk, WALL.front_walk + WALL.depth
    zones = [
        am.zone("kociol", s.line3(front, WALL.row0_h, -66.0, -140.0)),
        am.zone("klatka_gosci", e.line3(front, WALL.row0_h, 0.0, CAGE_U), 2.6),
        am.zone("plot", s.line3(-0.4, 0.0, -66.0, -140.0), 2.2),
        am.zone("plot", e.line3(-0.4, 0.0, 0.0, CAGE_U), 2.2),
        am.zone("korona", s.line3(crown, WALL.height, -66.0, -140.0)),
        am.zone("korona", e.line3(crown, WALL.height, 0.0, CAGE_U)),
        nest(col, mats, -4.0, Y_C - R + 1.6, 0.0, 90.0),
    ]
    return am.arena("lech", "Lech, ul. Bułgarska", 35.0, masts, am.TV_HEIGHTS, terraces, zones, clock)
