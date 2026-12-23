"""
Stadion Ruchu przy Cichej, 1998 (docs/areny/ruch.md): niski owal z ławkami, stalowa kryta trybuna z 1936 r. bez słupów
w widoku, zegar, cztery niebieskie maszty rurowe 52,5 m, tunel w środku prostej naprzeciw krytej (nagrania z 9 i 30.05.1998). Rzut z ortofotomap 1996 i 2008 (obrót 44,5°), wysokości z LiDAR-u 2011: wał
wschodni 3,7 m, południowy 4 do 5 m, dach 13,8 m z tyłu, kalenica 14,6 m, okap 12 m. Nieustalone: miejsce i kształt zegara,
sektor gości.
"""
import random

import bmesh

import arena_manifest as am
from arena_kit import Profile, finish_mesh, flat, obox
from arena_stands import (ad_boards, arc, board, buildings, dugouts, facade_material, fence, ground, line, mesh_fence_material,
                          nest, partition, scatter, seat_colors, side_roof, stand, trees, tube_mast)

BANK = Profile(front_walk=1.0, row0_h=0.5, steps=15, depth=15.5, height=4.2, back_run=6.0)
MAIN = Profile(front_walk=1.0, row0_h=0.8, steps=26, depth=22.0, height=8.6, back_run=0.6)
R, H = 53.0, 46.0
MASTS = [(69.0, 71.0), (69.0, -71.0), (-70.5, -70.5), (-69.5, 71.5)]
CAGE = (64.0, 100.0)                           # goście: łuk północny


def build(col, mats):
    colors = seat_colors(niebieskie=(0.04, 0.17, 0.42), biale=(0.78, 0.79, 0.78), blekitne=(0.12, 0.38, 0.62))
    concrete, steel, wood, slope = mats['concrete'], mats['metal'], mats['wood'], mats['ground_grass']
    main = line((-R, -25.0), (-R, 25.0), aisles=(12.0, 25.0, 38.0))
    nw_low = line((-R, 26.5), (-R, H), aisles=(10.0,))
    nw = arc((0.0, H), R, 180.0, 136.0, aisles=(158.0,))
    north = arc((0.0, H), R, 128.0, 0.0, aisles=(CAGE[1], CAGE[0], 40.0, 20.0))
    east_n = line((R, H), (R, 2.5), aisles=(14.0, 29.0))
    east_s = line((R, -2.5), (R, -H), aisles=(14.0, 29.0))
    south = arc((0.0, -H), R, 0.0, -180.0, aisles=(-22.0, -45.0, -68.0, -90.0, -112.0, -135.0, -158.0))
    sw = line((-R, -H), (-R, -26.5), aisles=(10.0,))
    bench = lambda j, i, u: 'bench'
    stand(col, "Luk_NW", [nw_low, nw], BANK, concrete, bench, bench=wood, slope=slope)
    stand(col, "Owal_N", [north, east_n], BANK, concrete, bench, bench=wood, slope=slope)
    stand(col, "Owal_S", [east_s, south, sw], BANK, concrete, bench, bench=wood, slope=slope)
    stand(col, "Glowna", [main], MAIN, concrete,
          lambda j, i, u: 'biale' if i in (8, 9, 17, 18) else 'blekitne' if i < 8 else 'niebieskie', colors)
    # dach: połać na tylnych słupach i opuszczony błękitny okap; w widoku żadnego słupa
    sheet, blue = flat("Mat_Blacha_Szara", (0.22, 0.23, 0.24), 0.6), flat("Mat_Blacha_Blekitna", (0.10, 0.36, 0.58), 0.5)
    side_roof(col, "Glowna", -66.0, -81.0, 14.6, 13.8, -25.5, 25.5, sheet, steel, columns=[(-80.0, 0.0), (-76.2, 8.4)], every=5.0)
    side_roof(col, "Okap", -60.0, -66.0, 12.0, 14.6, -25.5, 25.5, blue, steel, every=5.0, fascia=blue)
    wall, roof = facade_material(), flat("Mat_Dach_Papa", (0.16, 0.16, 0.17), 0.95)
    buildings(col, "Zaplecze", [(-80.0, 0.0, 6.0, 49.0, 8.2, 0), (-98.0, -4.0, 12.0, 40.0, 5.0, 0)], wall, roof)

    mesh = mesh_fence_material()
    for name, secs in (("NW", [nw_low, nw]), ("Owal_N", [north, east_n]), ("Owal_S", [east_s, south, sw])):
        fence(col, name, secs, 2.4, mesh, steel, -0.4)
    fence(col, "Glowna", [main], 1.1, mesh, steel, -0.4)
    for u in CAGE:
        partition(col, "Goscie", north, u, BANK, 2.6, mesh)
    bm = bmesh.new()                           # brama tunelu
    for y in (-2.4, 2.4):
        obox(bm, (R + 8.0, y, 2.6), (0.3, 0.3, 5.2))
    obox(bm, (R + 8.0, 0.0, 5.6), (0.4, 5.2, 1.4))
    finish_mesh(col, bm, "Brama_Tunelu", [blue])
    masts = [tube_mast(col, mats, f"Maszt_{k}", x, y, 52.4, blue, candela=8500.0)
             for k, (x, y) in enumerate(MASTS)]
    clock = board(col, mats, "ruch", "tablica_ruch", 0.0, -(H + R + 18.0), 3.0, 6.0, 5.0, 5.0, 90.0, blue)
    dugouts(col, mats, -42.0)
    ad_boards(col, [(0.42, 0.43, 0.44), (0.55, 0.56, 0.57), (0.33, 0.34, 0.36)], x_side=41.0, y_end=60.0)

    asphalt = flat("Mat_Asfalt_Areny", (0.20, 0.20, 0.20), 0.95)
    ground(col, mats, [("Parking", asphalt, [(-130, 26), (-76, 26), (-76, 110), (-130, 110)], -0.03),
                       ("Droga", asphalt, [(-300, 132), (300, 160), (300, 190), (-300, 162)], -0.03)])
    # kamienice Wielkich Hajduk za zachodem i południem
    buildings(col, "Kamienice", [(-150, -90, 14, 60, 13, 12), (-150, -10, 14, 60, 13, 0), (20, -185, 70, 14, 13, 0), (110, -180, 60, 14, 13, 8),
                                 (165, -60, 14, 60, 13, 0), (165, 40, 14, 60, 13, 0)], wall, roof)
    rng = random.Random(1920)
    trees(col, scatter(rng, (-70, -160, 90, -128), 34, ["topola", "lipa", "brzoza"], gap=7)
          + scatter(rng, (90, -110, 130, 100), 24, ["lipa", "dab"], gap=9) + scatter(rng, (-60, 122, 100, 134), 16, ["topola", "brzoza"], gap=8)
          + scatter(rng, (-110, -120, -88, -40), 12, ["topola"], gap=6))
    terraces = [
        main.strip("home", 0.75, MAIN), nw_low.strip("home", 0.5, BANK), nw.strip("home", 0.5, BANK),
        north.strip("home", 0.5, BANK, u0=0.0, u1=CAGE[0]), north.strip("away", 0.95, BANK, u0=CAGE[0], u1=CAGE[1]),
        north.strip("home", 0.4, BANK, u0=CAGE[1], u1=128.0), east_n.strip("home", 0.9, BANK), east_s.strip("home_ultras", 0.95, BANK), south.strip("home", 0.55, BANK),
        sw.strip("home", 0.5, BANK),
    ]
    front, crown = BANK.front_walk, BANK.front_walk + BANK.depth
    zones = [
        am.zone("kociol", east_s.line3(front, BANK.row0_h)), am.zone("klatka_gosci", north.line3(front, BANK.row0_h, *CAGE[::-1]), 2.6),
        am.zone("plot", east_s.line3(-0.4, 0.0), 2.4), am.zone("plot", north.line3(-0.4, 0.0, *CAGE[::-1]), 2.4),
        am.zone("korona", east_s.line3(crown, BANK.height)), am.zone("korona", north.line3(crown, BANK.height, *CAGE[::-1])),
        nest(col, mats, R - 1.6, -24.0, 0.0, 180.0),
    ]
    return am.arena("ruch", "Ruch Chorzów, ul. Cicha", 44.5, masts, am.TV_HEIGHTS, terraces, zones, clock)
