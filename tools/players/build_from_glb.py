# Piłkarz ŁKS 1997/98 z gotowego modelu z rigiem (profile w PROFILES, wybór: PLAYER_MODEL): odchudzony, strój
# przemalowany — wzór koszulki (kit_textures.py, rzut przód/tył) przeniesiony na UV koszulki przez punkt 3D każdego
# texela w pozie odniesienia, czerwone spodenki, czarne buty, białe getry — i klipy Mixamo przeniesione na kości modelu
# względem pozy odniesienia: R = R_src · R_src_rest⁻¹ · R_dst_ref, gdzie poza odniesienia ma kończyny obrócone
# (swing) tak, by wskazywały jak w T-pozie Mixamo; biodra z klipu, stopy na z = 0.
#   PLAYER_MODEL=man|cr blender -b -P tools/players/build_from_glb.py      (przez tools/players/build.sh)
# Wejście: build/players/src/<model>.glb, build/players/koszulka*.png, build/mixamo/*.fbx. Wyjście w
# build/players/<profil>/: pilkarz.raw.glb, pilkarze.json (materiały, prędkości biegów), numery/, podglad.png
import glob
import json
import math
import os
import re
import shutil
import sys

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "../.."))
OUT = os.path.join(ROOT, "build/players")
sys.path.append(HERE)
from kit_textures import KIT_HALF, KIT_Z0, KIT_Z1, KITS, NECK  # noqa: E402

KIT_HW = 0.17                       # pół klatki, dla którego narysowano wzór
# biegi w miejscu (prędkość do pilkarze.json, ruch korzenia w grze); jednorazowe z przesunięciem (strzał w biegu,
# wślizg, upadki, parady, wyrzut z autu) też w miejscu: korzeń przesuwa gra
IN_PLACE = {"MediumRun", "JogForward", "Dribble", "Walk", "Sprint", "StrafeL", "StrafeR", "JogBack",
            "ShotRun", "SlideTackle", "FallTackle", "Trip", "ShotPower", "ThrowIn", "GkDropKick",
            "GkDiveLeft", "GkDiveRight", "GkCatchLow"}

# kości Mixamo → Character Creator i ValveBiped (nazwy bez prefiksów i sufiksów numerów z glTF)
MAP_CC = {"Hips": "Hip", "Spine": "Waist", "Spine1": "Spine01", "Spine2": "Spine02", "Neck": "NeckTwist01", "Head": "Head"}
MAP_VALVE = {"Hips": "Pelvis", "Spine": "Spine", "Spine1": "Spine1", "Spine2": "Spine2", "Neck": "Neck1", "Head": "Head1"}
for s_, x in (("Left", "L"), ("Right", "R")):
    MAP_CC.update({f"{s_}Shoulder": f"{x}_Clavicle", f"{s_}Arm": f"{x}_Upperarm", f"{s_}ForeArm": f"{x}_Forearm",
                   f"{s_}Hand": f"{x}_Hand", f"{s_}UpLeg": f"{x}_Thigh", f"{s_}Leg": f"{x}_Calf", f"{s_}Foot": f"{x}_Foot",
                   f"{s_}ToeBase": f"{x}_ToeBase"})
    MAP_VALVE.update({f"{s_}Shoulder": f"{x}_Clavicle", f"{s_}Arm": f"{x}_UpperArm", f"{s_}ForeArm": f"{x}_Forearm",
                      f"{s_}Hand": f"{x}_Hand", f"{s_}UpLeg": f"{x}_Thigh", f"{s_}Leg": f"{x}_Calf", f"{s_}Foot": f"{x}_Foot",
                      f"{s_}ToeBase": f"{x}_Toe0"})
    for k, f in enumerate(("Thumb", "Index", "Middle", "Ring", "Pinky")):
        for j in (1, 2, 3):
            MAP_CC[f"{s_}Hand{f}{j}"] = f"{x}_{'Mid' if f == 'Middle' else f}{j}"
            MAP_VALVE[f"{s_}Hand{f}{j}"] = f"{x}_Finger{k}" + ("" if j == 1 else str(j - 1))
# kończyny, których kierunek w pozie odniesienia wyrównujemy do T-pozy Mixamo (kość → jej dziecko)
SWING = {f"{s_}{a}": f"{s_}{b}" for s_ in ("Left", "Right")
         for a, b in (("Shoulder", "Arm"), ("Arm", "ForeArm"), ("ForeArm", "Hand"), ("UpLeg", "Leg"), ("Leg", "Foot"))}

PROFILES = {
    # „Man Player” (RiverofCreative, Sketchfab, CC BY 4.0): rig Character Creator w T-pozie spoczynkowej
    "man": dict(file="man_player.glb", scale=None, rest_pose=True,
                bone=lambda n: re.sub(r"_\d+$", "", n).removeprefix("CC_Base_"), map=MAP_CC,
                drop=("Std_Tongue", "Std_Upper_Teeth", "Std_Lower_Teeth", "Std_Eyelash"),
                decimate={"embed_hair_male": 3200, "Std_Skin_Arm": 3600, "Std_Skin_Head": 3400, "Boots": 1400,
                          "T_shirt": 2400},
                shirt="T_shirt", shorts="Classic_Shorts", hair="embed_hair_male", boots="Boots", socks=None, leg="Std_Skin_Leg",
                head="Std_Skin_Head", eye="Std_Eye_R", trim_boots=True, folds=True),
    # model z gry (ValveBiped, cale): poza spoczynkowa leży, stoi dopiero poza z węzłów glTF — ona jest odniesieniem
    "cr": dict(file="3d_rigged_cristiano_ronaldo_al_nassr.glb", scale=0.0254, rest_pose=False,
               bone=lambda n: re.sub(r"_\d+$", "", n).removeprefix("ValveBiped_Bip01_"), map=MAP_VALVE, drop=(),
               decimate={"texture_3": 4000, "texture_2": 2600, "texture_1": 3200, "texture_9": 1600},
               shirt="texture_6", shorts="texture_7", hair="texture_2", boots="texture_9", socks="texture_8", leg=None,
               head="texture_1", eye="texture_5", trim_boots=False, folds=False),
}
PROFILE = os.environ.get("PLAYER_MODEL", "man")
P = PROFILES[PROFILE]
# Port Unity (../estadio-unity, tools/import-players.sh): dodatkowe klipy Mixamo spoza gry webowej (cieszynki)
# z MIXAMO_EXTRA (katalog), ich biegi w miejscu z MIXAMO_EXTRA_IN_PLACE (lista po przecinku), wynik w PLAYERS_OUT
# zamiast build/players/<profil>. Bez tych zmiennych wynik dla weba jest taki sam jak dotąd.
OUTP = os.environ.get("PLAYERS_OUT") or os.path.join(OUT, PROFILE)
MIXAMO_EXTRA = os.environ.get("MIXAMO_EXTRA", "")
IN_PLACE |= {n for n in os.environ.get("MIXAMO_EXTRA_IN_PLACE", "").split(",") if n}


# ---------------------------------------------------------------------------------------------------- model

def load():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT, "src", P["file"]))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    if arm.animation_data:
        arm.animation_data.action = None
        for t in list(arm.animation_data.nla_tracks):
            arm.animation_data.nla_tracks.remove(t)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    if P["rest_pose"]:
        for b in arm.pose.bones:
            b.matrix_basis.identity()
    if P["scale"]:
        root = arm
        while root.parent:
            root = root.parent
        root.scale = tuple(x * P["scale"] for x in root.scale)
    for o in list(bpy.data.objects):
        if o.type == "MESH" and (not o.data.materials or o.data.materials[0] is None
                                 or o.data.materials[0].name in P["drop"]):
            bpy.data.objects.remove(o)
    bpy.context.view_layer.update()
    return arm


def meshes():
    return {o.data.materials[0].name: o for o in bpy.data.objects if o.type == "MESH"}


def trim_boots(o, zcut):
    """ściany cholewki nad `zcut` (T-poza, świat) usunięte"""
    import bmesh
    W = rest_positions(o)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.verts.ensure_lookup_table()
    gone = [f for f in bm.faces if all(W[v.index].z > zcut for v in f.verts)]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bm.to_mesh(o.data)
    bm.free()
    print(f"[players] buty: {len(gone)} ścian cholewki nad {zcut:.2f} m usunięte")


def tri_count(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def decimate(o, tris):
    cur = tri_count(o)
    if cur <= tris:
        return
    m = o.modifiers.new("Decimate", "DECIMATE")
    m.ratio = tris / cur
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_move_to_index(modifier="Decimate", index=0)
    bpy.ops.object.modifier_apply(modifier="Decimate")


# ---------------------------------------------------------------------------------------------------- tekstury

def image_of(mat, slot="Base Color"):
    b = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    n = b.inputs[slot].links[0].from_node
    while n.type != "TEX_IMAGE":
        n = n.inputs[0].links[0].from_node
    return n


def pixels(img):
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)


def save_png(arr, path):
    h, w = arr.shape[:2]
    img = bpy.data.images.new(os.path.basename(path), w, h)
    img.pixels.foreach_set(np.ascontiguousarray(arr, np.float32).ravel())
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()


def set_image(node, arr, name):
    h, w = arr.shape[:2]
    img = bpy.data.images.new(name, w, h)
    img.pixels.foreach_set(np.ascontiguousarray(arr, np.float32).ravel())
    img.pack()
    node.image = img


def srgb2lin(c):
    c = np.asarray(c, np.float32) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def shade(arr):
    """cieniowanie fałd z oryginału: luminancja względem mediany, przycięta"""
    lum = arr[..., 0] * 0.3 + arr[..., 1] * 0.59 + arr[..., 2] * 0.11
    return np.clip(lum / max(1e-4, float(np.median(lum))), 0.6, 1.25)[..., None]


def recolored(src, rgb, flat=False):
    """obraz `src` w kolorze `rgb`; cieniowanie (fałdy, szwy) z luminancji oryginału, chyba że `flat`"""
    out = src.copy()
    out[..., :3] = srgb2lin(rgb) * (1.0 if flat else shade(src[..., :3]))
    out[..., 3] = 1
    return out


def recolor(mat, rgb, flat=False):
    node = image_of(mat)
    set_image(node, recolored(pixels(node.image), rgb, flat), mat.name + "_kolor")


def rest_positions(o):
    """wierzchołki w T-pozie w przestrzeni świata (siatka po modyfikatorze armatury; surowe co są w przestrzeni bind)"""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = o.evaluated_get(dg)
    me = ev.to_mesh()
    mw = o.matrix_world
    co = [mw @ v.co for v in me.vertices]
    ev.to_mesh_clear()
    return co


def rasterize(o, size, fn):
    """
    dla każdego texela UV obiektu: fn(pozycja świata w T-pozie, normalna ściany) → kolor RGB (liniowy);
    zwraca (obraz h×w×3, maska pokrycia)
    """
    me = o.data
    me.calc_loop_triangles()
    W = rest_positions(o)
    uv = me.uv_layers[0].data
    img = np.zeros((size, size, 3), np.float32)
    mask = np.zeros((size, size), bool)
    for t in me.loop_triangles:
        P = [W[i] for i in t.vertices]
        n = (P[1] - P[0]).cross(P[2] - P[0]).normalized()
        U = np.array([uv[li].uv[:] for li in t.loops]) * size
        x0, y0 = np.floor(U.min(0)).astype(int)
        x1, y1 = np.ceil(U.max(0)).astype(int)
        x0, y0 = max(x0, 0), max(y0, 0)
        x1, y1 = min(x1, size - 1), min(y1, size - 1)
        if x1 < x0 or y1 < y0:
            continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        (ax, ay), (bx, by), (cx, cy) = U
        d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(d) < 1e-9:
            continue
        l1 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / d
        l2 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / d
        l3 = 1 - l1 - l2
        inside = (l1 >= -0.01) & (l2 >= -0.01) & (l3 >= -0.01)
        if not inside.any():
            continue
        Pn = np.array([p[:] for p in P])
        pos = l1[inside, None] * Pn[0] + l2[inside, None] * Pn[1] + l3[inside, None] * Pn[2]
        img[ys[inside].astype(int), xs[inside].astype(int)] = fn(pos, np.array(n[:]))
        mask[ys[inside].astype(int), xs[inside].astype(int)] = True
    return img, mask


def dilate(img, mask, n=6):
    """kolory wypełnione kilka texeli poza wyspy UV (bez szwów przy filtrowaniu)"""
    for _ in range(n):
        grow = ~mask & (np.roll(mask, 1, 0) | np.roll(mask, -1, 0) | np.roll(mask, 1, 1) | np.roll(mask, -1, 1))
        if not grow.any():
            break
        acc = np.zeros_like(img)
        cnt = np.zeros(mask.shape, np.float32)
        for ax, sh in ((0, 1), (0, -1), (1, 1), (1, -1)):
            m = np.roll(mask, sh, ax)
            acc += np.where(m[..., None], np.roll(img, sh, ax), 0)
            cnt += m
        img[grow] = acc[grow] / cnt[grow][:, None]
        mask = mask | grow
    return img


def shirt_texture(o, front_sign, kit, verbose=False):
    """wzór koszulki z kit_textures.py na UV tego modelu"""
    co = np.array([p[:] for p in rest_positions(o)])
    hem, top = co[:, 2].min(), co[:, 2].max()
    # (szerokość w pasie, poniżej rękawów — przy opuszczonych rękach na wysokości klatki łapały się rękawy; klatka
    #  jest o ok. 6 % szersza)
    torso = co[np.abs(co[:, 2] - (hem + 0.35 * (top - hem))) < 0.02]
    hw = 1.06 * np.percentile(np.abs(torso[:, 0][np.abs(torso[:, 0]) < 0.3]), 98)
    neck = top - 0.035
    sx, sz = KIT_HW / hw, NECK / (neck - hem)
    kh, kw = kit.shape[:2]
    if verbose:
        print(f"[players] koszulka: pół tułowia {hw:.3f} m, dół {hem:.3f}, szyja {neck:.3f}")

    def fn(pos, n):
        back = (n[1] * front_sign) < 0
        sleeve = np.abs(pos[:, 0]) > hw + 0.03
        X = np.where(back, pos[:, 0] * front_sign, -pos[:, 0] * front_sign) * sx
        Z = (pos[:, 2] - hem) * sz
        X = np.where(sleeve, 0.0, X)
        Z = np.where(sleeve, KIT_Z0 * 0.5, Z)
        u = (np.clip(X, -KIT_HALF, KIT_HALF) + KIT_HALF) / (2 * KIT_HALF) * 0.5 + (0.5 if back else 0.0)
        v = (KIT_Z1 - np.clip(Z, KIT_Z0, KIT_Z1)) / (KIT_Z1 - KIT_Z0)
        px = np.clip((u * kw).astype(int), 0, kw - 1)
        py = np.clip((v * kh).astype(int), 0, kh - 1)
        return kit[py, px]

    return fn


def shirt_image(shirt, front_sign, png, size=1024, verbose=False):
    """wzór z pliku png (kit_textures.py) na UV koszulki"""
    kit = pixels(bpy.data.images.load(png))[::-1, :, :3]   # (Blender trzyma obraz od dołu)
    img, mask = rasterize(shirt, size, shirt_texture(shirt, front_sign, kit, verbose))
    return dilate(img, mask)


def opaque(mat):
    """alfa odpięta (oryginał podpinał ją do tekstury): glTF zapisze OPAQUE zamiast BLEND bez zapisu głębi"""
    b = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    for link in list(b.inputs["Alpha"].links):
        mat.node_tree.links.remove(link)
    b.inputs["Alpha"].default_value = 1.0


def textures(front_sign, floor):
    """
    stroje z kit_textures.KITS na UV tego modelu: domyślny w modelu (ŁKS, koszulka bez numeru), a dla każdego klubu
    tekstury do podmiany w grze w OUTP/kits/<klub>/: koszulki z numerami ze składu (src/squads.json), bramkarz, spodenki (pole, bramkarz),
    getry (osobny materiał albo skóra łydek z domalowanymi getrami)
    """
    ms = meshes()
    for role in ("shirt", "shorts", "boots", "socks", "leg"):
        if P[role] and P[role] in ms:
            opaque(ms[P[role]].data.materials[0])
    shirt = ms[P["shirt"]]
    node = image_of(shirt.data.materials[0])
    size = 1024
    if P["folds"]:
        # fałdy z oryginału (czerwony kanał czerwonej koszulki), w rozdzielczości nowej tekstury
        orig = pixels(node.image)[..., :3]
        o = np.repeat(np.repeat(orig[..., 0], size // orig.shape[0], 0), size // orig.shape[1], 1)
        s = np.clip(o / max(1e-4, float(np.median(o))), 0.72, 1.12)[..., None]
    else:
        s = 1.0
    alpha = np.ones((size, size, 1), np.float32)
    kits_dir = os.path.join(OUT, "kits")
    shirt_rgba = lambda png, verbose=False: np.concatenate(
        [shirt_image(shirt, front_sign, png, size, verbose) * s, alpha], -1)
    shorts_src = pixels(image_of(ms[P["shorts"]].data.materials[0]).image)
    flat = not P["folds"]
    socks_mat = ms[P["socks"]].data.materials[0] if P["socks"] else None
    socks_src = pixels(image_of(socks_mat).image) if socks_mat else None
    leg = ms[P["leg"]] if P["leg"] else None
    if leg is not None:
        lsrc = pixels(image_of(leg.data.materials[0]).image)
        top = floor + 0.47                                # getry do 0,47 m nad ziemią
        simg, smask = rasterize(leg, lsrc.shape[0], lambda pos, n: np.where((pos[:, 2] < top)[:, None], 1.0, -1.0))
        is_sock = (smask & (simg[..., 0] >= 0))[..., None]

    def socks_image(rgb):
        if socks_src is not None:
            return recolored(socks_src, rgb, flat=True)
        lo = lsrc.copy()
        lo[..., :3] = np.where(is_sock, srgb2lin(rgb) * np.clip(shade(lsrc[..., :3]), 0.85, 1.1), lsrc[..., :3])
        return lo

    stripe = []

    def striped(img, rgb):
        """pas wzdłuż zewnętrznego boku nogawek (shorts_stripe wariantów KITS_EXTRA): ściany zwrócone na zewnątrz"""
        if not stripe:
            o = ms[P["shorts"]]
            # pas 1,8 cm od najdalszego na zewnątrz punktu nogawki na tej wysokości (rzut T-pozy, co 1 cm)
            V = np.array([v[:] for v in rest_positions(o)])
            z0 = V[:, 2].min()
            bins = ((V[:, 2] - z0) / 0.01).astype(int)
            edge = np.full(bins.max() + 1, 0.0)
            np.maximum.at(edge, bins, np.abs(V[:, 0]))
            # (rzadkie wierzchołki: maksimum z sąsiednich ±3 cm, potem interpolacja; bez schodków na brzegu pasa)
            edge = np.max([np.roll(edge, k) for k in range(-3, 4)], 0)
            zc = z0 + (np.arange(len(edge)) + 0.5) * 0.01

            def fn(pos, n):
                e = np.interp(pos[:, 2], zc, edge)
                on = (np.abs(pos[:, 0]) > e - 0.018) & (np.sign(pos[:, 0]) == np.sign(n[0]))
                return np.where(on[:, None], 1.0, 0.0)
            side, m = rasterize(o, img.shape[0], fn)
            stripe.append(m & (side[..., 0] > 0.5))
        out = img.copy()
        out[stripe[0], :3] = srgb2lin(rgb) * shade(shorts_src[..., :3])[stripe[0]]
        return out

    for name, kit in KITS.items():
        src, dst = os.path.join(kits_dir, name), os.path.join(OUTP, "kits", name)
        shutil.rmtree(dst, ignore_errors=True)
        os.makedirs(dst, exist_ok=True)
        if name == "lks":
            # (domyślny strój w modelu)
            set_image(node, shirt_rgba(os.path.join(src, "koszulka.png"), True), "koszulka_lks")
            recolor(ms[P["shorts"]].data.materials[0], kit["shorts"], flat=flat)
            sock_node = image_of(socks_mat) if socks_mat else image_of(leg.data.materials[0])
            set_image(sock_node, socks_image(kit["socks"]), "getry_lks")
        for png in sorted(glob.glob(os.path.join(src, "koszulka_[0-9]*.png"))):
            save_png(shirt_rgba(png), os.path.join(dst, os.path.basename(png)))
        save_png(shirt_rgba(os.path.join(src, "koszulka_bramkarz.png")), os.path.join(dst, "koszulka_bramkarz.png"))
        shorts = recolored(shorts_src, kit["shorts"], flat)
        if kit.get("shorts_stripe"):
            shorts = striped(shorts, kit["shorts_stripe"])
        save_png(shorts, os.path.join(dst, "spodenki.png"))
        save_png(recolored(shorts_src, kit["keeper_shorts"], flat), os.path.join(dst, "spodenki_bramkarz.png"))
        save_png(socks_image(kit["socks"]), os.path.join(dst, "getry.png"))
        print(f"[players] strój {name}")
    recolor(ms[P["boots"]].data.materials[0], (26, 26, 28))


# ---------------------------------------------------------------------------------------------------- animacje

def world_rot(m):
    return m.to_3x3().normalized().to_quaternion()


def reference(arm):
    """
    poza odniesienia (bieżąca poza po wczytaniu: T-poza albo poza z węzłów glTF): obrót świata każdej kości, jej
    obrót bazowy, głowa w świecie; macierz rodzica bioder
    """
    mw = arm.matrix_world
    ref = {}
    for pb in arm.pose.bones:
        ref[pb.name] = dict(world=world_rot(mw @ pb.matrix), basis=pb.matrix_basis.to_quaternion(),
                            head=mw @ pb.head)
    return ref


def retarget(arm, fbx, name, in_place, floor, ref):
    scene = bpy.context.scene
    scene.render.fps = 30
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=fbx)
    new = [o for o in bpy.data.objects if o not in before]
    src = next(o for o in new if o.type == "ARMATURE")
    act = src.animation_data.action
    f0, f1 = (int(round(x)) for x in act.frame_range)
    prefix = src.data.bones[0].name.split(":")[0] + ":"
    dst = {P["bone"](b.name): b.name for b in arm.data.bones}
    pairs = [(prefix + mx, dst[cc]) for mx, cc in P["map"].items() if prefix + mx in src.data.bones and cc in dst]
    # wysokość bioder: źródło przeskalowane do naszych
    s_hip = (src.matrix_world @ src.data.bones[prefix + "Hips"].head_local).z
    hip_name = dst[P["map"]["Hips"]]
    d_hip_b = arm.data.bones[hip_name]
    d_ref_head = ref[hip_name]["head"]
    k = (d_ref_head.z - floor) / s_hip
    obj_rot = world_rot(arm.matrix_world)
    obj_rot_inv = obj_rot.inverted()
    src_rest = {s: world_rot(src.matrix_world @ src.data.bones[s].matrix_local) for s, _ in pairs}
    # docelowa orientacja w pozie odniesienia, kończyny obrócone tak, by wskazywały jak w T-pozie źródła
    dref = {}
    for s, d in pairs:
        q = ref[d]["world"]
        child = SWING.get(s[len(prefix):])
        if child and prefix + child in src.data.bones and dst.get(P["map"][child]):
            dc = dst[P["map"][child]]
            v_dst = ref[dc]["head"] - ref[d]["head"]
            v_src = (src.matrix_world @ src.data.bones[prefix + child].head_local) - \
                    (src.matrix_world @ src.data.bones[s].head_local)
            q = v_dst.rotation_difference(v_src) @ q
        dref[d] = q
    L = {b.name: world_rot(b.matrix_local) for b in arm.data.bones}        # rest, przestrzeń armatury
    mapped = {d: s for s, d in pairs}
    order = sorted(arm.data.bones, key=lambda b: len(b.parent_recursive))   # rodzice przed dziećmi
    hips_rest_head = src.matrix_world @ src.data.bones[prefix + "Hips"].head_local
    inv_mw = arm.matrix_world.inverted()
    pb_hip = arm.pose.bones[hip_name]
    parent_m = pb_hip.parent.matrix.copy() if pb_hip.parent else Matrix()
    lrel = (d_hip_b.parent.matrix_local.inverted() if d_hip_b.parent else Matrix()) @ d_hip_b.matrix_local
    hip_to_loc = (parent_m @ lrel).inverted()
    # kierunek postępu klipu (biegi w miejscu: bez przesunięcia wzdłuż niego)
    scene.frame_set(f0)
    a = src.matrix_world @ src.pose.bones[prefix + "Hips"].head
    scene.frame_set(f1)
    b = src.matrix_world @ src.pose.bones[prefix + "Hips"].head
    travel = Vector((b.x - a.x, b.y - a.y, 0))
    speed = travel.length * k / ((f1 - f0) / 30.0)
    travel = travel.normalized() if travel.length > 1e-4 else Vector((0, 0, 0))
    if in_place and speed < 0.3:
        # (klip z Mixamo już w miejscu: prędkość biegu = prędkość stopy cofającej się w podporze)
        feet = [prefix + "LeftFoot", prefix + "RightFoot"]
        tr = {n: [] for n in feet}
        for f in range(f0, f1 + 1):
            scene.frame_set(f)
            for n in feet:
                tr[n].append(src.matrix_world @ src.pose.bones[n].head)
        v = []
        for n in feet:
            zmin = min(p.z for p in tr[n])
            for i in range(1, len(tr[n])):
                a_, b_ = tr[n][i - 1], tr[n][i]
                if max(a_.z, b_.z) < zmin + 0.025:
                    v.append(Vector((b_.x - a_.x, b_.y - a_.y)).length * 30.0)
        v.sort()
        speed = (v[len(v) // 2] if v else 0.0) * k
    act_new = bpy.data.actions.new(name)
    arm.animation_data_create()
    arm.animation_data.action = act_new
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        A = {}
        for bone in order:
            pb = arm.pose.bones[bone.name]
            lrel_b = (L[bone.parent.name].inverted() @ L[bone.name]) if bone.parent else L[bone.name]
            parentA = A[bone.parent.name] if bone.parent else Quaternion()
            if bone.name in mapped:
                s = mapped[bone.name]
                sw = world_rot(src.matrix_world @ src.pose.bones[s].matrix)
                target = obj_rot_inv @ sw @ src_rest[s].inverted() @ dref[bone.name]
                pb.rotation_mode = "QUATERNION"
                pb.rotation_quaternion = lrel_b.inverted() @ parentA.inverted() @ target
                pb.keyframe_insert("rotation_quaternion", frame=f)
                A[bone.name] = target
            else:
                A[bone.name] = parentA @ lrel_b @ ref[bone.name]["basis"]
        # biodra: przesunięcie źródła od jego pozy spoczynkowej, w skali naszego ciała; stopy na z = 0
        h = src.matrix_world @ src.pose.bones[prefix + "Hips"].head
        delta = (h - hips_rest_head) * k
        if in_place:
            delta -= travel * delta.dot(travel)
        p = Vector((d_ref_head.x + delta.x, d_ref_head.y + delta.y, h.z * k))
        pb_hip.location = hip_to_loc @ (inv_mw @ p)
        pb_hip.keyframe_insert("location", frame=f)
    arm.animation_data.action = None
    track = arm.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, f0, act_new)
    for o in new:
        bpy.data.objects.remove(o)
    bpy.data.actions.remove(act)
    return f1 - f0 + 1, speed


def show(arm, name, frame):
    for t in arm.animation_data.nla_tracks:
        t.mute = t.name != name
    bpy.context.scene.frame_set(frame)


def main():
    os.makedirs(OUTP, exist_ok=True)
    arm = load()
    ms = meshes()
    # przód postaci: strona, po której są oczy względem środka głowy
    hc = sum(rest_positions(ms[P["head"]]), Vector()) / len(ms[P["head"]].data.vertices)
    ec = sum(rest_positions(ms[P["eye"]]), Vector()) / len(ms[P["eye"]].data.vertices)
    front_sign = -1.0 if ec.y < hc.y else 1.0            # −1: przód w −y (jak MPFB i Mixamo w Blenderze)
    floor = min(p.z for p in rest_positions(ms[P["boots"]]))
    print(f"[players] {PROFILE}: przód w {'−' if front_sign < 0 else '+'}y, podłoga w pozie odniesienia {floor:.3f}")
    textures(front_sign, floor)
    if P["trim_boots"]:
        trim_boots(ms[P["boots"]], floor + 0.095)
    for mat, tris in P["decimate"].items():
        if mat in ms:
            decimate(ms[mat], tris)
    ref = reference(arm)
    speeds, clips = {}, []
    extra = sorted(glob.glob(os.path.join(MIXAMO_EXTRA, "*.fbx"))) if MIXAMO_EXTRA else []
    for f in sorted(glob.glob(os.path.join(ROOT, "build/mixamo/*.fbx"))) + extra:
        n = os.path.splitext(os.path.basename(f))[0]
        frames, v = retarget(arm, f, n, n in IN_PLACE, floor, ref)
        clips.append(n)
        if n in IN_PLACE:
            speeds[n] = round(v, 3)
        print(f"[players] klip {n}: {frames} klatek" + (f", {v:.2f} m/s" if n in IN_PLACE else ""))
    # dla gry (src/team.ts): materiały koszulki i spodenek (podmiana tekstur: numery, bramkarz), prędkości biegów
    json.dump({"model": PROFILE, "shirt": P["shirt"], "shorts": P["shorts"], "socks": P["socks"] or P["leg"],
               "hair": P["hair"], "kits": list(KITS), "speeds": speeds},
              open(os.path.join(OUTP, "pilkarze.json"), "w"), indent=1)
    tris = {o.data.materials[0].name: tri_count(o) for o in bpy.data.objects if o.type == "MESH"}
    print(f"[players] trójkąty razem {sum(tris.values())}: " + ", ".join(f"{k} {v}" for k, v in sorted(tris.items(), key=lambda x: -x[1])))
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUTP, "pilkarz.raw.glb"), export_format="GLB", export_yup=True,
                              export_skins=True, export_animations=True, export_animation_mode="NLA_TRACKS",
                              export_apply=False)
    # podgląd
    sys.path.append(os.environ.get("YACHT_TOOLS", os.path.expanduser("~/Projects/yacht-unity/tools/blender")))
    from common import preview
    if clips:
        show(arm, "OffensiveIdle" if "OffensiveIdle" in clips else clips[0], 20)
    preview(os.path.join(OUTP, "podglad.png"), target=(0, 0, 0.95), size=(520, 1000),
            views=((0, 4.4 * front_sign), (3.1, 3.1 * front_sign), (0, -4.4 * front_sign)))


main()
