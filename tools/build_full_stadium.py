"""
Generowanie kompletnego stadionu ŁKS Łódź ("Estadio da Gruz", 1969-2012):
1. Trybuna Główna (Zachodnia) arch. Wyżnikiewicza i Szklarka:
   - 14 przęseł modułowych (130 m) z 15 kablobetonowymi dźwigarami
   - Brutalistyczne ukośne odciągi od strony zachodniej (Atlas Arena)
   - Pawilon zaplecza z wstęgowymi oknami
   - Otwarta ku górze korona o realistycznej wysokości 14 m (bez dachu szczytowego)
   - Sektor dolny z niskim daszkiem blaszanym (sektor VIP / trybuna kryta z białą fasadą)
   - Słupki oświetleniowe wzdłuż szczytu korony
2. Korona Stadionu (Podkowa):
   - Murawa 105 x 68 m z bramkami piłkarskimi
   - Bieżnia żużlowa 400 m biegnąca w całości POMIĘDZY murawą a trybunami (nie zachodzi za Main Stand)
   - Mur oporowy (1.5 m) ze stalowym ogrodzeniem na czole podkowy — bez fosy (docs/zrodla.md)
   - Wały ziemne z 20 betonowymi stopniami
   - Historyczna tablica wyników z zegarem na łuku południowym
3. Cztery Maszty Oświetleniowe (Jupitery z 1970 r., h=46m):
   - Konstrukcja 3-nożna o przekroju trójkątnym zbieżnym ku górze
   - Głowica w kształcie ODWRÓCONEGO TRAPEZU (węższa podstawa na dole, szersza na górze)
   - 45 reflektorów pochylonych w dół o 28° w stronę murawy
4. Otoczenie wg ortofotomapy 2013: teren, plac, al. Unii, tory, Atlas Arena, drzewa
5. Eksport do formatu GLB pod Three.js
"""

import bpy
import bmesh
import mathutils
import math
import sys
import os

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
if TOOLS_DIR not in sys.path:
    sys.path.append(TOOLS_DIR)

from build_grandstand import (
    create_materials, build_grandstand, lower_seat_rows, lower_seat_removed, dugout_pits,
    TOTAL_LENGTH_Y as GRANDSTAND_LENGTH, NUM_BAYS, BAY_WIDTH_Y
)
from build_seats import place_seats, seat_material, seats_in_row
from build_floodlight_mast import build_floodlight_mast
from build_surroundings import build_surroundings
from build_east_exterior import build_east_exterior
from build_south_entrance import build_south_entrance, UNDERPASS_HOLES
from bake_lighting import bake_ambient_occlusion
from build_entrances import build_entrances
from era import ERA, arg
from arena_kit import build_goals, join_seat_groups, prepare_meshes_for_export
import arena_manifest
import fbx_export
from build_horseshoe_bowl import (
    build_pitch_and_track,
    build_pitch_lines,
    build_bowl,
    build_pitch_boards,
    build_scoreboard,
    build_temporary_south_stand,
    STRAIGHT_L, STAND_BACK, STAND_H, BOWL_ANGLE_N, BOWL_ANGLE_S, MAST_ANG_IN, EAST_MAST_ANG
)

ROOT = os.path.dirname(TOOLS_DIR)
GRANDSTAND_CENTER_Y = 3.0  # przesunięcie środka trybuny głównej na północ (ortofotomapa 2013)


def assemble_full_stadium():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = create_materials()
    
    # Kolekcje główne
    root_col = bpy.data.collections.new("Estadio_da_Gruz_1969_2012")
    bpy.context.scene.collection.children.link(root_col)
    
    col_pitch = bpy.data.collections.new("01_Murawa_i_Bieznia")
    col_grandstand = bpy.data.collections.new("02_Trybuna_Glowna_Zachodnia")
    col_bowl = bpy.data.collections.new("03_Korona_Podkowa")
    col_jupiters = bpy.data.collections.new("04_Jupitery_Maszty")
    col_surroundings = bpy.data.collections.new("05_Otoczenie")

    for c in [col_pitch, col_grandstand, col_bowl, col_jupiters, col_surroundings]:
        root_col.children.link(c)
        
    print("--- 1. Generowanie Murawy, Linii Boiska, Bieżni i Bramek ---")
    build_pitch_and_track(col_pitch, mats)
    build_pitch_lines(col_pitch, mats)
    build_goals(col_pitch, mats)
    
    print("--- 2. Generowanie Korony (Wały, Mur z Ogrodzeniem, Bandy przy Boisku, Zegar od Południa) ---")
    build_bowl(col_bowl, mats)
    build_pitch_boards(col_bowl, mats)
    build_scoreboard(col_bowl, mats)
    if ERA == 2012:                     # trybuna tymczasowa dostawiona na wymogi licencyjne (era.py)
        build_temporary_south_stand(col_bowl, mats)
    
    print("--- 3. Generowanie Trybuny Głównej (Zachodniej) ---")
    build_grandstand(col_grandstand, mats)
    
    # Nadrzędny Empty dla Trybuny Głównej
    empty_grandstand = bpy.data.objects.new("Trybuna_Glowna_Root", None)
    col_grandstand.objects.link(empty_grandstand)
    
    for obj in col_grandstand.objects:
        if obj != empty_grandstand and obj.parent is None:
            obj.parent = empty_grandstand
            
    # Ustawienie pozycji Trybuny Głównej po zachodniej stronie:
    # Obrót o 180° wokół Z (front do murawy na wschód, tył na zachód w stronę parku)
    empty_grandstand.rotation_euler = (0.0, 0.0, math.radians(180))
    # Pozycjonowanie: czoło dolnych stopni (X_local = 0.0) przy zewnętrznej krawędzi bieżni X = -45 m
    # (ortofotomapa: czoło daszku sektora dolnego -44.7 m). Środek trybuny ~3 m na północ od osi
    # poprzecznej boiska (nakładka modelu na ortofotomapę, tools/add_ortho_reference.py).
    empty_grandstand.location = (-45.0, GRANDSTAND_LENGTH / 2.0 + GRANDSTAND_CENTER_Y, 0.0)

    # Wejścia na styku łuków z trybuną: czopy, schody na promenadę, bramy, banery (po ustawieniu trybuny:
    # obiekty w układzie świata, bez rodzica)
    north_y = GRANDSTAND_LENGTH / 2.0 + GRANDSTAND_CENTER_Y
    build_entrances(col_grandstand, mats, front_x=-45.0, north_y=north_y, south_y=north_y - GRANDSTAND_LENGTH)

    # Krzesełka sektora dolnego: czerwone pod czerwonym daszkiem (przęsła 6..10), białe w pozostałych
    # Wszystkie na czarnym stelażu (sektor_vip_na_dlugosc*.jpg, il20250305_898037885)
    red, white = [], []
    for b in range(NUM_BAYS):
        for i, (x, z) in enumerate(lower_seat_rows()):
            row = seats_in_row(x, z, b * BAY_WIDTH_Y + 0.9, (b + 1) * BAY_WIDTH_Y - 0.1)
            (red if 6 <= b < 11 else white).extend(s for s in row if not lower_seat_removed(s[1], i))
    frame = mats['seat_frame']
    place_seats(col_grandstand, "Krzeselka_Trybuna_Czerwone", seat_material("Mat_Krzeselka_Czerwone", (0.62, 0.07, 0.09)), red, empty_grandstand, frame_mat=frame)
    place_seats(col_grandstand, "Krzeselka_Trybuna_Biale", seat_material("Mat_Krzeselka_Biale", (0.88, 0.88, 0.86)), white, empty_grandstand, frame_mat=frame)

    print("--- 4. Generowanie 4 Masztów Oświetleniowych (3-nożne jupitery z odwróconym trapezem) ---")
    # Maszty wschodnie: cienie na ortofotomapie 2013 (NE Y≈+64, SE Y≈-59); stoją na koronie przy styku Galery z łukami,
    # na zadarnionym kopcu z szafami i bandami obok (zdjecia/alejaunii).
    # Zachodnie stoją na koronie łuków, na ich zachodnich końcach, na betonowym filarze do gruntu: SW na końcu
    # łuku południowego (il20250305_898037505, laczenie_trybuna_luk_poludnie.jpg), NW na brzegu łuku północnego
    # przy sektorze gości (il20250305_898037227). Położenie wzdłuż końca łuku ze zdjęć, bez pomiaru (docs/zrodla.md).
    def crown(cy, angle):
        a = math.radians(angle)
        return (STAND_BACK * math.cos(a), cy + STAND_BACK * math.sin(a), STAND_H)
    jupiters_cfg = [
        ("Jupiter_SW", crown(-STRAIGHT_L / 2, -BOWL_ANGLE_S + MAST_ANG_IN)),
        ("Jupiter_NW", crown(STRAIGHT_L / 2, BOWL_ANGLE_N - MAST_ANG_IN)),
        ("Jupiter_SE", crown(-STRAIGHT_L / 2, -EAST_MAST_ANG)),
        ("Jupiter_NE", crown(STRAIGHT_L / 2, EAST_MAST_ANG))
    ]
    
    for name, loc in jupiters_cfg:
        mast = build_floodlight_mast(col_jupiters, mats=mats, name=name, pitch_target=(0.0, 0.0), mast_pos=(loc[0], loc[1]),
                                    embed="earth" if loc[0] > 0 else "concrete",
                                    height=46.0 - loc[2], pier_depth=loc[2] if loc[0] > 0 else 0.0)
        mast.location = loc

    print("--- 5. Generowanie Otoczenia (teren, al. Unii, tory, Atlas Arena, drzewa) ---")
    build_surroundings(col_surroundings, mats, holes=list(dugout_pits(-45.0, GRANDSTAND_LENGTH / 2.0 + GRANDSTAND_CENTER_Y)) + UNDERPASS_HOLES)
    build_east_exterior(col_surroundings, mats)
    build_south_entrance(col_surroundings, mats)

    prepare_meshes_for_export()

    fbx_path = arg("fbx")
    if fbx_path:
        export_fbx(fbx_path)
        arena_manifest.write(fbx_path, arena_manifest.lks())
        return

    # Zapis pliku roboczego .blend
    bake_ambient_occlusion()

    blend_path = os.path.join(ROOT, "stadion_lks_pelny.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"Scena stadionu zapisana do: {blend_path}")

    # Surowy GLB do build/; `npm run model:optimize` kompresuje go (meshopt + WebP) do public/assets
    glb_dir = os.path.join(ROOT, "build")
    os.makedirs(glb_dir, exist_ok=True)
    glb_path = os.path.join(glb_dir, "estadio_da_gruz.raw.glb")

    print(f"Eksportowanie modelu GLB do: {glb_path} ...")
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format='GLB',
        use_selection=False,
        export_apply=True,
        export_yup=True,
        export_gpu_instances=True
    )
    print(f"Pomyślnie wyeksportowano model GLB ({os.path.getsize(glb_path) / 1024 / 1024:.2f} MB)")

def export_fbx(path):
    """
    Eksport stadionu dla Unity (docs/UNITY_MIGRACJA.md, rozdz. 6): bez wypalonego AO (Unity wypala własne światło)
    i bez zapisu .blend; wspólna część w tools/fbx_export.py.
    """
    # Pnie jako niewidoczna siatka kolizji spaceru (src/main.ts) — mecz w Unity jej nie używa
    for obj in [o for o in bpy.data.objects if o.name == "Drzewa_Pnie_Kolizje"]:
        bpy.data.objects.remove(obj, do_unlink=True)
    join_seat_groups()
    fbx_export.export(path)


if __name__ == "__main__":
    assemble_full_stadium()
