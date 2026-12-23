"""
Stary stadion Widzewa, wiosna 1998 (trybuna A jeszcze bez dachu; docs/areny/widzew.md). Czoła i korony z ortofotomapy
Łodzi 1994 (0,2 m/px po obrocie o −10,4°), wysokości z LiDAR-u 2011: B i C 9,9 / 9,6 m, D 5,6 m, A 6,4 m (część
północna bez dachu), maszty 57,6 m. Dokładność 2–3 m. Barwy z nagrania Widzew–Legia 20.05.1998.
"""
import random

import arena_manifest as am
from arena_kit import Profile, flat
from arena_stands import (ad_boards, arc, board, buildings, dugouts, facade_material, fence, ground,
                          lattice_mast, lettering, line, mesh_fence_material, nest, partition, scatter, seat_colors, stand, trees)

HIGH = Profile(front_walk=1.5, row0_h=0.6, steps=24, depth=20.4, height=9.7, back_run=7.0)      # B i C
LOW_D = Profile(front_walk=3.0, row0_h=0.5, steps=17, depth=14.8, height=5.6, back_run=6.0)
MAIN_A = Profile(front_walk=1.5, row0_h=0.6, steps=21, depth=18.0, height=6.4, back_run=6.0)

X_W, X_E, Y_N, Y_S, R = -42.0, 42.0, 68.0, -69.0, 6.0
CAGE_U = 24.0                                  # koniec sektora gości na B (zachodnia część, nagranie z 9.05.1998)
NAME_U = 38.0                                  # początek napisu WIDZEW na wschodniej części B
MASTS = [(67.0, 63.0), (66.0, -67.0), (-63.0, -66.0), (-64.0, 63.0)]


def build(col, mats):
    concrete, steel = mats['concrete'], mats['metal']
    colors = seat_colors(czerwone=(0.55, 0.03, 0.04), biale=(0.78, 0.77, 0.73))
    red = flat("Mat_Widzew_Czerwony", (0.50, 0.03, 0.04), 0.6)

    a = line((X_W, -37.0), (X_W, Y_N - R), aisles=(18.0, 32.0, 46.0, 60.0, 76.0, 90.0))
    a_nw = arc((X_W + R, Y_N - R), R, 180.0, 142.0)
    b_nw = arc((X_W + R, Y_N - R), R, 126.0, 90.0)
    b = line((X_W + R, Y_N), (X_E - R, Y_N), aisles=(12.0, CAGE_U, 37.0, 51.5, 70.0))
    ne = arc((X_E - R, Y_N - R), R, 90.0, 0.0, aisles=(45.0,))
    c = line((X_E, Y_N - R), (X_E, -68.0), aisles=(6.0, 22.0, 39.0, 56.0, 73.0, 91.0, 107.0))
    d = line((44.0, Y_S), (-33.0, Y_S), aisles=(13.0, 26.0, 51.0, 64.0))

    def seats_a(j, i, u):
        if j == 1:
            return 'bench'
        return ('czerwone', 'biale')[sum(u > v for v in a.aisles) % 2]

    def seats_b(j, i, u):
        if j == 1 and u > NAME_U - 0.6:
            return 'biale' if lettering("WIDZEW", i, int((u - NAME_U) / 0.5) if u >= NAME_U else -1, 5) else 'czerwone'
        return 'bench'

    stand(col, "A", [a, a_nw], MAIN_A, concrete, seats_a, colors, mats['wood'], slope=mats['ground_grass'])
    stand(col, "BC", [b_nw, b, ne, c], HIGH, concrete, seats_b, colors, mats['wood'], slope=mats['ground_grass'])
    stand(col, "D", [d], LOW_D, concrete, lambda j, i, u: 'bench', colors, mats['wood'], slope=mats['ground_grass'])

    mesh = mesh_fence_material()
    fence(col, "A", [a, a_nw], 1.2, mesh, steel, -0.4)
    fence(col, "BC", [b_nw, b, ne, c], 2.4, mesh, steel, -0.4)
    fence(col, "D", [d], 2.4, mesh, steel, -0.4)
    partition(col, "B", b, CAGE_U, HIGH, 2.6, mesh)

    masts = [lattice_mast(col, mats, f"Maszt_{k}", x, y, 52.6) for k, (x, y) in enumerate(MASTS)]
    clock = board(col, mats, "widzew", "tablica_widzew", 2.0, -87.0, 4.0, 5.9, 5.5, 8.25, 90.0, red)
    dugouts(col, mats)
    ad_boards(col, [(0.42, 0.43, 0.44), (0.55, 0.56, 0.57), (0.33, 0.34, 0.36)])

    wall, roof = facade_material(), flat("Mat_Dach_Papa", (0.16, 0.16, 0.17), 0.95)
    # budynek klubowy (SW) z łącznikiem do trybuny A; dalej bloki za al. Piłsudskiego
    buildings(col, "Budynek_Klubowy", [(-58, -80, 16, 27, 13.5, 0), (-57, -53, 17, 25, 4.5, 0)], wall, roof)
    buildings(col, "Bloki", [(-95, -205, 70, 12, 31, 4), (0, -215, 70, 12, 31, 0), (95, -205, 70, 12, 31, -4), (175, -190, 14, 60, 31, 0)],
              wall, roof)
    asphalt = flat("Mat_Asfalt_Areny", (0.20, 0.20, 0.20), 0.95)
    ground(col, mats, [
        ("Plac_Zachod", asphalt, [(-100, -110), (-69, -110), (-69, 100), (-100, 100)], -0.03),
        ("Plac_Poludnie", asphalt, [(-69, -112), (90, -112), (90, -98), (-69, -98)], -0.03),
        ("Aleja", asphalt, [(-300, -175), (300, -175), (300, -140), (-300, -140)], -0.03)])
    rng = random.Random(1910)
    trees(col, scatter(rng, (-55, 102, 90, 116), 26, ["topola"], (0.95, 1.3), gap=4.5)
          + scatter(rng, (74, -90, 90, 95), 16, ["lipa", "brzoza"], gap=8)
          + scatter(rng, (-45, -136, 90, -116), 16, ["lipa", "dab"], gap=8)
          + scatter(rng, (-130, -90, -104, 110), 16, ["brzoza", "lipa"], gap=8))

    gap = 1.0
    terraces = [
        a.strip("home", 0.6, MAIN_A), a_nw.strip("home", 0.5, MAIN_A),
        b_nw.strip("away", 0.85, HIGH), b.strip("away", 0.9, HIGH, u1=CAGE_U - gap), b.strip("home", 0.6, HIGH, u0=CAGE_U + gap),
        ne.strip("home", 0.6, HIGH), c.strip("home", 0.7, HIGH), d.strip("home_ultras", 0.95, LOW_D),
    ]
    front, crown = LOW_D.front_walk, LOW_D.front_walk + LOW_D.depth
    zones = [
        am.zone("kociol", d.line3(front, LOW_D.row0_h)),
        am.zone("klatka_gosci", b_nw.line3(HIGH.front_walk, HIGH.row0_h) + b.line3(HIGH.front_walk, HIGH.row0_h, 0.0, CAGE_U)[1:], 2.6),
        am.zone("plot", d.line3(-0.4, 0.0), 2.4),
        am.zone("plot", b.line3(-0.4, 0.0, 0.0, CAGE_U), 2.4),
        am.zone("korona", d.line3(crown, LOW_D.height)),
        am.zone("korona", b.line3(HIGH.front_walk + HIGH.depth, HIGH.height, 0.0, CAGE_U)),
        nest(col, mats, 5.5, Y_S - 1.6, 0.0, 90.0),
    ]
    return am.arena("widzew", "Widzew, al. Piłsudskiego", -10.4, masts, am.TV_HEIGHTS, terraces, zones, clock)
