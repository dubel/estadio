"""
Stadion przy Bukowej, 1998 (docs/areny/gks.md). Zwiad: ortofotomapa 1996 pokazuje oba dachy, trybunę na konstrukcji za
bramką południową i cienie czterech masztów, więc arena ma też noc. Rzuty: ortofotomapy 1996 i 2009 (obrót 156,5°: góra
gry to SSE), dachy z LiDAR-u 2011: trybuna główna 19,9 do 22,5 m, Blaszok 9,7 do 8,4 m, łuk północny 2,5 m. Barwy z planszy
Canal+ z 1998 r. (GKS–Lech). Oszacowane: wysokość trybuny południowej i masztów (40 m), widownia pod dachem głównym.
"""
import random

import arena_manifest as am
from arena_kit import Profile, flat
from arena_stands import (ad_boards, arc, board, buildings, dugouts, facade_material, fence, ground, lattice_mast, line,
                          mesh_fence_material, nest, scatter, seat_colors, side_roof, stand, trees)

MAIN = Profile(front_walk=1.0, row0_h=1.2, steps=30, depth=25.5, height=12.5, back_run=0.6)
BLASZOK = Profile(front_walk=1.5, row0_h=0.6, steps=20, depth=17.0, height=5.4, back_run=6.0)
SOUTH = Profile(front_walk=2.0, row0_h=1.2, steps=30, depth=27.0, height=11.0, back_run=0.8)
NORTH = Profile(front_walk=0.5, row0_h=0.4, steps=9, depth=7.8, height=2.6, back_run=5.0)
MASTS = [(47.0, 67.0), (52.0, -66.0), (-41.0, -70.0), (-43.0, 64.0)]
TV = (("niska", -46.0, 9.0, 38.0), ("średnia", -54.0, 14.0, 34.0), ("wysoka", -61.0, 17.5, 36.0))   # pod dachem głównym


def build(col, mats):
    colors = seat_colors(zolte=(0.70, 0.52, 0.05), zielone=(0.03, 0.24, 0.10), szare=(0.40, 0.41, 0.41))
    main = line((-39.5, -60.0), (-39.5, 50.0), aisles=(12.0, 30.0, 48.0, 62.0, 80.0, 98.0))
    blaszok = line((43.0, 47.0), (43.0, -49.0), aisles=(16.0, 32.0, 48.0, 64.0, 80.0))
    south = line((42.0, -66.0), (-33.0, -66.0), aisles=(18.0, 32.0, 43.0, 57.0))
    north = arc((3.0, 42.0), 42.0, 118.0, 36.0, aisles=(77.0,))

    stand(col, "Glowna", [main], MAIN, mats['concrete'], lambda j, i, u: 'zolte' if i >= 12 else 'zielone', colors)
    stand(col, "Blaszok", [blaszok], BLASZOK, mats['concrete'], lambda j, i, u: 'bench', colors, mats['wood'], slope=mats['ground_grass'])
    stand(col, "Poludnie", [south], SOUTH, mats['concrete'], lambda j, i, u: 'zolte' if 18.0 < u < 57.0 else 'zielone', colors)
    stand(col, "Luk", [north], NORTH, mats['concrete'], slope=mats['ground_grass'])

    steel, sheet = mats['metal'], flat("Mat_Blacha_Dach_Jasna", (0.36, 0.39, 0.39), 0.6)
    green = flat("Mat_Blacha_Zielona", (0.05, 0.25, 0.13), 0.5)
    side_roof(col, "Glowna", -39.5, -67.0, 22.5, 19.9, -61.0, 51.0, sheet, steel, columns=[(-66.4, 0.0), (-62.0, 11.0)], fascia=green)
    side_roof(col, "Blaszok", 45.0, 62.2, 9.8, 8.4, -49.5, 47.5, green, steel, columns=[(48.0, 1.5), (61.4, 5.0)], every=8.0)
    wall, roof = facade_material(), flat("Mat_Dach_Papa", (0.16, 0.16, 0.17), 0.95)
    # zaplecze pod trybuną główną i loża na trybunie południowej
    buildings(col, "Zaplecze", [(-69.0, -5.0, 4.0, 110.0, 9.0, 0), (2.0, -90.0, 24.0, 4.0, 13.5, 0)], wall, roof)

    mesh = mesh_fence_material()
    for name, sec in (("Glowna", main), ("Blaszok", blaszok), ("Poludnie", south), ("Luk", north)):
        fence(col, name, [sec], 1.2 if sec is main else 2.4, mesh, steel, -0.4)
    masts = [lattice_mast(col, mats, f"Maszt_{k}", x, y, 36.0, base=3.2, top=1.4, panel=(7.5, 4.4), lamps=(8, 4), candela=5500.0) for k, (x, y) in enumerate(MASTS)]
    clock = board(col, mats, "gks", "tablica_gks", 3.0, 99.5, 0.0, 5.0, 10.0, 5.0, -90.0, steel)
    dugouts(col, mats, -37.6)
    ad_boards(col, [(0.42, 0.43, 0.44), (0.55, 0.56, 0.57), (0.33, 0.34, 0.36)], x_side=38.5)

    asphalt = flat("Mat_Asfalt_Areny", (0.20, 0.20, 0.20), 0.95)
    ground(col, mats, [("Parking_Zachod", asphalt, [(-100, -75), (-71, -75), (-71, 80), (-100, 80)], -0.03),
                       ("Droga_Poludnie", asphalt, [(-60, -112), (70, -112), (70, -96), (-60, -96)], -0.03)])
    # las Parku Śląskiego tuż za trybunami: gęsto przy stadionie, brzozy (lekkie) w głębi
    rng = random.Random(1964)
    trees(col, scatter(rng, (-70, 104, 90, 135), 40, ["brzoza", "lipa", "topola"], (0.95, 1.4), gap=6)
          + scatter(rng, (76, -95, 100, 100), 34, ["brzoza", "dab", "topola"], (0.95, 1.4), gap=6.5)
          + scatter(rng, (-70, -145, 95, -116), 38, ["brzoza", "lipa", "topola"], (0.95, 1.4), gap=6)
          + scatter(rng, (-135, -110, -104, 110), 26, ["brzoza", "topola"], (0.95, 1.4), gap=8))

    terraces = [
        main.strip("home", 0.65, MAIN), blaszok.strip("home_ultras", 0.95, BLASZOK), south.strip("home", 0.6, SOUTH, u0=1.0),
        north.strip("away", 0.9, NORTH),
    ]
    zones = [
        am.zone("kociol", blaszok.line3(BLASZOK.front_walk, BLASZOK.row0_h)),
        am.zone("klatka_gosci", north.line3(NORTH.front_walk, NORTH.row0_h), 2.4),
        am.zone("plot", blaszok.line3(-0.4, 0.0), 2.4),
        am.zone("plot", north.line3(-0.4, 0.0), 2.4),
        am.zone("korona", blaszok.line3(BLASZOK.front_walk + BLASZOK.depth, BLASZOK.height)),
        am.zone("korona", north.line3(NORTH.front_walk + NORTH.depth, NORTH.height)),
        nest(col, mats, 44.0, -1.0, 0.0, 180.0),
    ]
    return am.arena("gks", "GKS Katowice, ul. Bukowa", 156.5, masts, TV, terraces, zones, clock)
