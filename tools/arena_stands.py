"""
Trybuny, maszty i otoczenie aren poza ŁKS (tools/arenas/<id>.py): grywalne i rozpoznawalne, nie wierne
(docs/areny/README.md). Odcinek czoła (Section) jest jednym źródłem geometrii widowni i pasa kibiców w manifeście.
Układ Blendera: x wschód, y północ, z góra; obrys zgodnie z ruchem wskazówek zegara, normalna na zewnątrz.
"""
import math
import os
import random
import re
import tempfile

import bmesh
import bpy
import mathutils
import numpy as np

import arena_manifest
from arena_kit import fence_along, finish_mesh, flat, obox, terrace
from build_grandstand import TEXTURES_DIR, _beam, make_alpha_material, setup_pbr_nodes
from build_seats import SEAT_BACK_GAP, SEAT_PITCH, _seat_mesh, seat_material

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AISLE_HALF = 0.6


class Section:
    """Odcinek linii czoła: prosta p0–p1 albo łuk o środku c i promieniu r od kąta a0 do a1 (malejąco)."""

    def __init__(self, aisles=(), p0=None, p1=None, c=None, r=0.0, a0=0.0, a1=0.0):
        self.aisles, self.c, self.r, self.a0, self.a1 = tuple(aisles), c, r, a0, a1
        self.p0 = p0
        if c is None:
            self.length = math.dist(p0, p1)
            self.t = ((p1[0] - p0[0]) / self.length, (p1[1] - p0[1]) / self.length)
            self.n = (-self.t[1], self.t[0])

    def at(self, u, d):
        """Punkt (x, y) i normalna w odległości d za czołem; u: metry od p0 albo kąt w stopniach."""
        if self.c is None:
            return (self.p0[0] + self.t[0] * u + self.n[0] * d, self.p0[1] + self.t[1] * u + self.n[1] * d), self.n
        a = math.radians(u)
        n = (math.cos(a), math.sin(a))
        return (self.c[0] + n[0] * (self.r + d), self.c[1] + n[1] * (self.r + d)), n

    def path(self):
        if self.c is None:
            n = max(1, math.ceil(self.length / 6.0))
            us = [self.length * k / n for k in range(n + 1)]
        else:
            n = max(1, math.ceil(abs(self.a1 - self.a0) / 5.0))
            us = [self.a0 + (self.a1 - self.a0) * k / n for k in range(n + 1)]
        return [(*p, *nn) for p, nn in (self.at(u, 0.0) for u in us)]

    def spans(self, d, margin=0.3):
        """Przedziały u między przejściami w odległości d za czołem."""
        if self.c is None:
            lo, hi, k = 0.0, self.length, 1.0
        else:
            lo, hi, k = self.a1, self.a0, math.degrees(1.0 / (self.r + d))
        cuts = [lo + (margin - AISLE_HALF) * k] + sorted(self.aisles) + [hi - (margin - AISLE_HALF) * k]
        return [(a + AISLE_HALF * k, b - AISLE_HALF * k) for a, b in zip(cuts, cuts[1:]) if b - a > 2.4 * AISLE_HALF * k], k

    def strip(self, role, density, profile, rows=None, u0=None, u1=None):
        """Pas kibiców manifestu na stopniach tego odcinka (rzędy od dołu; u0–u1 zawęża)."""
        kw = dict(rows=rows or profile.steps, step_d=profile.step_d, y0=profile.row0_h, step_h=profile.step_h)
        if self.c is None:
            return arena_manifest.line(role, density, (self.p0[0], -self.p0[1]), (self.t[0], -self.t[1]), (self.n[0], -self.n[1]),
                                       0.4 if u0 is None else u0, self.length - 0.4 if u1 is None else u1,
                                       r0=profile.front_walk, gaps=[(a, AISLE_HALF) for a in self.aisles], **kw)
        k = math.degrees(1.0 / (self.r + profile.depth / 2))
        return arena_manifest.arc(role, density, (self.c[0], -self.c[1]), (self.a1 if u0 is None else u0) + 0.4 * k,
                                  (self.a0 if u1 is None else u1) - 0.4 * k, r0=self.r + profile.front_walk,
                                  gaps=[(a, AISLE_HALF * k, 0.0) for a in self.aisles], **kw)

    def line3(self, d, z, u0=None, u1=None, n=10):
        """Linia (x, y, z) w układzie sim za czołem o d, do stref oprawy."""
        a, b = (0.0, self.length) if self.c is None else (self.a0, self.a1)
        a, b = a if u0 is None else u0, b if u1 is None else u1
        n = 1 if self.c is None else n
        return [(p[0], z, -p[1]) for p in (self.at(a + (b - a) * k / n, d)[0] for k in range(n + 1))]


def line(p0, p1, aisles=()):
    return Section(aisles, p0=p0, p1=p1)


def arc(c, r, a0, a1, aisles=()):
    return Section(aisles, c=c, r=r, a0=a0, a1=a1)


def join_paths(sections):
    pts = []
    for s in sections:
        for p in s.path():
            if not pts or math.dist(pts[-1][:2], p[:2]) > 1e-3 or math.dist(pts[-1][2:], p[2:]) > 1e-3:
                pts.append(p)
    return pts


def seat_block(col, name, mat, positions):
    """
    Krzesełka (x, y, z, obrót wokół Z) od razu jako jedna siatka. build_seats.place_seats daje obiekt na krzesełko
    (instancje GPU w GLB), a ich łączenie dla FBX trwa przy kilkunastu tysiącach sztuk pół minuty.
    """
    src = _seat_mesh(name + "_Wzor", mat)
    n, nv, nl, nf = len(positions), len(src.vertices), len(src.loops), len(src.polygons)
    v, li, ls, sm = np.empty(nv * 3, 'f'), np.empty(nl, 'i'), np.empty(nf, 'i'), np.empty(nf, 'b')
    src.vertices.foreach_get("co", v)
    src.loops.foreach_get("vertex_index", li)
    src.polygons.foreach_get("loop_start", ls)
    src.polygons.foreach_get("use_smooth", sm)
    v, pos = v.reshape(-1, 3), np.array(positions)
    c, s = np.cos(pos[:, 3])[:, None], np.sin(pos[:, 3])[:, None]
    co = np.stack([v[:, 0] * c - v[:, 1] * s + pos[:, 0:1], v[:, 0] * s + v[:, 1] * c + pos[:, 1:2], v[:, 2] + pos[:, 2:3]], -1)
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(n * nv)
    mesh.loops.add(n * nl)
    mesh.polygons.add(n * nf)
    mesh.vertices.foreach_set("co", co.astype('f').ravel())
    mesh.loops.foreach_set("vertex_index", (li + nv * np.arange(n)[:, None]).ravel().astype('i'))
    mesh.polygons.foreach_set("loop_start", (ls + nl * np.arange(n)[:, None]).ravel().astype('i'))
    mesh.polygons.foreach_set("use_smooth", np.tile(sm, n))
    mesh.materials.append(mat)
    mesh.update(calc_edges=True)
    mesh.validate()
    bpy.data.meshes.remove(src)
    col.objects.link(bpy.data.objects.new(name, mesh))
    print(f"Krzesełka {name}: {n}")


def stand(col, name, sections, profile, concrete, seats=None, colors=None, bench=None, slope=None):
    """
    Widownia na stopniach wzdłuż odcinków (ciągłych). seats(section, row, u, k): klucz z colors (krzesełko), 'bench'
    (deska ławki, materiał bench) albo None (goły beton); slope: materiał tylnej skarpy (trawa na wale); u: metry od początku odcinka, na łuku stopnie.
    """
    bm = bmesh.new()
    terrace(bm, join_paths(sections), profile)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:                                         # skarpa: stopa na z = 0 (terrace)
        f.material_index = 1 if slope and len(f.verts) == 4 and sum(v.co.z == 0.0 for v in f.verts) == 2 else 0
    finish_mesh(col, bm, f"Trybuna_{name}", [concrete] + ([slope] if slope else []))
    groups, bm_b = {}, bmesh.new()
    for j, sec in enumerate(sections):
        for i in range(profile.steps if seats else 0):
            d0, z = profile.row(i)
            d = d0 + profile.step_d - SEAT_BACK_GAP
            spans, k = sec.spans(d)
            for a, b in spans:
                n = int((b - a) / (SEAT_PITCH * k))
                run = None                                     # początek ciągłej ławki
                for m in range(n + 1):
                    u = a + (m + 0.5) * (b - a) / n if m < n else b
                    key = seats(j, i, u) if m < n else None
                    # (ławka na łuku łamana co ok. 3 m)
                    if run is not None and (key != 'bench' or (sec.c is not None and (u - run) / k > 3.0)):
                        (p, _), (q, _) = sec.at(run, d - 0.1), sec.at(u - (0.5 * SEAT_PITCH * k if m < n else 0.0), d - 0.1)
                        yaw = math.atan2(q[1] - p[1], q[0] - p[0])
                        obox(bm_b, ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, z + 0.4), (math.dist(p, q), 0.3, 0.06), yaw=yaw)
                        run = None
                    if key == 'bench':
                        run = u - 0.5 * SEAT_PITCH * k if run is None else run
                    elif key:
                        p, nn = sec.at(u, d)
                        groups.setdefault(key, []).append((p[0], p[1], z, math.atan2(nn[1], nn[0])))
    for key, pos in groups.items():
        seat_block(col, f"Krzeselka_{name}_{key}", colors[key], pos)
    if bm_b.faces:
        finish_mesh(col, bm_b, f"Lawki_{name}", [bench])
    else:
        bm_b.free()


def fence(col, name, sections, height, mat, post_mat, offset=0.0):
    """Ogrodzenie z siatki na gruncie wzdłuż czoła ze słupkami i górną rurą."""
    path = [(x + nx * offset, y + ny * offset, nx, ny) for x, y, nx, ny in join_paths(sections)]
    bm, bp = bmesh.new(), bmesh.new()
    uv = bm.loops.layers.uv.verify()
    fence_along(bm, uv, path, height)
    for (x0, y0, *_), (x1, y1, *_) in zip(path, path[1:]):
        seg = math.dist((x0, y0), (x1, y1))
        if seg < 0.05:
            continue
        _beam(bp, (x0, y0, height), (x1, y1, height), 0.06, 0.06)
        n = max(1, round(seg / 3.0))
        for k in range(n):
            x, y = x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n
            _beam(bp, (x, y, 0.0), (x, y, height), 0.07, 0.07)
    finish_mesh(col, bm, f"Ogrodzenie_{name}_Siatka", [mat])
    finish_mesh(col, bp, f"Ogrodzenie_{name}_Slupki", [post_mat])


def partition(col, name, section, u, profile, height, mat):
    """Siatka klatki gości w dół stopni przy położeniu u odcinka."""
    from arena_kit import fence_panel
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    for i in range(profile.steps):
        d, z = profile.row(i)
        (p, _), (q, _) = section.at(u, d), section.at(u, d + profile.step_d)
        fence_panel(bm, uv, [(*p, z, d, 0.0), (*q, z, d + profile.step_d, 0.0), (*q, z + height, d + profile.step_d, 1.0),
                             (*p, z + height, d, 1.0)], False)
    finish_mesh(col, bm, f"Ogrodzenie_{name}_Klatka_{u:.0f}", [mat])


def mesh_fence_material(name="Mat_Siatka_Areny"):
    return make_alpha_material(name, os.path.join(TEXTURES_DIR, "ogrodzenie_pretowe.png"), 0.6)


def seat_colors(**rgb):
    return {k: seat_material(f"Mat_Krzeselka_{k}", v) for k, v in rgb.items()}


# --- napisy z krzesełek ---------------------------------------------------------------------------------------------
FONT = {
    'W': ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"], 'I': ["#"] * 7,
    'D': ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."], 'Z': ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
    'E': ["#####", "#....", "#....", "####.", "#....", "#....", "#####"], 'L': ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
    'P': ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."], 'O': [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
    'N': ["#...#", "##..#", "##..#", "#.#.#", "#..##", "#..##", "#...#"],
    'G': [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".###."], 'A': [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
}


def lettering(text, row, col, row0, scale=2):
    """Czy krzesełko (rząd od dołu, kolumna od lewej patrząc z boiska) należy do napisu; piksel = scale krzesełek × 2 rzędy."""
    r, c = (row - row0) // 2, col // scale
    if not 0 <= r < 7 or col < 0:
        return False
    for ch in text:
        g = FONT[ch][6 - r]
        if c < len(g):
            return g[c] == '#'
        if c == len(g):
            return False
        c -= len(g) + 1
    return False


# --- maszty -----------------------------------------------------------------------------------------------------------
def _wire(col, bm, name, mat, thickness):
    bm.normal_update()
    obj = finish_mesh(col, bm, name, [mat])
    mod = obj.modifiers.new("Kratownica", 'WIREFRAME')
    mod.thickness, mod.use_boundary, mod.use_replace = thickness, True, True
    return obj


def _lamp_panel(col, mats, name, pos, aim_yaw, w, h, cols, rows, tilt=28.0, frame=None):
    """Rama reflektorów (w × h) w punkcie pos, licem w stronę aim_yaw, pochylona w dół."""
    bm = bmesh.new()
    for r in range(rows):
        z = -h / 2 + (r + 0.5) * h / rows
        obox(bm, (0.25, 0.0, z - 0.42 * h / rows), (0.5, w, 0.07))
        for c in range(cols):
            y = -w / 2 + (c + 0.5) * w / cols
            box = obox(bm, (-0.2, y, z), (0.35, 0.72 * w / cols, 0.66 * h / rows))
            bm.normal_update()
            for f in {f for v in box['verts'] for f in v.link_faces}:
                f.material_index = 1 if f.normal.x < -0.8 else 0
    for y in (-w / 2, 0.0, w / 2):
        obox(bm, (0.45, y, 0.0), (0.12, 0.12, h))
    m = (mathutils.Matrix.Translation(pos) @ mathutils.Matrix.Rotation(aim_yaw - math.pi, 4, 'Z')
         @ mathutils.Matrix.Rotation(math.radians(-tilt), 4, 'Y'))
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    finish_mesh(col, bm, f"{name}_Glowica", [frame or mats['metal'], mats['lamp_glow']])


def lattice_mast(col, mats, name, x, y, height, base=5.0, top=1.6, panel=(7.0, 5.0), lamps=(8, 5), mat=None, candela=8000.0):
    """Czworokątny maszt kratownicowy z prostokątną ramą reflektorów. Zwraca wpis masts manifestu."""
    yaw = math.atan2(-y, -x)
    bm = bmesh.new()
    tiers = max(8, round(height / 4.5))
    rows = []
    for i in range(tiers + 1):
        t = i / tiers
        s = (base * (1 - t) ** 1.4 + top * (1 - (1 - t) ** 1.4)) / 2
        rows.append([bm.verts.new((x + px * math.cos(yaw) - py * math.sin(yaw), y + px * math.sin(yaw) + py * math.cos(yaw), height * t))
                     for px, py in ((-s, -s), (s, -s), (s, s), (-s, s))])
    for i, (a, b) in enumerate(zip(rows, rows[1:])):
        for k in range(4):
            j = (k + 1) % 4
            tri = ([a[k], a[j], b[j]], [a[k], b[j], b[k]]) if (i + k) % 2 else ([a[k], a[j], b[k]], [a[j], b[j], b[k]])
            for f in tri:
                bm.faces.new(f)
    _wire(col, bm, f"{name}_Wieza", mat or mats['metal'], 0.13)
    z = height + panel[1] / 2 - 0.4
    _lamp_panel(col, mats, name, (x + 0.8 * math.cos(yaw), y + 0.8 * math.sin(yaw), z), yaw, *panel, *lamps)
    return arena_manifest.mast(x + 1.5 * math.cos(yaw), z, -(y + 1.5 * math.sin(yaw)), candela)


def tube_mast(col, mats, name, x, y, height, mat, r=(0.75, 0.45), head=(1.25, 11.0), lamps=(5, 8), candela=8000.0):
    """Maszt rurowy z wąską, wysoką głowicą: `head` = (promień, wysokość); reflektory w pionowym panelu od strony boiska."""
    yaw = math.atan2(-y, -x)
    z_head = height - head[1]
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=r[0], radius2=r[1], depth=height,
                          matrix=mathutils.Matrix.Translation((x, y, height / 2)))
    for k in range(4):
        z = z_head + head[1] * k / 3
        bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=head[0], radius2=head[0], depth=0.15,
                              matrix=mathutils.Matrix.Translation((x, y, z)))
    obox(bm, (x, y, 0.4), (3.0, 3.0, 1.0), yaw=yaw)
    finish_mesh(col, bm, f"{name}_Wieza", [mat])
    d, z = head[0], z_head + head[1] / 2
    px, py = x + d * math.cos(yaw), y + d * math.sin(yaw)
    _lamp_panel(col, mats, name, (px, py, z), yaw, 2 * head[0], head[1], *lamps, tilt=8.0, frame=mat)
    return arena_manifest.mast(px + math.cos(yaw), z, -(py + math.sin(yaw)), candela)


def swan_mast(col, mats, name, head, feet, height, mat, candela=8000.0):
    """
    „Łabędź” z Bułgarskiej: dwie nogi rurowe rozstawione na zewnątrz stadionu, zbiegające się ku górze i wychylone
    nad trybunę, ze szczeblami; na szczycie szeroka głowica (kafel satelitarny 2000/01, cień w finale PP 1998).
    """
    bm = bmesh.new()
    top = mathutils.Vector((*head, height))
    yaw = math.atan2(-head[1], -head[0])
    side = mathutils.Vector((-math.sin(yaw), math.cos(yaw), 0.0))
    f = [mathutils.Vector((*p, 0.0)) for p in feet]
    if (f[0] - f[1]).dot(side) < 0:
        f.reverse()
    tops = [top + side * 1.6, top - side * 1.6]

    def leg(k, t):
        # (szyja: u dołu stromo, u góry wychylenie ku boisku)
        p = f[k].lerp(tops[k], t)
        out = f[k] - tops[k]
        out.z = 0.0
        return p + out * (0.22 * math.sin(math.pi * t))
    n = 14
    for k in (0, 1):
        for i in range(n):
            w = 1.1 - 0.5 * i / n
            _beam(bm, leg(k, i / n), leg(k, (i + 1) / n + 0.004), w, w)
        obox(bm, (f[k].x, f[k].y, 0.4), (3.0, 3.0, 1.0), yaw=yaw)
    for i in range(3, n + 1, 2):
        _beam(bm, leg(0, i / n), leg(1, i / n), 0.35, 0.35)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    finish_mesh(col, bm, f"{name}_Wieza", [mat])
    fwd = mathutils.Vector((math.cos(yaw), math.sin(yaw), 0.0))
    p = top + fwd * 1.2 + mathutils.Vector((0, 0, 1.0))
    _lamp_panel(col, mats, name, p, yaw, 11.0, 4.0, 12, 4, frame=mat)
    q = p + fwd
    return arena_manifest.mast(q.x, q.z, -q.y, candela)


# --- dachy, budynki, teren ----------------------------------------------------------------------------------------------
def prism(bm, quad, dz):
    """Płyta: cztery punkty górnej powierzchni (obieg) i grubość w dół."""
    a = [bm.verts.new(p) for p in quad]
    b = [bm.verts.new((p[0], p[1], p[2] - dz)) for p in quad]
    faces = [bm.faces.new(a), bm.faces.new(b[::-1])] + [bm.faces.new((a[i], b[i], b[(i + 1) % 4], a[(i + 1) % 4])) for i in range(4)]
    return faces


def side_roof(col, name, x_front, x_back, z_front, z_back, y0, y1, roof_mat, steel, columns=(), every=9.0, fascia=None):
    """Dach nad trybuną boczną: połać, dźwigary co every metrów i rzędy słupów columns: (x, z podstawy)."""
    bm, bs = bmesh.new(), bmesh.new()
    prism(bm, [(x_front, y0, z_front), (x_back, y0, z_back), (x_back, y1, z_back), (x_front, y1, z_front)], 0.18)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    finish_mesh(col, bm, f"Dach_{name}", [roof_mat])
    n = max(1, round((y1 - y0) / every))
    zat = lambda x: z_front + (z_back - z_front) * (x - x_front) / (x_back - x_front)
    for k in range(n + 1):
        y = y0 + 0.3 + (y1 - y0 - 0.6) * k / n
        _beam(bs, (x_front, y, z_front - 0.45), (x_back, y, z_back - 0.55), 0.3, 0.55)
        for cx, cz in columns:
            _beam(bs, (cx, y, cz), (cx, y, zat(cx) - 0.4), 0.32, 0.32)
    bmesh.ops.recalc_face_normals(bs, faces=bs.faces)
    finish_mesh(col, bs, f"Dach_{name}_Konstrukcja", [steel])
    if fascia:
        bf = bmesh.new()
        obox(bf, (x_front, (y0 + y1) / 2, z_front - 0.4), (0.12, y1 - y0, 1.1))
        finish_mesh(col, bf, f"Dach_{name}_Attyka", [fascia])


def facade_material(name="Mat_Elewacja_Blok"):
    mat = flat(name, (0.8, 0.79, 0.75), 0.9)
    setup_pbr_nodes(mat, os.path.join(TEXTURES_DIR, "facade_blok.png"))
    return mat


def buildings(col, name, items, wall, roof):
    """Bryły (x, y, szer., głęb., wys., obrót °) z elewacją: kafel tekstury 12 × 6 m."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    for x, y, w, d, h, yaw in items:
        a = math.radians(yaw)
        box = obox(bm, (x, y, h / 2), (w, d, h), yaw=a)
        bm.normal_update()
        for f in {f for v in box['verts'] for f in v.link_faces}:
            side = abs(f.normal.z) < 0.5
            f.material_index = 0 if side else 1
            t = (-f.normal.y, f.normal.x)
            for lp in f.loops:
                c = lp.vert.co
                lp[uv].uv = ((c.x * t[0] + c.y * t[1]) / 12.0, c.z / 6.0) if side else (c.x / 4.0, c.y / 4.0)
    finish_mesh(col, bm, name, [wall, roof])


def ground(col, mats, patches, size=420.0):
    """Teren pod stadionem (trawa) i płaskie place: (nazwa, materiał, wielokąt, z)."""
    for name, mat, poly, z in [("Teren", mats['ground_grass'], [(-size, -size), (size, -size), (size, size), (-size, size)], -0.06)] + patches:
        bm = bmesh.new()
        # (siatka co 60 m: gęstość lightmapy i cieniowanie dużych płaszczyzn)
        face = bm.faces.new([bm.verts.new((*p, z)) for p in poly])
        bm.normal_update()
        if face.normal.z < 0:
            face.normal_flip()
        finish_mesh(col, bm, name, [mat])


def track(col, mat, r_in, r_out, half):
    """Bieżnia: owal o łukach ze środkami (0, ±half), 1 cm pod płytą murawy."""
    bm = bmesh.new()
    n = 48
    pts = lambda r: ([(r * math.cos(math.pi * k / n), half + r * math.sin(math.pi * k / n)) for k in range(n + 1)]
                     + [(-r * math.cos(math.pi * k / n), -half - r * math.sin(math.pi * k / n)) for k in range(n + 1)])
    a, b = ([bm.verts.new((*p, -0.01)) for p in pts(r)] for r in (r_in, r_out))
    for i in range(len(a)):
        j = (i + 1) % len(a)
        bm.faces.new([a[i], b[i], b[j], a[j]])
    bm.normal_update()
    if next(iter(bm.faces)).normal.z < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    finish_mesh(col, bm, "Bieznia", [mat])


def ad_boards(col, colors, x_side=38.5, y_end=57.5, half_w=36.0, half_l=54.0):
    """Gładkie panele w miejscu band (slot na atlas później): strona wschodnia i obie bramki."""
    mats = [flat(f"Mat_Banda_{k}", c, 0.55) for k, c in enumerate(colors)]
    bm = bmesh.new()
    def run(p0, p1, facing):
        n = round(math.dist(p0, p1) / 6.0)
        for k in range(n):
            q = [p0[i] + (p1[i] - p0[i]) * (k + 0.5) / n for i in (0, 1)]
            box = obox(bm, (q[0], q[1], 0.45), (0.08, math.dist(p0, p1) / n - 0.05, 0.9), yaw=facing)
            for f in {f for v in box['verts'] for f in v.link_faces}:
                f.material_index = (k * 7 // 3) % len(mats)
    run((x_side, -half_l), (x_side, half_l), 0.0)
    for s in (-1, 1):
        run((-half_w, s * y_end), (half_w, s * y_end), math.pi / 2)
    finish_mesh(col, bm, "Bandy_Panele", mats)


def dugouts(col, mats, x=-39.5, ys=(-9.0, 9.0)):
    """Dwie wiaty ławek rezerwowych po stronie kamery."""
    glass = flat("Mat_Wiata_Pleksi", (0.55, 0.62, 0.66), 0.2)
    bm = bmesh.new()
    for y in ys:
        prism(bm, [(x - 0.9, y - 4, 1.6), (x + 0.6, y - 4, 2.1), (x + 0.6, y + 4, 2.1), (x - 0.9, y + 4, 1.6)], 0.05)
        obox(bm, (x - 0.9, y, 0.8), (0.06, 8.0, 1.6))
        for s in (-4, 4):
            obox(bm, (x - 0.3, y + s, 0.9), (1.2, 0.05, 1.6))
        obox(bm, (x - 0.4, y, 0.45), (0.4, 7.6, 0.06))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    finish_mesh(col, bm, "Lawki_Rezerwowych_Wiaty", [glass])


def board(col, mats, arena_id, name, x, y, z_base, z_bottom, w, h, yaw, frame_mat, posts=2, depth=0.8):
    """
    Tablica z zegarem na słupach: lico z tekstury assets/textures/areny/<name>.png (generate_arena_textures.py),
    emisja z <name>_emisja.png. yaw: kierunek lica (°). Zwraca wpis scoreboard manifestu.
    """
    a = math.radians(yaw)
    fwd, side = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a))
    zc = z_bottom + h / 2
    bm = bmesh.new()
    obox(bm, (x, y, zc), (depth, w + 0.4, h + 0.4), yaw=a)
    for k in range(posts):
        s = (k / (posts - 1) - 0.5) * w * 0.7 if posts > 1 else 0.0
        obox(bm, (x + side[0] * s, y + side[1] * s, (z_base + z_bottom) / 2), (0.5, 0.5, z_bottom - z_base + 0.2), yaw=a)
    finish_mesh(col, bm, "Tablica_Konstrukcja", [frame_mat])
    # nazwa materiału z „Board_Historic”: emisję przełącza Emissives w Unity
    mat = flat(f"Mat_Board_Historic_{arena_id}", (0.95, 0.95, 0.95), 0.6)
    tex = os.path.join(TEXTURES_DIR, "areny", name + ".png")
    setup_pbr_nodes(mat, tex)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    em = nodes.new('ShaderNodeTexImage')
    em.image = bpy.data.images.load(tex.replace(".png", "_emisja.png"))
    bsdf = nodes.get("Principled BSDF")
    links.new(em.outputs['Color'], bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = 1.8
    bf = bmesh.new()
    uv = bf.loops.layers.uv.verify()
    e = depth / 2 + 0.02
    pts = []
    for su, sv in ((-1, -1), (1, -1), (1, 1), (-1, 1)):        # od lewej patrząc na lico
        pts.append((x + fwd[0] * e + side[0] * su * w / 2, y + fwd[1] * e + side[1] * su * w / 2, zc + sv * h / 2, (su + 1) / 2, (sv + 1) / 2))
    face = bf.faces.new([bf.verts.new(p[:3]) for p in pts])
    for lp, p in zip(face.loops, pts):
        lp[uv].uv = p[3:]
    finish_mesh(col, bf, "Tablica_Wynikow_Zegar", [mat])
    return arena_manifest.board(x + fwd[0] * e, zc, -(y + fwd[1] * e), w, h, fwd[0], -fwd[1])


def nest(col, mats, x, y, z, yaw):
    """Gniazdo: metalowa platforma prowadzącego doping z barierką."""
    bm = bmesh.new()
    a = math.radians(yaw)
    obox(bm, (x, y, z + 1.4), (1.6, 2.2, 0.1), yaw=a)
    for sx in (-0.7, 0.7):
        for sy in (-1.0, 1.0):
            px, py = x + sx * math.cos(a) - sy * math.sin(a), y + sx * math.sin(a) + sy * math.cos(a)
            obox(bm, (px, py, z + 1.2), (0.07, 0.07, 2.4), yaw=a)
    for sy in (-1.0, 1.0):
        obox(bm, (x - sy * math.sin(a), y + sy * math.cos(a), z + 2.4), (1.5, 0.06, 0.06), yaw=a)
    finish_mesh(col, bm, "Gniazdo", [mats['metal']])
    return arena_manifest.zone("gniazdo", [(x, z + 1.45, -y)])


TREES = {"brzoza": ("Mesh_0", "Mesh_1"), "topola": ("Mesh_2", "Mesh_3"), "dab": ("Mesh_4", "Mesh_5"), "lipa": ("Mesh_6", "Mesh_7")}


def trees(col, items, seed=7):
    """
    Drzewa z build/drzewa.raw.glb (npm run trees:build) w punktach (x, y, gatunek, skala), łączone w jedną siatkę na
    gatunek i część. Nazwy Drzewa_*: w Unity bez wypieku i cieni (Setup.ArenaScene).
    """
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "build", "drzewa.raw.glb"))
    imported = [o for o in bpy.data.objects if o not in before]
    # tekstury osadzone w GLB na dysk: FBX kopiuje pliki, a tabela materiałów bierze nazwy ze ścieżek
    tex_dir = tempfile.mkdtemp(prefix="arena_drzewa_")
    for img in [i for i in bpy.data.images if i.packed_file]:
        data = img.packed_file.data
        path = os.path.join(tex_dir, re.sub(r"[^A-Za-z0-9_]+", "_", img.name) + (".png" if data[:4] == b"\x89PNG" else ".jpg"))
        if data[:4] != b"\x89PNG" and data[:3] != b"\xff\xd8\xff":
            raise ValueError(f"{img.name}: nieznany format tekstury")
        with open(path, "wb") as f:
            f.write(data)
        img.unpack(method='REMOVE')
        img.filepath = path
    rng = random.Random(seed)
    for kind, parts in TREES.items():
        spots = [(x, y, s, rng.uniform(0, 2 * math.pi)) for x, y, k, s in items if k == kind]
        if not spots:
            continue
        for part, tag in zip(parts, ("Kora", "Liscie")):
            src = bpy.data.meshes[part]
            objs = []
            for k, (x, y, s, yaw) in enumerate(spots):
                o = bpy.data.objects.new(f"Drzewa_{kind}_{tag}", src if k else src.copy())
                o.location, o.rotation_euler, o.scale = (x, y, -0.1), (0, 0, yaw), (s, s, s)
                col.objects.link(o)
                objs.append(o)
            bpy.context.view_layer.update()
            with bpy.context.temp_override(active_object=objs[0], object=objs[0], selected_objects=objs, selected_editable_objects=objs):
                bpy.ops.object.join()
    for o in imported:
        bpy.data.objects.remove(o, do_unlink=True)


def scatter(rng, area, n, kinds, scale=(0.8, 1.15), keep=lambda x, y: True, gap=5.0):
    """n punktów drzew w prostokącie area (x0, y0, x1, y1), co najmniej gap metrów od siebie."""
    out, tries = [], 0
    while len(out) < n and tries < n * 60:
        tries += 1
        x, y = rng.uniform(area[0], area[2]), rng.uniform(area[1], area[3])
        if keep(x, y) and all(math.dist((x, y), q[:2]) > gap for q in out):
            out.append((x, y, rng.choice(kinds), rng.uniform(*scale)))
    return out
