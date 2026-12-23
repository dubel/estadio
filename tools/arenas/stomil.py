"""
Stadion OSiR w Olsztynie (Stomil), 1998 (docs/areny/stomil.md): ziemny owal z ławkami wokół ośmiotorowej bieżni i długa stalowa
kryta trybuna. Bez jupiterów (dopiero 2015 r.): arena dzienna. Rzut z ortofotomapy 2010 (obrót 21°), LiDAR 2011: wał 6,3 m,
łuk północny 5,2 m, dach 12,6 m z tyłu i 14,5 m z przodu, biurowiec 14,9 m. Oszacowane: ławki na wale, przekrój pod dachem,
tablica, doping (wał naprzeciw krytej był w ekstraklasie w dużej części zamknięty: tu pustawy poza środkiem).
"""
import random

import arena_manifest as am
from arena_kit import Profile, flat
from arena_stands import (ad_boards, arc, board, buildings, dugouts, facade_material, fence, ground, line, mesh_fence_material, nest,
                          partition, scatter, seat_colors, side_roof, stand, track, trees)

BANK = Profile(front_walk=1.5, row0_h=0.6, steps=20, depth=17.0, height=6.3, back_run=9.0)
MAIN = Profile(front_walk=1.0, row0_h=1.6, steps=29, depth=24.0, height=10.2, back_run=0.6)
R, HALF = 48.5, 43.0
CAGE = (40.0, 66.0)                            # sektor gości w łuku NE


def build(col, mats):
    colors = seat_colors(niebieskie=(0.05, 0.16, 0.42), biale=(0.76, 0.77, 0.76), czerwone=(0.50, 0.08, 0.06))
    concrete, steel, wood, slope = mats['concrete'], mats['metal'], mats['wood'], mats['ground_grass']
    main = line((-58.0, -56.0), (-58.0, 70.0), aisles=(14.0, 32.0, 50.0, 76.0, 94.0, 112.0))
    north = arc((0.0, HALF), R, 118.0, 0.0, aisles=(92.0, CAGE[1], CAGE[0], 20.0))
    east = line((R, HALF), (R, -HALF), aisles=(15.0, 29.0, 57.0, 71.0))
    south = arc((0.0, -HALF), R, 0.0, -142.0, aisles=(-24.0, -48.0, -72.0, -96.0, -120.0))
    stand(col, "Owal", [north, east, south], BANK, concrete, lambda j, i, u: 'bench' if i % 2 == 0 else None, bench=wood, slope=slope)

    def seats(j, i, u):
        k = sum(u > a for a in main.aisles)
        return 'czerwone' if k == 3 and i < 14 else ('niebieskie', 'biale')[k % 2]
    stand(col, "Glowna", [main], MAIN, concrete, seats, colors)
    sheet = flat("Mat_Blacha_Szara", (0.30, 0.31, 0.32), 0.65)
    side_roof(col, "Glowna", -66.0, -84.0, 14.5, 12.7, -57.0, 71.0, sheet, steel, columns=[(-82.8, 0.0), (-75.0, 7.2)], every=7.0,
              fascia=flat("Mat_Attyka_Niebieska", (0.06, 0.16, 0.36), 0.6))
    wall, roof = facade_material(), flat("Mat_Dach_Papa", (0.16, 0.16, 0.17), 0.95)
    buildings(col, "Zaplecze", [(-76.0, -67.0, 20.0, 18.0, 14.9, 0), (-84.5, 7.0, 2.0, 124.0, 9.0, 0)], wall, roof)

    mesh = mesh_fence_material()
    fence(col, "Owal", [north, east, south], 2.0, mesh, steel, -0.4)
    fence(col, "Glowna", [main], 1.1, mesh, steel, -0.4)
    for u in CAGE:
        partition(col, "Goscie", north, u, BANK, 2.6, mesh)
    track(col, flat("Mat_Bieznia_Szara", (0.13, 0.115, 0.11), 0.95), 38.0, 47.6, HALF)
    clock = board(col, mats, "stomil", "tablica_stomil", 0.0, HALF + R + 20.0, 5.0, 8.5, 12.0, 6.0, -90.0, steel, posts=3)
    dugouts(col, mats, -37.2)
    ad_boards(col, [(0.42, 0.43, 0.44), (0.55, 0.56, 0.57), (0.33, 0.34, 0.36)], x_side=37.6, y_end=57.0, half_w=28.0)

    asphalt = flat("Mat_Asfalt_Areny", (0.20, 0.20, 0.20), 0.95)
    ground(col, mats, [("Aleja", asphalt, [(100, -300), (122, -300), (122, 300), (100, 300)], -0.03),
                       ("Plac", asphalt, [(-120, -100), (-90, -100), (-90, 80), (-120, 80)], -0.03)])
    buildings(col, "Bloki", [(-190, 100, 70, 12, 16, 20), (-190, 60, 70, 12, 16, 20), (-190, 20, 70, 12, 16, 20), (-190, -20, 70, 12, 16, 20),
                             (175, 70, 14, 60, 16, 0), (175, -20, 14, 60, 16, 0), (170, -120, 14, 60, 31, 0), (20, 200, 80, 12, 16, 0)], wall, roof)
    rng = random.Random(1945)
    trees(col, scatter(rng, (84, -95, 97, 100), 26, ["lipa", "brzoza"], gap=6) + scatter(rng, (-60, -150, 85, -125), 26, ["lipa", "brzoza", "dab"], gap=8)
          + scatter(rng, (-60, 126, 85, 150), 24, ["brzoza", "lipa", "topola"], gap=8) + scatter(rng, (-140, -80, -124, 110), 14, ["lipa"], gap=9))
    terraces = [
        main.strip("home", 0.9, MAIN), north.strip("home", 0.35, BANK, u0=CAGE[1], u1=118.0), north.strip("away", 0.95, BANK, u0=CAGE[0], u1=CAGE[1]),
        north.strip("neutral", 0.2, BANK, u0=0.0, u1=CAGE[0]), east.strip("neutral", 0.2, BANK, u1=28.0), east.strip("home_ultras", 0.95, BANK, u0=30.0, u1=56.0),
        east.strip("neutral", 0.2, BANK, u0=58.0), south.strip("neutral", 0.3, BANK),
    ]
    front, crown = BANK.front_walk, BANK.front_walk + BANK.depth
    zones = [
        am.zone("kociol", east.line3(front, BANK.row0_h, 30.0, 56.0)), am.zone("klatka_gosci", north.line3(front, BANK.row0_h, *CAGE[::-1]), 2.6),
        am.zone("plot", east.line3(-0.4, 0.0, 30.0, 56.0), 2.0), am.zone("plot", north.line3(-0.4, 0.0, *CAGE[::-1]), 2.0),
        am.zone("korona", east.line3(crown, BANK.height, 30.0, 56.0)), am.zone("korona", north.line3(crown, BANK.height, *CAGE[::-1])),
        nest(col, mats, R - 0.2, 0.0, 0.0, 180.0),
    ]
    return am.arena("stomil", "Stomil Olsztyn, al. Piłsudskiego", 21.0, [], am.TV_HEIGHTS, terraces, zones, clock)
