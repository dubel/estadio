"""
Wspólne prymitywy stadionów (docs/areny/README.md): murawa, linie i bramki, obrysy widowni, wał ze stopniami,
ogrodzenie z paneli, przygotowanie siatek do eksportu. Wydzielone z builderów ŁKS, które dalej ich używają: zmiana
tutaj nie może zmienić domyślnego wyniku build_full_stadium.py. Krzesełka: build_seats.py, maszty: build_floodlight_mast.py.

Obrys widowni to lista punktów (x, y, nx, ny): linia czoła i normalna na zewnątrz (od boiska), w kolejności zgodnej
z ruchem wskazówek zegara, jak outline_track_oval. Układ Blendera: x wschód, y północ, z góra.
"""
import math
from dataclasses import dataclass

import bmesh
import bpy
import mathutils

STRAIGHT_L = 84.0  # długość prostych bieżni 400 m (środki łuków w Y = ±42 m)
UV_METERS_PER_UNIT = 4.0  # ta sama konwencja co UV daszków w build_grandstand.py


@dataclass(frozen=True)
class Profile:
    """Przekrój widowni na wale: chodnik od linii czoła, pierwszy stopień, liczba stopni, głębokość, wysokość korony."""
    front_walk: float
    row0_h: float
    steps: int
    depth: float
    height: float
    back_run: float = 5.0          # wysunięcie stopy tylnej skarpy za koronę

    @property
    def step_d(self):
        return self.depth / self.steps

    @property
    def step_h(self):
        return (self.height - self.row0_h) / (self.steps - 1)

    def row(self, i):
        """(odległość przodu stopnia od czoła, wysokość stopnia) rzędu i."""
        return self.front_walk + i * self.step_d, self.row0_h + i * self.step_h


def outline_track_oval(r, ang_start, ang_end, arc_step_deg=4.0, straight_step=3.0, close_west=False):
    """
    Punkty (x, y, nx, ny) na obrysie „stadionowym” (2 łuki + proste) w odległości r od osi bieżni,
    od kąta ang_start (0..180°, łuk północny) zgodnie z ruchem wskazówek zegara przez prostą
    wschodnią do ang_end (-180..0°, łuk południowy). Proste są dzielone co straight_step metrów —
    jeden quad na całą prostą dawał 89-metrowe trójkąty, na których kapsuła gracza się zacinała.
    close_west dokłada punkty prostej zachodniej (pełna pętla).
    """
    cy = STRAIGHT_L / 2.0
    pts = []

    def arc(a0, a1, c):
        n = max(1, math.ceil(abs(a1 - a0) / arc_step_deg))
        for i in range(n + 1):
            a = math.radians(a0 + (a1 - a0) * i / n)
            pts.append((r * math.cos(a), c + r * math.sin(a), math.cos(a), math.sin(a)))

    def straight(x, y0, y1, nx):
        n = max(1, math.ceil(abs(y1 - y0) / straight_step))
        for i in range(1, n):
            pts.append((x, y0 + (y1 - y0) * i / n, nx, 0.0))

    arc(ang_start, 0.0, cy)
    straight(r, cy, -cy, 1.0)
    arc(0.0, ang_end, -cy)
    if close_west:
        straight(-r, -cy, cy, -1.0)
    return pts

def obox(bm, center, size, yaw=0.0, pitch=0.0):
    """Prostopadłościan o wymiarach size=(dx, dy, dz), obrócony o yaw (wokół Z) i pitch (wokół lokalnego Y)."""
    m = (mathutils.Matrix.Translation(center) @ mathutils.Matrix.Rotation(yaw, 4, 'Z')
         @ mathutils.Matrix.Rotation(pitch, 4, 'Y') @ mathutils.Matrix.Diagonal((*size, 1.0)))
    return bmesh.ops.create_cube(bm, size=1.0, matrix=m)


def finish_mesh(col, bm, name, mats_list):
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    for m in mats_list:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    return obj


def flat(name, color, roughness):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs['Base Color'].default_value = (*color, 1.0)
    bsdf.inputs['Roughness'].default_value = roughness
    return mat


def cap_end(bm, ring, neighbour):
    """Pionowa ściana końcowa wału: zamyka profil ring; neighbour — sąsiedni pierścień (kierunek do wnętrza)."""
    center = lambda r: sum((v.co for v in r), mathutils.Vector()) / len(r)
    face = bm.faces.new(ring)
    bm.normal_update()
    if face.normal.dot(center(neighbour) - center(ring)) > 0:
        face.normal_flip()


def terrace(bm, path, profile, skip=None):
    """
    Wał ze stopniami wzdłuż obrysu: ściany stopni i tylna skarpa, na końcach ściany zamykające przekrój.
    skip(p, q): prawda dla przęseł do pominięcia (przejścia, tunele). Obrys zamknięty (pierwszy punkt = ostatni)
    nie dostaje ścian końcowych.
    """
    rings = []
    for px, py, nx, ny in path:
        pts = [(px + nx * profile.front_walk, py + ny * profile.front_walk, -0.05)]
        for s in range(profile.steps):
            d, z = profile.row(s)
            pts += [(px + nx * d, py + ny * d, z), (px + nx * (d + profile.step_d), py + ny * (d + profile.step_d), z)]
        d_back = profile.front_walk + profile.depth + profile.back_run        # stopa tylnej skarpy
        pts.append((px + nx * d_back, py + ny * d_back, 0.0))
        rings.append([bm.verts.new(p) for p in pts])
    for (p, a), (q, b) in zip(zip(path, rings), zip(path[1:], rings[1:])):
        if skip and skip(p, q):
            continue
        for j in range(len(a) - 1):
            bm.faces.new([a[j], b[j], b[j + 1], a[j + 1]])
    if math.dist(path[0][:2], path[-1][:2]) > 1e-6:
        cap_end(bm, rings[0], rings[1])
        cap_end(bm, rings[-1], rings[-2])


def fence_panel(bm, uv, corners, flip):
    """corners: (x, y, z, u, v) w kolejności obiegu; flip odwraca lico. u w metrach / 2.5 m przęsła."""
    if flip:
        corners = corners[::-1]
    face = bm.faces.new([bm.verts.new(c[:3]) for c in corners])
    for loop, c in zip(face.loops, corners):
        loop[uv].uv = (c[3] / 2.5, c[4])


def fence_along(bm, uv, path, height, skip=None):
    """Ogrodzenie na gruncie wzdłuż obrysu: dwie ściany 4 cm od siebie (kolizje w three.js są jednostronne)."""
    for off, flip in [(0.02, False), (0.06, True)]:
        dist = 0.0
        for p, q in zip(path, path[1:]):
            (x0, y0, nx0, ny0), (x1, y1, nx1, ny1) = p, q
            seg = math.hypot(x1 - x0, y1 - y0)
            if skip and skip(p, q):
                continue
            a0 = (x0 + nx0 * off, y0 + ny0 * off)
            a1 = (x1 + nx1 * off, y1 + ny1 * off)
            fence_panel(bm, uv, [(*a0, 0.0, dist, 0.0), (*a1, 0.0, dist + seg, 0.0),
                                 (*a1, height, dist + seg, 1.0), (*a0, height, dist, 1.0)], flip)
            dist += seg


def build_pitch(col, mats):
    """Płyta murawy 112 × 74 m (boisko 105 × 68 m z pasami bocznymi); w Unity shader Pitch po nazwie Murawa_Boisko."""
    # Płyta murawy z pasami bocznymi (112m x 74m)
    bm_pitch = bmesh.new()
    bmesh.ops.create_grid(bm_pitch, x_segments=1, y_segments=1, size=1.0)
    # create_grid(size=1) daje wierzchołki ±1, więc skala to POŁOWA wymiaru (wcześniej płyta miała 148 x 224 m
    # i przykrywała plac pod trybunami)
    bmesh.ops.scale(bm_pitch, vec=(37.0, 56.0, 1.0), verts=bm_pitch.verts)
    
    # Warstwa współrzędnych UV dla murawy
    uv_layer = bm_pitch.loops.layers.uv.verify()
    for face in bm_pitch.faces:
        for loop in face.loops:
            u = (loop.vert.co.x + 37.0) / 74.0
            v = (loop.vert.co.y + 56.0) / 112.0
            loop[uv_layer].uv = (u, v)

    mesh_pitch = bpy.data.meshes.new("Murawa_Boisko_Mesh")
    bm_pitch.normal_update()
    bm_pitch.to_mesh(mesh_pitch)
    bm_pitch.free()
    
    obj_pitch = bpy.data.objects.new("Murawa_Boisko", mesh_pitch)
    if mats and 'grass' in mats:
        obj_pitch.data.materials.append(mats['grass'])
    col.objects.link(obj_pitch)
    return obj_pitch


def build_pitch_lines(col, mats):
    """Tworzy kredowe linie boiska piłkarskiego 105 x 68 m (zgodne z przepisami FIFA/PZPN)."""
    bm = bmesh.new()
    LW = 0.12 # szerokość linii 12 cm
    Z_LINE = 0.025 # 2.5 cm nad murawą
    
    def add_line_segment(p1, p2):
        dx = p2[0] - p1[0]
        dy = p2[1] - p1[1]
        length = math.hypot(dx, dy)
        if length < 1e-4:
            return
        nx = -dy / length * (LW / 2.0)
        ny =  dx / length * (LW / 2.0)
        v0 = bm.verts.new((p1[0] - nx, p1[1] - ny, Z_LINE))
        v1 = bm.verts.new((p1[0] + nx, p1[1] + ny, Z_LINE))
        v2 = bm.verts.new((p2[0] + nx, p2[1] + ny, Z_LINE))
        v3 = bm.verts.new((p2[0] - nx, p2[1] - ny, Z_LINE))
        bm.faces.new([v0, v3, v2, v1])      # normalna w górę (glTF i tak rysuje obie strony, FBX w Unity — nie)
        
    def add_circle_ring(cx, cy, radius, num_segs=48, start_ang=0.0, end_ang=2.0*math.pi):
        d_ang = (end_ang - start_ang) / num_segs
        pts_in = []
        pts_out = []
        for i in range(num_segs + 1):
            ang = start_ang + i * d_ang
            ca = math.cos(ang)
            sa = math.sin(ang)
            pts_in.append(bm.verts.new((cx + (radius - LW/2.0) * ca, cy + (radius - LW/2.0) * sa, Z_LINE)))
            pts_out.append(bm.verts.new((cx + (radius + LW/2.0) * ca, cy + (radius + LW/2.0) * sa, Z_LINE)))
        for i in range(num_segs):
            bm.faces.new([pts_in[i], pts_out[i], pts_out[i+1], pts_in[i+1]])

    def add_spot(cx, cy, r=0.18, num_segs=16):
        v_center = bm.verts.new((cx, cy, Z_LINE))
        rim = []
        for i in range(num_segs):
            ang = 2.0 * math.pi * (i / num_segs)
            rim.append(bm.verts.new((cx + r * math.cos(ang), cy + r * math.sin(ang), Z_LINE)))
        for i in range(num_segs):
            bm.faces.new([v_center, rim[i], rim[(i+1)%num_segs]])

    # 1. Linie obwodowe (105 x 68 m)
    add_line_segment((-34.0, -52.5), ( 34.0, -52.5)) # południowa linia bramkowa
    add_line_segment((-34.0,  52.5), ( 34.0,  52.5)) # północna linia bramkowa
    add_line_segment((-34.0, -52.5), (-34.0,  52.5)) # zachodnia linia boczna
    add_line_segment(( 34.0, -52.5), ( 34.0,  52.5)) # wschodnia linia boczna

    # 2. Linia środkowa i koło środkowe (R = 9.15 m)
    add_line_segment((-34.0, 0.0), (34.0, 0.0))
    add_circle_ring(0.0, 0.0, 9.15, num_segs=64)
    add_spot(0.0, 0.0)

    # 3. Pola karne (16.5 m od linii i 16.5 m od słupków: X od -20.16 do +20.16)
    for sign_y in [-1, 1]:
        gy = sign_y * 52.5
        fy = sign_y * 36.0 # 52.5 - 16.5 = 36.0
        add_line_segment((-20.16, gy), (-20.16, fy))
        add_line_segment(( 20.16, gy), ( 20.16, fy))
        add_line_segment((-20.16, fy), ( 20.16, fy))
        
        # Pole bramkowe (5.5 m od linii i 5.5 m od słupków: X od -9.16 do +9.16)
        by = sign_y * 47.0 # 52.5 - 5.5 = 47.0
        add_line_segment((-9.16, gy), (-9.16, by))
        add_line_segment(( 9.16, gy), ( 9.16, by))
        add_line_segment((-9.16, by), ( 9.16, by))

        # Punkt karny (11.0 m od linii bramkowej)
        py = sign_y * 41.5
        add_spot(0.0, py)

        # Łuk pola karnego (R = 9.15 m wokół punktu karnego na zewnątrz pola)
        alpha = math.acos(5.5 / 9.15)
        if sign_y < 0:
            add_circle_ring(0.0, py, 9.15, num_segs=24, start_ang=math.pi/2.0 - alpha, end_ang=math.pi/2.0 + alpha)
        else:
            add_circle_ring(0.0, py, 9.15, num_segs=24, start_ang=-math.pi/2.0 - alpha, end_ang=-math.pi/2.0 + alpha)

    # 4. Łuki narożne (R = 1.0 m w 4 narożnikach)
    add_circle_ring(-34.0, -52.5, 1.0, num_segs=12, start_ang=0.0, end_ang=math.pi/2.0)
    add_circle_ring( 34.0, -52.5, 1.0, num_segs=12, start_ang=math.pi/2.0, end_ang=math.pi)
    add_circle_ring( 34.0,  52.5, 1.0, num_segs=12, start_ang=math.pi, end_ang=1.5*math.pi)
    add_circle_ring(-34.0,  52.5, 1.0, num_segs=12, start_ang=1.5*math.pi, end_ang=2.0*math.pi)

    mesh_lines = bpy.data.meshes.new("Linie_Boiska_Mesh")
    bm.normal_update()
    bm.to_mesh(mesh_lines)
    bm.free()

    obj_lines = bpy.data.objects.new("Linie_Boiska", mesh_lines)
    if mats and 'pitch_lines' in mats:
        obj_lines.data.materials.append(mats['pitch_lines'])
    col.objects.link(obj_lines)
    return obj_lines


def add_cylinder(bm, p1, p2, radius=0.06, segments=12):
    v1 = mathutils.Vector(p1)
    v2 = mathutils.Vector(p2)
    diff = v2 - v1
    length = diff.length
    if length < 1e-4:
        return
    center = (v1 + v2) / 2.0
    res = bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=radius, radius2=radius, depth=length)
    dir_vec = diff.normalized()
    z_axis = mathutils.Vector((0, 0, 1))
    rot_quat = z_axis.rotation_difference(dir_vec)
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=rot_quat.to_matrix(), verts=res['verts'])
    bmesh.ops.translate(bm, vec=center, verts=res['verts'])


def build_goals(col, mats):
    """Bramki piłkarskie (białe ramy, siatki w pasy biało-czerwono-białe). Ławki rezerwowych: build_grandstand.py."""
    POST_R = 0.06
    PIPE_R = 0.035
    mat_frame = mats.get('goal_white', mats.get('fascia'))
    mat_net = mats.get('goal_net', mats.get('fascia'))

    for sign_y in [-1, 1]:
        goal_y = sign_y * 52.5

        # 1. Biała rama bramki (słupki, poprzeczka, tylne odciągi i rama dolna)
        bm_frame = bmesh.new()
        # Słupki pionowe
        add_cylinder(bm_frame, (-3.66, goal_y, 0.0), (-3.66, goal_y, 2.44), radius=POST_R, segments=12)
        add_cylinder(bm_frame, ( 3.66, goal_y, 0.0), ( 3.66, goal_y, 2.44), radius=POST_R, segments=12)
        # Poprzeczka
        add_cylinder(bm_frame, (-3.66 - POST_R, goal_y, 2.44), (3.66 + POST_R, goal_y, 2.44), radius=POST_R, segments=12)
        # Górne rury poziome do tyłu (głębokość dachu siatki 1.0 m)
        add_cylinder(bm_frame, (-3.66, goal_y, 2.44), (-3.66, goal_y + sign_y * 1.0, 2.44), radius=PIPE_R, segments=8)
        add_cylinder(bm_frame, ( 3.66, goal_y, 2.44), ( 3.66, goal_y + sign_y * 1.0, 2.44), radius=PIPE_R, segments=8)
        add_cylinder(bm_frame, (-3.66, goal_y + sign_y * 1.0, 2.44), (3.66, goal_y + sign_y * 1.0, 2.44), radius=PIPE_R, segments=8)
        # Tylne ukośne odciągi do podłoża (głębokość przy ziemi 2.0 m)
        add_cylinder(bm_frame, (-3.66, goal_y + sign_y * 2.0, 0.03), (-3.66, goal_y + sign_y * 1.0, 2.44), radius=PIPE_R, segments=8)
        add_cylinder(bm_frame, ( 3.66, goal_y + sign_y * 2.0, 0.03), ( 3.66, goal_y + sign_y * 1.0, 2.44), radius=PIPE_R, segments=8)
        # Przyziemna rama stabilizująca
        add_cylinder(bm_frame, (-3.66, goal_y, 0.03), (-3.66, goal_y + sign_y * 2.0, 0.03), radius=PIPE_R, segments=8)
        add_cylinder(bm_frame, ( 3.66, goal_y, 0.03), ( 3.66, goal_y + sign_y * 2.0, 0.03), radius=PIPE_R, segments=8)
        add_cylinder(bm_frame, (-3.66, goal_y + sign_y * 2.0, 0.03), (3.66, goal_y + sign_y * 2.0, 0.03), radius=PIPE_R, segments=8)

        mesh_frame = bpy.data.meshes.new(f"Bramka_{'N' if sign_y > 0 else 'S'}_Rama_Mesh")
        bm_frame.normal_update()
        bm_frame.to_mesh(mesh_frame)
        bm_frame.free()

        obj_frame = bpy.data.objects.new(f"Bramka_{'N' if sign_y > 0 else 'S'}_Rama", mesh_frame)
        if mat_frame:
            obj_frame.data.materials.append(mat_frame)
        col.objects.link(obj_frame)

        # 2. Siatka bramki w pasy biało-czerwono-białe (ŁKS / Ajax)
        bm_net = bmesh.new()
        uv_layer = bm_net.loops.layers.uv.verify()

        # Profil siatki: dach (od poprzeczki do tyłu) i opadający tył
        profile = [
            (0.0, 2.44, 1.0),
            (sign_y * 1.0, 2.44, 0.72),
            (sign_y * 1.5, 1.22, 0.36),
            (sign_y * 2.0, 0.0, 0.0)
        ]

        # Podział szerokości na 6 segmentów (pas lewy biały, pas środkowy czerwony, pas prawy biały)
        N_X = 6
        x_steps = [-3.66 + i * (7.32 / N_X) for i in range(N_X + 1)]

        grid = []
        for p_idx, (y_off, z_h, v_val) in enumerate(profile):
            row = []
            py = goal_y + y_off
            for i, x_val in enumerate(x_steps):
                v = bm_net.verts.new((x_val, py, z_h))
                row.append((v, x_val, v_val))
            grid.append(row)

        # Tworzenie czworokątów dachu i ściany tylnej z mapowaniem UV
        for j in range(len(profile) - 1):
            for i in range(N_X):
                v00, x0, v_top = grid[j][i]
                v10, x1, _     = grid[j][i+1]
                v11, _,  v_bot = grid[j+1][i+1]
                v01, _,  _     = grid[j+1][i]

                # Widok od strony boiska w stronę bramki:
                # Bramka północna (+Y): lewa strona to -X, prawa to +X
                # Bramka południowa (-Y): lewa strona to +X, prawa to -X
                if sign_y > 0:
                    u0 = (x0 + 3.66) / 7.32
                    u1 = (x1 + 3.66) / 7.32
                    face = bm_net.faces.new([v00, v10, v11, v01])
                    for loop in face.loops:
                        if loop.vert == v00:
                            loop[uv_layer].uv = (u0, v_top)
                        elif loop.vert == v10:
                            loop[uv_layer].uv = (u1, v_top)
                        elif loop.vert == v11:
                            loop[uv_layer].uv = (u1, v_bot)
                        elif loop.vert == v01:
                            loop[uv_layer].uv = (u0, v_bot)
                else:
                    u0 = (3.66 - x0) / 7.32
                    u1 = (3.66 - x1) / 7.32
                    face = bm_net.faces.new([v00, v01, v11, v10])
                    for loop in face.loops:
                        if loop.vert == v00:
                            loop[uv_layer].uv = (u0, v_top)
                        elif loop.vert == v01:
                            loop[uv_layer].uv = (u0, v_bot)
                        elif loop.vert == v11:
                            loop[uv_layer].uv = (u1, v_bot)
                        elif loop.vert == v10:
                            loop[uv_layer].uv = (u1, v_top)

        # Boki siatki (oba białe, zmapowane do białego pasa siatki w U in [0.05, 0.33])
        for side_x in [-3.66, 3.66]:
            col_idx = 0 if side_x < 0 else N_X
            vs_fb = bm_net.verts.new((side_x, goal_y, 0.0))
            vs_ft = grid[0][col_idx][0]
            vs_bt = grid[1][col_idx][0]
            vs_bm = grid[2][col_idx][0]
            vs_bb = grid[3][col_idx][0]
            vs_g_mid = bm_net.verts.new((side_x, goal_y + sign_y * 1.0, 0.0))

            f_side1 = bm_net.faces.new([vs_fb, vs_ft, vs_bt, vs_g_mid])
            for l in f_side1.loops:
                if l.vert == vs_fb:
                    l[uv_layer].uv = (0.05, 0.0)
                elif l.vert == vs_ft:
                    l[uv_layer].uv = (0.05, 1.0)
                elif l.vert == vs_bt:
                    l[uv_layer].uv = (0.20, 1.0)
                elif l.vert == vs_g_mid:
                    l[uv_layer].uv = (0.20, 0.0)

            vs_g_slope = bm_net.verts.new((side_x, goal_y + sign_y * 1.5, 0.0))
            f_side2 = bm_net.faces.new([vs_g_mid, vs_bt, vs_bm, vs_g_slope])
            for l in f_side2.loops:
                if l.vert == vs_g_mid:
                    l[uv_layer].uv = (0.20, 0.0)
                elif l.vert == vs_bt:
                    l[uv_layer].uv = (0.20, 1.0)
                elif l.vert == vs_bm:
                    l[uv_layer].uv = (0.28, 0.5)
                elif l.vert == vs_g_slope:
                    l[uv_layer].uv = (0.28, 0.0)

            f_side3 = bm_net.faces.new([vs_g_slope, vs_bm, vs_bb])
            for l in f_side3.loops:
                if l.vert == vs_g_slope:
                    l[uv_layer].uv = (0.28, 0.0)
                elif l.vert == vs_bm:
                    l[uv_layer].uv = (0.28, 0.5)
                elif l.vert == vs_bb:
                    l[uv_layer].uv = (0.33, 0.0)

        mesh_net = bpy.data.meshes.new(f"Bramka_{'N' if sign_y > 0 else 'S'}_Siatka_Mesh")
        bm_net.normal_update()
        bm_net.to_mesh(mesh_net)
        bm_net.free()

        obj_net = bpy.data.objects.new(f"Bramka_{'N' if sign_y > 0 else 'S'}_Siatka", mesh_net)
        if mat_net:
            obj_net.data.materials.append(mat_net)
        col.objects.link(obj_net)
        obj_net.parent = obj_frame


def prepare_meshes_for_export():
    """
    Ostatni przebieg przed eksportem GLB:
    - usuwa zdegenerowane trójkąty (zerowa normalna psuje kolizje Octree w Three.js),
    - nadaje UV metodą box projection w przestrzeni świata siatkom bez UV — bez tego
      tekstury PBR (beton, blacha) próbkowały jeden teksel, a exporter zapisywał texCoord: -1.
    """
    bpy.context.view_layer.update()
    done = set()
    for obj in bpy.context.scene.objects:
        # siatki współdzielone (drzewa) przetwarzamy raz
        if obj.type != 'MESH' or obj.data.name in done:
            continue
        done.add(obj.data.name)
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-5)

        if not obj.data.uv_layers:
            uv = bm.loops.layers.uv.new("UVMap")
            mw = obj.matrix_world
            rot = mw.to_3x3()
            for face in bm.faces:
                n = rot @ face.normal
                ax = max(range(3), key=lambda k: abs(n[k]))
                a, b = [(1, 2), (0, 2), (0, 1)][ax]
                for loop in face.loops:
                    co = mw @ loop.vert.co
                    loop[uv].uv = (co[a] / UV_METERS_PER_UNIT, co[b] / UV_METERS_PER_UNIT)

        bm.to_mesh(obj.data)
        bm.free()


def join_seat_groups():
    """
    Krzesełka (build_seats.place_seats) to tysiące obiektów ze wspólną siatką: GLB zapisuje je jako instancje GPU,
    FBX dałby tysiące obiektów w Unity. Łączymy każdą grupę (Empty z dziećmi Krzeselka_*) w jedną siatkę.
    """
    groups = [o for o in bpy.data.objects if o.type == 'EMPTY' and o.name.startswith("Krzeselka_")]
    for root in groups:
        seats = [c for c in root.children if c.type == 'MESH']
        if not seats:
            continue
        # (siatka wspólna: join wymaga własnej kopii w obiekcie docelowym)
        seats[0].data = seats[0].data.copy()
        with bpy.context.temp_override(active_object=seats[0], object=seats[0],
                                       selected_objects=seats, selected_editable_objects=seats):
            bpy.ops.object.join()
        seats[0].name = root.name + "_Polaczone"
        print(f"Krzesełka {root.name}: {len(seats)} połączone, {len(seats[0].data.polygons)} ścian")
