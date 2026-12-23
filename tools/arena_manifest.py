"""
Manifest areny (arena_<id>.json obok FBX): to, czego Unity nie odczyta z siatki (docs/areny/README.md). Czyta go
Assets/Estadio/Runtime/World/Arena.cs w estadio-unity; nazwy pól muszą się zgadzać.

Układ symulacji (three.js): x wschód, y góra, z południe (−z północ). Kąty łuków jak w builderach: 0° wschód,
90° północ. Pas widowni (terraces) liczy miejsca rzędami; rząd i leży w odległości r = r0 + (i + rowOffset) · stepD
od początku, na wysokości y0 + i · stepH:
  arc   miejsca co spacing metrów po łuku o środku (ox, oz), od kąta a0 do a1; gaps: kąt, połowa szerokości [°], r od
  line  punkt (ox, oz) + s · (tx, tz) + r · (nx, nz), s od s0 do s1; flare0 / flare1 wydłużają rząd na metr r
        (ścięte narożniki); gaps: s, połowa szerokości [m] (przejścia)
Kolejność pasów i miejsc jest częścią danych: od niej zależy losowanie kibiców.
"""
import json
import math
import os

ROLES = ("home", "home_ultras", "away", "neutral")
ZONES = ("kociol", "klatka_gosci", "plot", "korona", "gniazdo")


def _strip(kind, role, density, rows, r0, step_d, y0, step_h, row_offset, spacing, **kw):
    assert role in ROLES, role
    return dict(kind=kind, role=role, density=density, rows=rows, r0=r0, stepD=step_d, y0=y0, stepH=step_h,
                rowOffset=row_offset, spacing=spacing, **kw)


def arc(role, density, center, a0, a1, rows, r0, step_d, y0, step_h, row_offset=0.5, spacing=0.62, gaps=()):
    return _strip("arc", role, density, rows, r0, step_d, y0, step_h, row_offset, spacing, ox=center[0], oz=center[1],
                  a0=a0, a1=a1, gaps=[dict(at=g[0], half=g[1], rFrom=g[2]) for g in gaps])


def line(role, density, origin, t, n, s0, s1, rows, r0, step_d, y0, step_h, row_offset=0.5, spacing=0.62, gaps=(),
         flare0=0.0, flare1=0.0):
    return _strip("line", role, density, rows, r0, step_d, y0, step_h, row_offset, spacing, ox=origin[0], oz=origin[1],
                  tx=t[0], tz=t[1], nx=n[0], nz=n[1], s0=s0, s1=s1, flare0=flare0, flare1=flare1,
                  gaps=[dict(at=g[0], half=g[1], rFrom=0.0) for g in gaps])


def zone(kind, points, height=0.0):
    """Strefa oprawy: linia (x, y, z); height — wysokość płotu."""
    assert kind in ZONES, kind
    return dict(kind=kind, height=height, points=[dict(x=p[0], y=p[1], z=p[2]) for p in points])


def mast(x, y, z, candela):
    """Głowica jupitera (światło), celowana w środek boiska."""
    return dict(x=x, y=y, z=z, candela=candela)


# wyjście drużyn (wstęp i zejście do szatni w Unity): wylot (x, z), kierunek kolumn od wylotu w głąb (bx, bz), czy to
# prawdziwy tunel albo brama. ŁKS: tunel harmonijkowy trybuny głównej; Ruch: brama tunelu w wale naprzeciw krytej
# (tools/arenas/ruch.py, R + 8); pozostałe: między ławkami rezerwowych (x jak dugouts() w builderze), kolumny wzdłuż linii
TUNNELS = {
    "lks": (-43.6, 0.0, -1.0, 0.0, True), "ruch": (60.5, 0.0, 1.0, 0.0, True),
    "gks": (-37.6, -3.6, 0.0, 1.0, False), "lech": (-42.0, -3.6, 0.0, 1.0, False), "legia": (-42.0, -3.6, 0.0, 1.0, False),
    "pogon": (-40.5, -3.6, 0.0, 1.0, False), "polonia": (-37.0, -3.6, 0.0, 1.0, False), "stomil": (-37.2, -3.6, 0.0, 1.0, False),
    "widzew": (-39.5, -3.6, 0.0, 1.0, False),
}


def arena(id, name, azimuth_deg, masts, tv, terraces, zones, scoreboard):
    """tv: trzy wysokości kamery telewizyjnej (etykieta, x, y, pole widzenia); scoreboard: dict albo None."""
    t = TUNNELS.get(id)
    return dict(id=id, name=name, azimuthDeg=azimuth_deg, pitch=dict(halfWidth=34.0, halfLength=52.5),
                masts=masts, tv=[dict(label=v[0], x=v[1], y=v[2], fov=v[3]) for v in tv], terraces=terraces,
                fanZones=zones, scoreboard=[scoreboard] if scoreboard else [],
                tunnel=[dict(x=t[0], z=t[1], bx=t[2], bz=t[3], covered=t[4])] if t else [])


def board(x, y, z, width, height, nx=0.0, nz=-1.0):
    """Środek lica tablicy / zegara, wymiary i normalna lica."""
    return dict(x=x, y=y, z=z, width=width, height=height, nx=nx, nz=nz)


def write(fbx_path, manifest):
    path = os.path.join(os.path.dirname(os.path.abspath(fbx_path)), f"arena_{manifest['id']}.json")
    with open(path, "w") as f:
        json.dump(manifest, f, indent=1, ensure_ascii=False)
        f.write("\n")
    print(f"Manifest areny: {len(manifest['terraces'])} pasów widowni, {len(manifest['masts'])} masztów → {path}")


# kamera tv na trybunie zachodniej (src/fp.ts TV_HEIGHTS)
TV_HEIGHTS = (("niska", -50.0, 10.0, 38.0), ("średnia", -60.0, 19.0, 34.0), ("wysoka", -64.0, 34.0, 38.0))


def lks():
    """ŁKS ze stałych builderów. Światła z src/lighting.ts (JUPITER_POSITIONS), nie z pozycji masztów w modelu."""
    from build_grandstand import BAY_WIDTH_Y, NUM_BAYS
    from build_horseshoe_bowl import (
        BOWL_ANGLE_N, EAST_MAST_ANG, EAST_PAD_HALF_DEG, EAST_PAD_R_FRONT, FENCE_H, GUEST_ARC, LOW_FENCE_H, NORTH_ARC, NUM_STEPS,
        PROFILE, R_TRACK_OUT, SOUTH_CONCRETE_ARC, SOUTH_SEAT_ARC, STAND_BACK, STAND_H, STRAIGHT_L)
    half = STRAIGHT_L / 2
    bowl = dict(rows=NUM_STEPS, r0=R_TRACK_OUT + PROFILE.front_walk, step_d=PROFILE.step_d, y0=PROFILE.row0_h,
                step_h=0.33421054)       # PROFILE.step_h w arytmetyce float32 gry (te same miejsca co do bitu)
    pads = [(s * EAST_MAST_ANG, EAST_PAD_HALF_DEG, STAND_BACK + EAST_PAD_R_FRONT) for s in (1, -1)]
    # trybuna główna: czoło x = −45, początek z = −68; sektor górny (build_grandstand, src/crowd.ts)
    main = dict(origin=(-45.0, -68.0), t=(0.0, 1.0), n=(-1.0, 0.0), s0=0.6, s1=129.4)
    terraces = [
        arc("home", 0.5, (0.0, -half), NORTH_ARC[0], BOWL_ANGLE_N - 0.5, gaps=pads, **bowl),  # z klatką gości (GUEST_ARC)
        arc("home", 0.55, (0.0, half), *SOUTH_CONCRETE_ARC, gaps=pads, **bowl),
        arc("home", 0.6, (0.0, half), *SOUTH_SEAT_ARC, gaps=pads, **bowl),
        line("home_ultras", 0.95, (0.0, 0.0), (0.0, -1.0), (1.0, 0.0), -41.6, 41.6, **bowl),
        line("home", 0.5, rows=33, r0=11.5, step_d=0.7787879, y0=5.5, step_h=(18.4 - 5.5) / 32, row_offset=0.5499999,  # (37.2 − 11.5) / 33 i 0.55 co do bitu gry
            
             gaps=[((b + 0.5) * BAY_WIDTH_Y, 0.9) for b in range(NUM_BAYS)], **main),
        line("home", 0.65, rows=10, r0=0.0, step_d=0.8, y0=0.4, step_h=0.35, row_offset=0.0,
             **{**main, "origin": (-45.5, -68.0)}),
    ]

    def arc_points(r, y, a0, a1, n=12):
        angs = [math.radians(a0 + (a1 - a0) * k / n) for k in range(n + 1)]
        return [(r * math.cos(a), y, -half - r * math.sin(a)) for a in angs]
    front = R_TRACK_OUT + PROFILE.front_walk
    zones = [
        zone("kociol", [(front, PROFILE.row0_h, -half), (front, PROFILE.row0_h, half)]),
        zone("klatka_gosci", arc_points(front, PROFILE.row0_h, *GUEST_ARC), FENCE_H),
        zone("plot", [(R_TRACK_OUT, 0.0, -half), (R_TRACK_OUT, 0.0, half)], FENCE_H),
        zone("plot", arc_points(R_TRACK_OUT, 0.0, *GUEST_ARC), FENCE_H),
        zone("korona", [(STAND_BACK, STAND_H, -half), (STAND_BACK, STAND_H, half)]),
        # niskie ogrodzenie za bramką południową (długi baner na derbach 8.11.1997)
        zone("plot", [(x, y, -z) for x, y, z in arc_points(R_TRACK_OUT, 0.0, 68.0, 112.0)], LOW_FENCE_H),
    ]
    heads = [(-68.0, 82.0), (-68.0, -82.0), (68.0, 61.5), (68.0, -61.5)]
    # tablica: build_scoreboard (słupy 4.2 m na koronie, skrzynia 20 × 7.5 × 1.2 m, lico na północ)
    return arena("lks", "ŁKS, al. Unii", -24.92, [mast(x, 48.2, z, 8000.0) for x, z in heads], TV_HEIGHTS, terraces, zones,
                 board(0.0, 6.8 + 4.2 + 3.75, 110.5 - 0.6, 20.0, 7.5))
