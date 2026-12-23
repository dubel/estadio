"""
Stadion Polonii przy Konwiktorskiej, 1998 (docs/areny/polonia.md): trybuna główna z 1954 r. z gmachem i kolumnadą, bez dachu
(ten z 2007 r.), stojąca „Kamienna” na wale, bieżnia, park za trybunami. Bez jupiterów (dopiero 2003 r.): arena dzienna.
Rzut z ortofotomapy 13.05.2001 (obrót −34°), LiDAR 2012 z pominięciem dachów: korona trybuny głównej ok. 9,1 m, gmach 10 m,
Kamienna ok. 5,5 m. Oszacowane: liczba rzędów, tablica, kształt sektora gości (od Międzyparkowej, ok. 500 miejsc).
"""
import random

import arena_manifest as am
from arena_kit import Profile, add_cylinder, finish_mesh, flat
from arena_stands import (ad_boards, arc, board, buildings, dugouts, facade_material, fence, ground, line, mesh_fence_material, nest,
                          partition, scatter, seat_colors, stand, track, trees)
import bmesh

MAIN = Profile(front_walk=1.5, row0_h=0.9, steps=26, depth=21.0, height=9.2, back_run=0.6)
KAMIENNA = Profile(front_walk=0.8, row0_h=0.5, steps=16, depth=12.0, height=5.6, back_run=9.0)
AWAY = Profile(front_walk=0.8, row0_h=0.5, steps=8, depth=6.4, height=2.6, back_run=3.0)
HALF, R = 42.0, 46.5


def build(col, mats):
    colors = seat_colors(biale=(0.78, 0.78, 0.76), czarne=(0.03, 0.03, 0.035), czerwone=(0.50, 0.04, 0.05))
    concrete, steel, slope = mats['concrete'], mats['metal'], mats['ground_grass']
    main = line((-R, -58.0), (-R, 52.0), aisles=(14.0, 30.0, 46.0, 64.0, 80.0, 96.0))
    kam = line((R, HALF), (R, -HALF - 6.0), aisles=(16.0, 32.0, 48.0, 64.0, 78.0))
    away = arc((0.0, HALF), R, 88.0, 48.0)

    def seats(j, i, u):
        if 46.0 < u < 64.0:
            return 'czerwone'
        return ('czarne', 'biale')[(i // 9 + sum(u > a for a in main.aisles)) % 2]

    stand(col, "Glowna", [main], MAIN, concrete, seats, colors)
    stand(col, "Kamienna", [kam], KAMIENNA, concrete, slope=slope)
    stand(col, "Goscie", [away], AWAY, concrete, lambda j, i, u: 'bench', bench=mats['wood'], slope=slope)

    # gmach od Bonifraterskiej z kolumnadą na zachodniej elewacji
    wall, roof = flat("Mat_Tynk_Piaskowy", (0.62, 0.56, 0.45), 0.9), flat("Mat_Dach_Papa", (0.16, 0.16, 0.17), 0.95)
    block = facade_material()
    buildings(col, "Gmach", [(-79.5, -3.0, 21.0, 108.0, 9.8, 0), (-82.0, 28.0, 14.0, 34.0, 13.0, 0), (-82.0, -34.0, 14.0, 34.0, 13.0, 0)], wall, roof)
    bm = bmesh.new()
    for k in range(12):
        add_cylinder(bm, (-92.5, -19.0 + 3.0 * k, 0.0), (-92.5, -19.0 + 3.0 * k, 9.0), 0.55, 12)
    finish_mesh(col, bm, "Kolumnada", [wall])
    buildings(col, "Portyk", [(-92.0, -2.5, 3.0, 38.0, 0.6, 0)], wall, roof)

    mesh = mesh_fence_material()
    fence(col, "Glowna", [main], 1.1, mesh, steel, -0.4)
    fence(col, "Kamienna", [kam], 2.2, mesh, steel, -0.4)
    fence(col, "Goscie", [away], 2.6, mesh, steel, -0.4)
    for u in (88.0, 48.0):
        partition(col, "Goscie", away, u, AWAY, 2.6, mesh)
    track(col, flat("Mat_Bieznia_Tartan", (0.22, 0.07, 0.045), 0.9), 37.5, 45.0, HALF)
    clock = board(col, mats, "polonia", "tablica_polonia", 0.0, -HALF - R - 6.0, 0.0, 4.0, 10.0, 5.0, 90.0, steel)
    dugouts(col, mats, -37.0)
    ad_boards(col, [(0.42, 0.43, 0.44), (0.55, 0.56, 0.57), (0.33, 0.34, 0.36)], x_side=37.4, y_end=57.0, half_w=28.0)

    asphalt = flat("Mat_Asfalt_Areny", (0.20, 0.20, 0.20), 0.95)
    ground(col, mats, [("Plac_Polnoc", flat("Mat_Plac_Jasny", (0.55, 0.52, 0.45), 0.95), [(-46, 92), (4, 98), (4, 116), (-60, 96)], -0.03),
                       ("Konwiktorska", asphalt, [(-300, -128), (300, -128), (300, -116), (-300, -116)], -0.03),
                       ("Plac_Zachod", asphalt, [(-125, -80), (-96, -80), (-96, 70), (-125, 70)], -0.03)])
    buildings(col, "Zabudowa", [(-120, -160, 70, 14, 16, 0), (-30, -162, 80, 14, 16, 0), (65, -160, 70, 14, 16, 0), (150, -165, 60, 14, 19, 0),
                                (85, -84, 26, 16, 6, 0), (-170, 10, 14, 90, 16, 0)], block, roof)
    # Park Traugutta tuż za Kamienną i od północy
    rng = random.Random(1911)
    trees(col, scatter(rng, (70, -70, 100, 95), 44, ["lipa", "dab", "brzoza"], (1.0, 1.4), gap=6)
          + scatter(rng, (-70, 118, 90, 145), 34, ["lipa", "dab", "topola"], (1.0, 1.4), gap=7.5)
          + scatter(rng, (-70, -112, 70, -102), 14, ["lipa"], gap=7) + scatter(rng, (-140, -110, -128, 100), 10, ["lipa"], gap=9))
    terraces = [main.strip("home", 0.7, MAIN), kam.strip("home_ultras", 0.95, KAMIENNA), away.strip("away", 0.95, AWAY)]
    zones = [
        am.zone("kociol", kam.line3(KAMIENNA.front_walk, KAMIENNA.row0_h)), am.zone("klatka_gosci", away.line3(AWAY.front_walk, AWAY.row0_h), 2.6),
        am.zone("plot", kam.line3(-0.4, 0.0), 2.2), am.zone("plot", away.line3(-0.4, 0.0), 2.6),
        am.zone("korona", kam.line3(KAMIENNA.front_walk + KAMIENNA.depth, KAMIENNA.height)),
        am.zone("korona", away.line3(AWAY.front_walk + AWAY.depth, AWAY.height)),
        nest(col, mats, R - 1.2, 0.0, 0.0, 180.0),
    ]
    return am.arena("polonia", "Polonia Warszawa, ul. Konwiktorska", 326.0, [], am.TV_HEIGHTS, terraces, zones, clock)
