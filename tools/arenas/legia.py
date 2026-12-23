"""
Stadion Wojska Polskiego przy Łazienkowskiej, 1998 (docs/areny/legia.md): owal po bieżni, Kryta (zachód) z niskim dachem na
słupach, Żyleta (wschód) na wale, niskie łuki, cztery kratownicowe maszty. Rzut z ortofotomapy 13.05.2001 (obrót 3,6°);
łuki w stanie sprzed 1999 r. jako ławki, bez krzesełek z 2001 r. Oszacowane: wysokości, maszty zachodnie, mozaika i napis
LEGIA na Żylecie (widoczne w 2001 r., w 1998 r. niepotwierdzone).
"""
import random

import arena_manifest as am
from arena_kit import Profile, flat
from arena_stands import (ad_boards, arc, board, buildings, dugouts, facade_material, fence, ground, lattice_mast, lettering, line,
                          mesh_fence_material, nest, partition, scatter, seat_colors, side_roof, stand, trees)

ZYLETA = Profile(front_walk=1.5, row0_h=1.0, steps=26, depth=20.5, height=10.2, back_run=9.0)
LUK = Profile(front_walk=1.0, row0_h=0.8, steps=12, depth=9.6, height=4.6, back_run=6.0)
KRYTA = Profile(front_walk=2.0, row0_h=1.0, steps=30, depth=28.0, height=8.4, back_run=0.6)
R, Y_N, Y_S = 47.0, 41.0, -45.0
MASTS = [(60.0, 72.0), (57.0, -74.0), (-62.0, -78.0), (-62.0, 72.0)]
NAME_U = 24.0                                # początek napisu LEGIA na prostej Żylety


def build(col, mats):
    colors = seat_colors(zielone=(0.03, 0.26, 0.13), czerwone=(0.48, 0.05, 0.05), czarne=(0.03, 0.03, 0.035), biale=(0.78, 0.78, 0.75))
    zn = arc((0.0, Y_N), R, 25.0, 0.0)
    z = line((R, Y_N), (R, Y_S), aisles=(1.0, 20.5, 34.0, 50.5, 66.5, 84.0))
    zs = arc((0.0, Y_S), R, 0.0, -22.0)
    north = arc((0.0, Y_N), R, 155.0, 28.0, aisles=(133.0, 112.0, 90.0, 68.0, 47.0))
    south = arc((0.0, Y_S), R, -25.0, -155.0, aisles=(-47.0, -68.0, -112.0, -133.0))
    kryta = line((-50.0, -58.0), (-50.0, 49.0), aisles=(15.0, 32.0, 49.0, 60.0, 76.0, 92.0))

    def mosaic(j, i, u):
        if j != 1:
            return 'zielone'
        if lettering("LEGIA", i, int((u - NAME_U) / 0.5) if u >= NAME_U else -1, 6, scale=3):
            return 'biale'
        return ('zielone', 'czerwone', 'czarne', 'zielone', 'czarne', 'czerwone', 'zielone')[sum(u > a for a in z.aisles)]

    stand(col, "Zyleta", [zn, z, zs], ZYLETA, mats['concrete'], mosaic, colors, slope=mats['ground_grass'])
    for name, sec in (("Luk_N", north), ("Luk_S", south)):
        stand(col, name, [sec], LUK, mats['concrete'], lambda j, i, u: 'bench', colors, mats['wood'], slope=mats['ground_grass'])
    stand(col, "Kryta", [kryta], KRYTA, mats['concrete'], lambda j, i, u: 'zielone' if i < 8 or not 44 < u < 64 else 'czerwone', colors)

    steel, sheet = mats['metal'], flat("Mat_Blacha_Dach_Jasna", (0.36, 0.39, 0.39), 0.6)
    side_roof(col, "Kryta", -57.0, -83.0, 13.2, 11.8, -56.0, 48.0, sheet, steel, columns=[(-62.5, 4.0), (-79.5, 8.4)], every=6.5,
              fascia=flat("Mat_Attyka_Zielona", (0.04, 0.24, 0.13), 0.6))
    wall, roof = facade_material(), flat("Mat_Dach_Papa", (0.16, 0.16, 0.17), 0.95)
    buildings(col, "Zaplecze", [(-82.0, -4.0, 3.0, 104.0, 11.2, 0), (0.0, 104.5, 10.0, 5.0, 8.5, 0)], wall, roof)

    mesh = mesh_fence_material()
    for name, secs in (("Zyleta", [zn, z, zs]), ("Luk_N", [north]), ("Luk_S", [south])):
        fence(col, name, secs, 2.4, mesh, steel, -0.4)
    fence(col, "Kryta", [kryta], 1.2, mesh, steel, -0.4)
    masts = [lattice_mast(col, mats, f"Maszt_{k}", x, y, 45.0, base=5.5, top=1.8, panel=(9.0, 5.0), lamps=(10, 5), candela=6000.0)
             for k, (x, y) in enumerate(MASTS)]
    clock = board(col, mats, "legia", "tablica_legia", 2.0, Y_S - R - 12.5, 2.0, 7.0, 13.0, 6.5, 90.0, steel, posts=3)
    dugouts(col, mats, -42.0)
    ad_boards(col, [(0.42, 0.43, 0.44), (0.55, 0.56, 0.57), (0.33, 0.34, 0.36)], x_side=40.0, y_end=59.0)

    asphalt = flat("Mat_Asfalt_Areny", (0.20, 0.20, 0.20), 0.95)
    ground(col, mats, [("Lazienkowska", asphalt, [(-300, 118), (300, 118), (300, 140), (-300, 140)], -0.03),
                       ("Plac_Polnoc", asphalt, [(-60, 108), (90, 108), (90, 118), (-60, 118)], -0.03),
                       ("Plac_Zachod", asphalt, [(-112, -110), (-85, -110), (-85, 108), (-112, 108)], -0.03)])
    buildings(col, "Zabudowa", [(-110, 175, 70, 14, 19, 0), (-10, 178, 80, 14, 19, 0), (100, 175, 70, 14, 19, 0), (190, 60, 14, 80, 16, 0)], wall, roof)
    rng = random.Random(1916)
    trees(col, scatter(rng, (-80, -160, 95, -122), 42, ["lipa", "dab", "brzoza"], (0.95, 1.3), gap=8)
          + scatter(rng, (90, -110, 125, 100), 26, ["lipa", "topola", "dab"], gap=9)
          + scatter(rng, (-145, -110, -116, 105), 24, ["lipa", "brzoza"], gap=9)
          + scatter(rng, (-140, 144, 150, 158), 18, ["lipa"], gap=9))

    terraces = [
        north.strip("home", 0.55, LUK), zn.strip("home", 0.8, ZYLETA), z.strip("home_ultras", 0.95, ZYLETA), zs.strip("home", 0.8, ZYLETA),
        south.strip("home", 0.5, LUK, u0=-68.0, u1=-25.0), south.strip("away", 0.95, LUK, u0=-112.0, u1=-68.0),
        south.strip("home", 0.4, LUK, u0=-155.0, u1=-112.0), kryta.strip("home", 0.7, KRYTA),
    ]
    zones = [
        am.zone("kociol", z.line3(ZYLETA.front_walk, ZYLETA.row0_h)),
        am.zone("klatka_gosci", south.line3(LUK.front_walk, LUK.row0_h, -68.0, -112.0), 2.6),
        am.zone("plot", z.line3(-0.4, 0.0), 2.4),
        am.zone("plot", south.line3(-0.4, 0.0, -68.0, -112.0), 2.4),
        am.zone("korona", z.line3(ZYLETA.front_walk + ZYLETA.depth, ZYLETA.height)),
        am.zone("korona", south.line3(LUK.front_walk + LUK.depth, LUK.height, -68.0, -112.0)),
        nest(col, mats, R - 1.6, -2.0, 0.0, 180.0),
    ]
    for u in (-68.0, -112.0):
        partition(col, "Luk_S", south, u, LUK, 2.6, mesh)
    return am.arena("legia", "Legia, ul. Łazienkowska", 3.6, masts, am.TV_HEIGHTS, terraces, zones, clock)
