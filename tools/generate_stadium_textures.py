import os
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance

TEXTURES_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "textures")
os.makedirs(TEXTURES_DIR, exist_ok=True)

FONT_PATH = "/usr/share/fonts/liberation/LiberationSans-Bold.ttf"

def get_font(size):
    try:
        return ImageFont.truetype(FONT_PATH, size)
    except Exception:
        return ImageFont.load_default()

def generate_pitch_texture():
    """Generuje fotorealistyczną murawę z pasami koszenia (mowing stripes)."""
    grass_base_path = os.path.join(TEXTURES_DIR, "grass", "Grass001_1K-JPG_Color.jpg")
    size = 2048
    out_img = Image.new("RGB", (size, size))
    
    if os.path.exists(grass_base_path):
        base_tile = Image.open(grass_base_path).convert("RGB")
        tile_w, tile_h = base_tile.size
        for x in range(0, size, tile_w):
            for y in range(0, size, tile_h):
                out_img.paste(base_tile, (x, y))
    else:
        # Fallback jeśli brak pliku
        draw = ImageDraw.Draw(out_img)
        draw.rectangle([0, 0, size, size], fill=(45, 105, 38))
        
    # Pasy koszenia wzdłuż boiska (20 pasów)
    num_stripes = 20
    stripe_h = size / num_stripes
    
    overlay = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d_over = ImageDraw.Draw(overlay)
    
    for i in range(num_stripes):
        y0 = int(i * stripe_h)
        y1 = int((i + 1) * stripe_h)
        if i % 2 == 0:
            # Jaśniejszy pas trawy (odbicie słońca)
            d_over.rectangle([0, y0, size, y1], fill=(180, 240, 140, 45))
        else:
            # Ciemniejszy pas trawy
            d_over.rectangle([0, y0, size, y1], fill=(20, 60, 15, 35))
            
    # Połączenie
    out_img.paste(Image.alpha_composite(out_img.convert("RGBA"), overlay).convert("RGB"))
    
    # Lekki winiet / naturalne zróżnicowanie podłoża
    enhancer = ImageEnhance.Color(out_img)
    out_img = enhancer.enhance(1.15)
    
    save_path = os.path.join(TEXTURES_DIR, "pitch_grass_mowed.jpg")
    out_img.save(save_path, quality=92)
    print(f"Zapisano teksturę murawy: {save_path}")

def generate_fascia_banner():
    """Generuje historyczny banner na białą blendę Trybuny Głównej."""
    w, h = 2048, 256
    img = Image.new("RGBA", (w, h), (242, 242, 240, 255))
    draw = ImageDraw.Draw(img)
    
    # Czerwone pasy klubowe na górze i dole
    draw.rectangle([0, 0, w, 18], fill=(195, 25, 30, 255))
    draw.rectangle([0, h - 18, w, h], fill=(195, 25, 30, 255))
    
    # Herb ŁKS po lewej i prawej stronie
    for cx in [160, w - 160]:
        cy = h // 2
        r = 85
        # Czerwony okrąg
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(195, 25, 30, 255), outline=(255, 255, 255, 255), width=4)
        # Przeplatana litera / napis
        font_crest = get_font(48)
        draw.text((cx, cy - 8), "ŁKS", fill=(255, 255, 255, 255), font=font_crest, anchor="mm")
        font_sub = get_font(22)
        draw.text((cx, cy + 38), "1908", fill=(255, 255, 255, 255), font=font_sub, anchor="mm")
        
    # Główny napis historyczny
    font_main = get_font(68)
    text_part1 = "TUTAJ WYCHOWANI  •  "
    text_part2 = "ŁKS TO WIĘCEJ NIŻ KLUB"
    text_part3 = "  •  WIERNI I ODDANI"
    
    # Wyśrodkowany tekst z podziałem barw
    full_text = text_part1 + text_part2 + text_part3
    draw.text((w // 2, h // 2), full_text, fill=(25, 25, 25, 255), font=font_main, anchor="mm")
    
    # Podświetlenie słowa ŁKS w kolorze czerwonym
    bbox_full = draw.textbbox((w // 2, h // 2), full_text, font=font_main, anchor="mm")
    # Zastępujemy napis barwnym
    draw.rectangle([bbox_full[0]-4, bbox_full[1]-4, bbox_full[2]+4, bbox_full[3]+4], fill=(242, 242, 240, 255))
    
    # Precyzyjny podział
    w_p1 = draw.textlength(text_part1, font=font_main)
    w_p2 = draw.textlength(text_part2, font=font_main)
    w_p3 = draw.textlength(text_part3, font=font_main)
    tot_w = w_p1 + w_p2 + w_p3
    
    start_x = (w - tot_w) / 2
    draw.text((start_x, h // 2), text_part1, fill=(25, 25, 25, 255), font=font_main, anchor="lm")
    draw.text((start_x + w_p1, h // 2), text_part2, fill=(195, 25, 30, 255), font=font_main, anchor="lm")
    draw.text((start_x + w_p1 + w_p2, h // 2), text_part3, fill=(25, 25, 25, 255), font=font_main, anchor="lm")
    
    save_path = os.path.join(TEXTURES_DIR, "banner_tutaj_wychowani.png")
    img.save(save_path)
    print(f"Zapisano banner fasady: {save_path}")

def generate_clock_face():
    """Generuje autentyczną tarczę zegarową z historycznym logo OMEGA / 1908."""
    size = 1024
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    cx, cy = size // 2, size // 2
    r_outer = size // 2 - 20
    
    # Jasna kremowa tarcza
    draw.ellipse([cx - r_outer, cy - r_outer, cx + r_outer, cy + r_outer], fill=(244, 244, 240, 255), outline=(20, 20, 20, 255), width=18)
    
    # Kreski minutowe i godzinowe
    for min_idx in range(60):
        ang = math.radians(min_idx * 6.0 - 90.0)
        is_hour = (min_idx % 5 == 0)
        tick_len = 45 if is_hour else 20
        tick_w = 12 if is_hour else 4
        
        x0 = cx + (r_outer - 35) * math.cos(ang)
        y0 = cy + (r_outer - 35) * math.sin(ang)
        x1 = cx + (r_outer - 35 - tick_len) * math.cos(ang)
        y1 = cy + (r_outer - 35 - tick_len) * math.sin(ang)
        
        draw.line([x0, y0, x1, y1], fill=(25, 25, 25, 255), width=tick_w)
        
    # Cyfry godzinowe (rzymskie)
    numerals = ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"]
    font_num = get_font(52)
    for h_idx, num in enumerate(numerals):
        ang = math.radians(h_idx * 30.0 - 90.0)
        rx = cx + (r_outer - 135) * math.cos(ang)
        ry = cy + (r_outer - 135) * math.sin(ang)
        draw.text((rx, ry), num, fill=(20, 20, 20, 255), font=font_num, anchor="mm")
        
    # Logo OMEGA / Plebiscyt 1932 na tarczy
    font_logo = get_font(38)
    draw.text((cx, cy - 140), "OMEGA", fill=(30, 30, 30, 255), font=font_logo, anchor="mm")
    font_sub = get_font(22)
    draw.text((cx, cy + 140), "ŁKS ŁÓDŹ", fill=(195, 25, 30, 255), font=font_sub, anchor="mm")
    
    # Wskazówki zegara (ustawione na 16:45)
    # Wskazówka godzinowa (kąt na 4.75 godziny = 142.5°)
    ang_h = math.radians(142.5 - 90.0)
    hx = cx + (r_outer * 0.48) * math.cos(ang_h)
    hy = cy + (r_outer * 0.48) * math.sin(ang_h)
    draw.line([cx, cy, hx, hy], fill=(15, 15, 15, 255), width=22)
    
    # Wskazówka minutowa (kąt na 45 minut = 270°)
    ang_m = math.radians(270.0 - 90.0)
    mx = cx + (r_outer * 0.72) * math.cos(ang_m)
    my = cy + (r_outer * 0.72) * math.sin(ang_m)
    draw.line([cx, cy, mx, my], fill=(15, 15, 15, 255), width=14)
    
    # Centralny nit
    draw.ellipse([cx - 24, cy - 24, cx + 24, cy + 24], fill=(15, 15, 15, 255))
    
    save_path = os.path.join(TEXTURES_DIR, "clock_face.png")
    img.save(save_path)
    print(f"Zapisano tarczę zegara: {save_path}")

def generate_scoreboard_textures():
    """Generuje autentyczną teksturę tablicy wyników i zegara z archiwalnego zdjęcia."""
    src_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "zdjecia", "screenshot-2026-10-16_19-37-09.png")
    if not os.path.exists(src_path):
        print(f"Brak pliku źródłowego: {src_path}")
        return
        
    im = Image.open(src_path)
    # Wycięcie prostokąta tablicy (wymiary i proporcje 1:1)
    crop = im.crop((54, 66, 1726, 672))
    
    save_path = os.path.join(TEXTURES_DIR, "scoreboard_historic.png")
    crop.save(save_path)
    
    # Mapa emisji dla trybu nocnego
    import numpy as np
    arr = np.array(crop.convert('RGB'), dtype=np.float32)
    emission = np.zeros_like(arr)
    
    # 1. Świecące białe wskazówki i indeksy zegara (lewa strona tablicy)
    clock_area = arr[:480, :420]
    bright_mask = (clock_area[:, :, 0] > 140) & (clock_area[:, :, 1] > 140) & (clock_area[:, :, 2] > 140)
    emission[:480, :420][bright_mask] = clock_area[bright_mask] * 1.8
    
    # 2. Świecący żółto-zielony napis 'ŁÓDZKI KLUB SPORTOWY' na górnej matrycy
    text_area = arr[:90, 400:1600]
    green_mask = (text_area[:, :, 1] > 100) & (text_area[:, :, 0] > 70) & (text_area[:, :, 2] < 120)
    emission[:90, 400:1600][green_mask] = text_area[green_mask] * 2.2
    
    emission = np.clip(emission, 0, 255).astype(np.uint8)
    em_img = Image.fromarray(emission)
    save_em_path = os.path.join(TEXTURES_DIR, "scoreboard_emission.png")
    em_img.save(save_em_path)
    print(f"Zapisano tablicę wyników i mapę emisji: {save_path}, {save_em_path}")

def generate_przeplatanka_texture():
    """
    Generuje autentyczny biały murek z czerwoną Przeplatanką (historyczny herb ŁKS Łódź)
    na podstawie oficjalnej grafiki nadesłanej przez użytkownika.
    """
    w, h = 2048, 512
    # Drobne ziarno malowanego betonu
    np.random.seed(42)
    noise = np.random.normal(0, 3, (h, w)).astype(np.float32)
    base_r = np.clip(244.0 + noise, 0, 255).astype(np.uint8)
    base_g = np.clip(244.0 + noise, 0, 255).astype(np.uint8)
    base_b = np.clip(242.0 + noise, 0, 255).astype(np.uint8)

    wall = np.stack([base_r, base_g, base_b], axis=-1)
    wall_img = Image.fromarray(wall, 'RGB').convert('RGBA')

    # Wczytanie wypreparowanej Przeplatanki
    przep_path = os.path.join(TEXTURES_DIR, "przeplatanka_clean.png")
    if not os.path.exists(przep_path):
        print(f"Brak {przep_path} — pomijam teksturę murka z Przeplatanką.")
        return
    else:
        przep = Image.open(przep_path).convert('RGBA')

    # Skalowanie herbu do wysokości murka z zachowaniem proporcji
    target_h = 410
    target_w = int(przep.width * (target_h / przep.height))
    przep_scaled = przep.resize((target_w, target_h), Image.Resampling.LANCZOS)

    pos_x = (w - target_w) // 2
    pos_y = (h - target_h) // 2
    wall_img.alpha_composite(przep_scaled, (pos_x, pos_y))

    save_path = os.path.join(TEXTURES_DIR, "przeplatanka_wall.png")
    wall_img.save(save_path)
    print(f"Zapisano teksturę murka z autentyczną Przeplatanką: {save_path}")

GRAFFITI_PHOTO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "zdjecia", "grafy_na_trybunie.png")

# Narożniki (lewy-górny, prawy-górny, prawy-dolny, lewy-dolny) w pikselach grafy_na_trybunie.png (2858 x 1454)
MURAL_QUAD = [(186, 636), (2803, 806), (2803, 895), (186, 745)]          # „Tutaj wychowani … wierni i oddani”


def _rectify(im, quad, size):
    """Prostuje czworokąt ze zdjęcia do prostokąta size (przekształcenie perspektywiczne, nie dwuliniowe)."""
    w, h = size
    dst = [(0, 0), (w, 0), (w, h), (0, h)]
    rows = []
    for (x, y), (u, v) in zip(quad, dst):
        rows.append([u, v, 1, 0, 0, 0, -x * u, -x * v])
        rows.append([0, 0, 0, u, v, 1, -y * u, -y * v])
    coeffs = np.linalg.solve(np.array(rows, dtype=float), np.array([c for p in quad for c in p], dtype=float))
    return im.transform(size, Image.Transform.PERSPECTIVE, tuple(coeffs), Image.Resampling.BICUBIC)


# Graffiti dzielnic na bloczkach sektora górnego, od północy (oś dźwigara k = 1..13; build_grandstand.GRAFFITI_ATLAS).
# Narożniki (lewy-górny, prawy-górny, prawy-dolny, lewy-dolny) w pikselach zdjęć z zdjecia/.
BLOCK_GRAFFITI = [
    ("trybuna_vip.jpg", [(1069, 193), (1232, 193), (1232, 228), (1069, 229)]),                          # WRWG
    ("il20250305_898037543_xlarge.jpg", [(572, 640), (1002, 655), (1002, 722), (572, 712)]),            # OS. KOPERNIKA
    ("il20250305_898037543_xlarge.jpg", [(35, 623), (502, 637), (502, 712), (35, 700)]),                # TOLECHÓW
    ("grafy_na_trybunie.png", [(1430, 582), (1950, 607), (1950, 700), (1430, 690)]),                     # POLESIE
    ("grafy_na_trybunie.png", [(700, 510), (1300, 540), (1300, 650), (700, 600)]),                       # STARE ŁK
    ("lawka_rezerwowych.jpg", [(862, 215), (1170, 218), (1170, 270), (862, 268)]),                      # ŁODZIANIE
    ("lawka_rezerwowych.jpg", [(490, 203), (815, 203), (815, 256), (490, 254)]),                        # RODOWICI
    ("il20250305_898037523_xlarge.jpg", [(663, 563), (1207, 573), (1207, 648), (663, 640)]),            # DĄBROWA
    ("il20250305_898037523_xlarge.jpg", [(52, 550), (580, 557), (580, 635), (52, 628)]),                # LEGION z czaszką
    ("il20250305_898037559_xlarge.jpg", [(930, 462), (1258, 462), (1258, 517), (930, 517)]),            # SOJTA / ELKSA
    ("il20250305_898037559_xlarge.jpg", [(567, 463), (876, 463), (876, 516), (567, 516)]),              # JULIANÓW
    ("il20250305_898037559_xlarge.jpg", [(238, 466), (523, 466), (523, 516), (238, 516)]),              # RADOGOSZCZ
    ("il20250305_898037559_xlarge.jpg", [(37, 467), (197, 467), (197, 514), (37, 514)]),                # MARYSIN
]
GRAFFITI_SLOT = (1024, 168)             # proporcje lica bloczka (7.6 x 1.25 m); atlas 2048 x 2048, 2 kolumny po 12


def generate_block_graffiti_atlas():
    """
    Atlas graffiti bloczków (graffiti_bloczki.png): każde wyprostowane do swoich proporcji; węższe od lica
    bloczka dociągnięte do szerokości slotu powieleniem skrajnych kolumn (tło muru), zamiast rozciągać litery.
    """
    W, H = GRAFFITI_SLOT
    atlas = Image.new("RGB", (2048, 2048), (235, 235, 230))
    for i, (photo, quad) in enumerate(BLOCK_GRAFFITI):
        im = Image.open(os.path.join(PHOTOS_DIR, photo)).convert("RGB")
        w_px = (math.dist(quad[0], quad[1]) + math.dist(quad[3], quad[2])) / 2
        h_px = (math.dist(quad[0], quad[3]) + math.dist(quad[1], quad[2])) / 2
        w = min(W, round(H * w_px / h_px))
        art = _rectify(im, quad, (w, H))
        slot = Image.new("RGB", (W, H))
        x0 = (W - w) // 2
        slot.paste(art, (x0, 0))
        if x0 > 0:
            slot.paste(art.crop((0, 0, 1, H)).resize((x0, H)), (0, 0))
            slot.paste(art.crop((w - 1, 0, w, H)).resize((W - x0 - w, H)), (x0 + w, 0))
        atlas.paste(slot, ((i // 12) * W, (i % 12) * H))
    atlas.save(os.path.join(TEXTURES_DIR, "graffiti_bloczki.png"))
    print("Zapisano atlas graffiti bloczków")


def generate_mural_texture():
    """Mural na licu balustrady czołowej sektora górnego, wyprostowany z grafy_na_trybunie.png (2048 x 128)."""
    im = Image.open(GRAFFITI_PHOTO).convert("RGB")
    mural = _rectify(im, MURAL_QUAD, (2048, 128))
    mural.save(os.path.join(TEXTURES_DIR, "mural_tutaj_wychowani.png"))
    print("Zapisano mural (grafy_na_trybunie.png)")


PHOTOS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "zdjecia")
# Narożniki (lewy-górny, prawy-górny, prawy-dolny, lewy-dolny) w pikselach zdjęć (ścieżki względem zdjecia/)
ENTRANCE_GRAPHICS = [
    # baner nad bramą wejścia północnego „ŁÓDZKI KLUB SPORTOWY WITA! / TRYBUNA SEKTOR 7-12” (740 x 416)
    ("wejscia_na_trybune/34dec5jwrhekegfii2gbtewomd2jvtzt.jpeg", [(217, 42), (490, 43), (490, 83), (217, 83)], (1024, 152), "baner_lks_wita.png"),
    # baner nad bramą wejścia południowego „… WITA! / TRYBUNA SEKTOR 1-6 / LOŻA B” (1280 x 853, ujęcie skośne)
    ("il20250305_898038021_xlarge.jpg", [(918, 416), (1212, 384), (1216, 428), (922, 461)], (1024, 152), "baner_lks_wita_poludnie.png"),
    # baner „MOSiR Łódź” na przeszkleniu południowego szczytu trybuny (1024 x 511); lewy dolny róg zasłania budynek
    ("wejscia_na_trybune/lks19 (1).jpg", [(652, 234), (845, 236), (845, 334), (652, 334)], (1024, 512), "baner_mosir.png"),
    # tablica MOSiR z planem sektorów (800 x 600)
    ("wejscia_na_trybune/DSC01679.jpg", [(40, 55), (748, 50), (755, 545), (35, 548)], (1024, 724), "tablica_mosir_plan.png"),
    # napis „RESTAURACJA” na budynku północnego szczytu (1280 x 853)
    ("il20250305_898037725_xlarge.jpg", [(930, 527), (1095, 525), (1095, 583), (930, 585)], (512, 160), "napis_restauracja.png"),
    # tablica sponsorska ZINA / T-Mobile Ekstraklasa na tylnej ścianie ławki rezerwowych (1280 x 853)
    ("lawka_rezerwowych_closeup.jpg", [(205, 333), (1118, 333), (1118, 503), (205, 503)], (2048, 384), "lawka_tablica_sponsorska.png"),
    # kartka „SĘDZIA TECHNICZNY” na budce sędziego technicznego (1280 x 853)
    ("il20250305_898037783_xlarge.jpg", [(513, 201), (636, 199), (636, 324), (513, 324)], (256, 256), "kartka_sedzia_techniczny.png"),
    # tablica pamiątkowa „Działaczom i zawodnikom ŁKS” na białej ścianie z czerwonym pasem (1280 x 1920)
    ("tablica_trybuna.jpg", [(0, 790), (1280, 800), (1280, 1650), (0, 1650)], (768, 512), "tablica_pamiatkowa.png"),
]


def _clean_dugout_board(img):
    """
    Tablica sponsorska ławki (2048 x 384): bez krzesełek zasłaniających dół i bez słupka daszku.
    Słupek (kolumny 928–955) zamalowany: poza środkowym logo Ekstraklasy tłem przesuniętym o jeden rozstaw
    logo ZINA (143 px), w obrębie logo (wiersze 88–190) tym samym miejscem lewego logo (567 px w lewo,
    10 px wyżej). Dół od rzędu zasłoniętego krzesełkami zastąpiony dwiema kopiami czystego rzędu 224–276
    (rozstaw rzędów 52 px).
    """
    img = img.copy()
    x0, x1, box = 928, 956, (88, 190)
    img.paste(img.crop((x0 - 143, 0, x1 - 143, box[0])), (x0, 0))
    img.paste(img.crop((x0 - 143, box[1], x1 - 143, 384)), (x0, box[1]))
    img.paste(img.crop((x0 - 567, box[0] - 10, x1 - 567, box[1] - 10)), (x0, box[0]))
    out = Image.new("RGB", img.size)
    out.paste(img.crop((0, 0, 2048, 276)), (0, 0))
    row = img.crop((0, 224, 2048, 276))
    out.paste(row, (0, 276))
    out.paste(row, (0, 328))
    out.paste(img.crop((0, 0, 2048, 4)).transpose(Image.Transpose.FLIP_TOP_BOTTOM), (0, 380))
    return out

# Stopnie sektora VIP (sektor_vip_na_dlugosc_02.jpg, 1280 x 1802): niebiesko-szare podstopnie z blachy ze śladami
# po usuniętych mocowaniach i gres na płycie stopnia. Narożniki podstopnia (lewy-górny, prawy-górny, prawy-dolny,
# lewy-dolny) ok. 4,9 x 0,30 m. Płyta stopnia leży na zdjęciu zbyt skośnie, żeby ją wyprostować (spoiny się
# krzywią), więc z fotografii bierze się tylko barwę gresu, a płytki 0,6 m rysuje się od nowa.
VIP_RISER_QUAD = [(780, 1259), (1270, 1529), (1270, 1667), (780, 1373)]
VIP_TREAD_SAMPLE = (950, 1290, 1050, 1330)                              # fragment płyty stopnia (szary gres)
VIP_TILE_M, VIP_TILE_TEX_M = 0.6, 2.4                                   # płytka i bok kafla tekstury (4 x 4 płytki)


def _flatten_light(im, radius=100):
    """Wyrównuje cień i słońce na zdjęciu (dzieli przez rozmycie), żeby wycinek dawał się powielać."""
    a = np.asarray(im, dtype=float)
    blur = np.asarray(im.filter(ImageFilter.GaussianBlur(radius)), dtype=float)
    out = a * (blur.mean(axis=(0, 1)) / np.maximum(blur, 1.0))
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def generate_vip_step_textures():
    """Podstopnie (vip_podstopnie.png): wyprostowane ze zdjęcia, dołączone w odbiciu lustrzanym — powtarzają się bez
    szwu (okres 9,8 m). Gres (vip_stopien_gres.png): płytki w mierzonej barwie z lekkim zróżnicowaniem i spoinami."""
    im = Image.open(os.path.join(PHOTOS_DIR, "sektor_vip_na_dlugosc_02.jpg")).convert("RGB")
    size = (1024, 64)
    tile = _flatten_light(_rectify(im, VIP_RISER_QUAD, size))
    out = Image.new("RGB", (size[0] * 2, size[1]))
    out.paste(tile, (0, 0))
    out.paste(tile.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (size[0], 0))
    out.save(os.path.join(TEXTURES_DIR, "vip_podstopnie.png"))

    base = np.median(np.asarray(im.crop(VIP_TREAD_SAMPLE)).reshape(-1, 3), axis=0)
    rng = np.random.default_rng(7)
    n, px = int(VIP_TILE_TEX_M / VIP_TILE_M), 256
    img = np.zeros((n * px, n * px, 3))
    for i in range(n):
        for j in range(n):
            img[i * px:(i + 1) * px, j * px:(j + 1) * px] = base * rng.uniform(0.93, 1.05)
    img *= rng.normal(1.0, 0.025, img.shape[:2])[..., None]
    img = np.asarray(Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2)), dtype=float)
    for k in range(n):
        for c in (k * px, k * px + 1, k * px - 1):
            img[c % (n * px), :] *= 0.78
            img[:, c % (n * px)] *= 0.78
    Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).save(os.path.join(TEXTURES_DIR, "vip_stopien_gres.png"))
    print("Zapisano stopnie sektora VIP (sektor_vip_na_dlugosc_02.jpg)")


# Bruk (kostka) przed trybuną: wycinek ziemi z sektor_vip_na_dlugosc.jpg (1280 x 851), ok. 1,4 x 1,4 m (kostka ok. 0,2 m)
COBBLE_QUAD = [(1160, 700), (1270, 700), (1270, 840), (1160, 840)]


def generate_cobble_texture():
    """Bruk przed trybuną (bruk_kostka.png, okres 2,8 m): wycinek wyprostowany ze zdjęcia, z wyrównanym światłem,
    złożony z czterech odbić lustrzanych, więc powtarza się bez szwu."""
    im = Image.open(os.path.join(PHOTOS_DIR, "sektor_vip_na_dlugosc.jpg")).convert("RGB")
    tile = _flatten_light(_rectify(im, COBBLE_QUAD, (512, 512)), 60)
    flip_lr, flip_tb = Image.Transpose.FLIP_LEFT_RIGHT, Image.Transpose.FLIP_TOP_BOTTOM
    out = Image.new("RGB", (1024, 1024))
    out.paste(tile, (0, 0))
    out.paste(tile.transpose(flip_lr), (512, 0))
    out.paste(tile.transpose(flip_tb), (0, 512))
    out.paste(tile.transpose(flip_lr).transpose(flip_tb), (512, 512))
    out.save(os.path.join(TEXTURES_DIR, "bruk_kostka.png"))
    print("Zapisano bruk (sektor_vip_na_dlugosc.jpg)")


def _mirror4(tile):
    """Cztery odbicia lustrzane kafla: powtarza się bez szwu (okres 2 × rozmiar kafla)."""
    w, h = tile.size
    flip_lr, flip_tb = Image.Transpose.FLIP_LEFT_RIGHT, Image.Transpose.FLIP_TOP_BOTTOM
    out = Image.new(tile.mode, (2 * w, 2 * h))
    out.paste(tile, (0, 0))
    out.paste(tile.transpose(flip_lr), (w, 0))
    out.paste(tile.transpose(flip_tb), (0, h))
    out.paste(tile.transpose(flip_lr).transpose(flip_tb), (w, h))
    return out


def generate_east_exterior_textures():
    """Wschód od al. Unii (zdjecia/alejaunii: Street View 2011 i DSC01675/77; zdjecia/okolica_sv: Street View 09.2011):
    trawa wału i mur ze zdjęć (z wyrównanym światłem, odbicia lustrzane — okres 6 m i 4 m), brama ze zdjęcia, płot
    betonowy, chodnik z płyt i siatka ogrodzeniowa korony: te trzy procedurą w barwach ze zdjęć."""
    d = os.path.join(PHOTOS_DIR, "alejaunii")
    sv = Image.open(os.path.join(d, "screenshot-2026-10-24_00-22-15.png")).convert("RGB")
    grass = _flatten_light(sv.crop((500, 860, 1500, 1010)).resize((512, 512), Image.LANCZOS), 60)
    _mirror4(grass).save(os.path.join(TEXTURES_DIR, "trawa_wal.png"))
    wall = _flatten_light(sv.crop((470, 1140, 1240, 1285)).resize((512, 512), Image.LANCZOS), 80)
    wall = wall.point(lambda v: min(255, int(v * 1.6)))     # zdjęcie z cienia pod skarpą: jaśniej, jak w słońcu
    _mirror4(wall).save(os.path.join(TEXTURES_DIR, "mur_zewnetrzny.png"))
    Image.open(os.path.join(d, "DSC01677.jpg")).convert("RGB").save(os.path.join(TEXTURES_DIR, "brama_al_unii.png"))

    rng = np.random.default_rng(7)

    # Płot betonowy z pionowych sztachet (screenshot-2026-10-24_00-28-36.png, okolica_sv 2011): przęsło 2,5 × 2,2 m,
    # słup z lewej; szary beton z rdzawymi zaciekami, w prześwitach ciemna zieleń krzewów za płotem
    W, H = 512, 450
    fence = np.zeros((H, W, 3), dtype=float)
    fence[:] = (46, 56, 38)
    pitch, pw = 39, 25
    for x0 in range(52, W, pitch):
        fence[:, x0:min(x0 + pw, W)] = (150, 148, 140)
    fence[:, :50] = (140, 138, 130)                  # słup
    fence[H - 55:H - 8, :] = (144, 142, 134)         # belka dolna
    yy, xx = np.mgrid[0:H, 0:W]
    for _ in range(5):                               # rdzawe zacieki od dołu przęsła
        cx, w, top = rng.uniform(60, W), rng.uniform(30, 90), rng.uniform(H * 0.45, H * 0.8)
        a = np.clip(1 - np.abs(xx - cx) / w, 0, 1) * np.clip((yy - top) / (H - top), 0, 1) * 0.55
        fence = fence * (1 - a[..., None]) + np.array((128, 78, 44)) * a[..., None] * (fence > 80)
    fence += rng.normal(0, 7, fence.shape)
    Image.fromarray(np.clip(fence, 0, 255).astype(np.uint8)).save(os.path.join(TEXTURES_DIR, "plot_betonowy.png"))

    # Chodnik z szarych płyt 50 × 50 cm (okolica_sv 2011: al. Unii przy murze), kafel 2 m = 4 × 4 płyty
    S, n = 512, 4
    step = S // n
    paving = np.zeros((S, S, 3), dtype=float)
    paving[:] = (92, 92, 90)                         # spoiny
    for i in range(n):
        for j in range(n):
            tone = rng.normal(0, 7)
            paving[j * step + 2:(j + 1) * step - 1, i * step + 2:(i + 1) * step - 1] = np.array((150, 149, 145)) + tone
    yy, xx = np.mgrid[0:S, 0:S]
    for _ in range(6):                               # ciemniejsze plamy (zabrudzenia)
        cx, cy, r = rng.uniform(0, S), rng.uniform(0, S), rng.uniform(20, 70)
        paving *= 1 - 0.08 * np.clip(1 - np.hypot(xx - cx, yy - cy) / r, 0, 1)[..., None]
    paving += rng.normal(0, 4, paving.shape)
    Image.fromarray(np.clip(paving, 0, 255).astype(np.uint8)).save(os.path.join(TEXTURES_DIR, "chodnik_plyty.png"))

    # Siatka ogrodzeniowa korony (oczka rombowe, kafel 0,5 m); tło w kolorze drutu: mipmapy nie przyciemniają siatki
    N, step = 128, 16
    wire = (150, 152, 150, 255)
    img = Image.new("RGBA", (N, N), wire[:3] + (0,))
    dr = ImageDraw.Draw(img)
    for k in range(-N, 2 * N, step):
        dr.line([(k, 0), (k + N, N)], fill=wire, width=1)
        dr.line([(k, N), (k + N, 0)], fill=wire, width=1)
    img.save(os.path.join(TEXTURES_DIR, "siatka_ogrodzeniowa.png"))
    print("Zapisano tekstury wschodniej strony (al. Unii)")


def generate_entrance_textures():
    """Grafiki wejść, szczytów trybuny i ławek rezerwowych, wyprostowane ze zdjęć (ENTRANCE_GRAPHICS)."""
    for photo, quad, size, out in ENTRANCE_GRAPHICS:
        im = Image.open(os.path.join(PHOTOS_DIR, photo)).convert("RGB")
        img = _rectify(im, quad, size)
        if out == "lawka_tablica_sponsorska.png":
            img = _clean_dugout_board(img)
        img.save(os.path.join(TEXTURES_DIR, out))
    print("Zapisano grafiki wejść i szczytów trybuny")


def generate_gate_mesh_texture():
    """Siatka bram wejściowych (34dec5jwrhekegfii2gbtewomd2jvtzt.jpeg): ocynkowane pręty, oczka 5 x 20 cm, kafel 1 m."""
    W = H = 256
    wire = (170, 172, 168, 255)
    img = Image.new("RGBA", (W, H), wire[:3] + (0,))   # tło w kolorze pręta: mipmapy nie przyciemniają siatki
    draw = ImageDraw.Draw(img)
    for i in range(20):
        x = min(int(i * W / 20), W - 1)
        draw.line([(x, 0), (x, H)], fill=wire, width=2)
    for j in range(5):
        y = min(int(j * H / 5), H - 1)
        draw.line([(0, y), (W, y)], fill=wire, width=3)
    img.save(os.path.join(TEXTURES_DIR, "brama_siatka.png"))
    print("Zapisano teksturę siatki bram")


def generate_corrugated_roof_textures():
    """Generuje tekstury blachy trapezowej / falistej w kolorze białym i czerwonym ŁKS."""
    w, h = 512, 512
    # 1. Biała blacha
    img_white = Image.new("RGB", (w, h))
    # 2. Czerwona blacha ŁKS
    img_red = Image.new("RGB", (w, h))
    
    draw_w = ImageDraw.Draw(img_white)
    draw_r = ImageDraw.Draw(img_red)
    
    # Fale trapezowe wzdłuż osi Y (rozstaw przetłoczenia co 16 px)
    wave_period = 16.0
    for x in range(w):
        # Kąt przetłoczenia
        ang = (x % wave_period) / wave_period * 2.0 * math.pi
        shade = 0.5 + 0.5 * math.sin(ang)
        
        # Kolor biały (210 - 250)
        bw = int(210 + 40 * shade)
        draw_w.line([(x, 0), (x, h)], fill=(bw, bw, bw - 2))
        
        # Kolor czerwony (R: 160-220, G: 15-30, B: 20-35)
        br = int(160 + 55 * shade)
        draw_r.line([(x, 0), (x, h)], fill=(br, 22, 28))
        
    path_w = os.path.join(TEXTURES_DIR, "roof_corrugated_white.jpg")
    path_r = os.path.join(TEXTURES_DIR, "roof_corrugated_red.jpg")
    img_white.save(path_w, quality=92)
    img_red.save(path_r, quality=92)
    print(f"Zapisano tekstury blachy falistej: {path_w}, {path_r}")

def generate_floodlight_glow_sprite():
    """Generuje radialny rozbłysk światła (glow flare) dla nocnych jupiterów w Three.js."""
    size = 512
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    cx, cy = size // 2, size // 2
    r_max = size // 2
    
    for r in range(r_max, 0, -1):
        dist = r / r_max
        # Profil wykładniczy rozbłysku (oślepiające białe centrum)
        alpha = int(255 * math.exp(-dist * 4.5))
        # Delikatny błękitno-krystaliczny odcień na obrzeżach reflektora
        color = (255, 255, int(240 + 15 * (1.0 - dist)), alpha)
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=color)
        
    save_path = os.path.join(TEXTURES_DIR, "floodlight_glow.png")
    img.save(save_path)
    print(f"Zapisano sprite rozbłysku jupitera: {save_path}")

def generate_goal_net_texture():
    """
    Generuje teksturę siatki bramkarskiej z oczkami i pasami biało-czerwono-białymi
    (w stylu Ajaxu Amsterdam i barw ŁKS Łódź).
    Siatka ma transparentne oczka oraz 3 pionowe pasy:
    Lewy pas: biały (1/3 szerokości)
    Środkowy pas: czerwony ŁKS (1/3 szerokości)
    Prawy pas: biały (1/3 szerokości)
    """
    W, H = 2048, 1024
    num_cells_x = 48
    num_cells_y = 24
    
    # Inicjalizacja tła z kolorem pasów, ale z alpha = 0 (dla idealnego filtrowania mipmap bez ciemnych obwódek)
    arr = np.zeros((H, W, 4), dtype=np.uint8)
    split1 = int(W * 0.333)
    split2 = int(W * 0.667)
    
    # Kolory bazowe pasów
    WHITE_RGB = np.array([255, 255, 255], dtype=np.uint8)
    RED_RGB = np.array([235, 25, 30], dtype=np.uint8)
    
    arr[:, :split1, :3] = WHITE_RGB
    arr[:, split1:split2, :3] = RED_RGB
    arr[:, split2:, :3] = WHITE_RGB
    arr[:, :, 3] = 0 # początkowo całe tło jest przezroczyste
    
    img = Image.fromarray(arr, 'RGBA')
    draw = ImageDraw.Draw(img)
    
    dx = W / num_cells_x
    dy = H / num_cells_y
    cord_w = 8 # grubosc sznurka w pikselach
    
    WHITE_RGBA = (255, 255, 255, 255)
    RED_RGBA = (235, 25, 30, 255)
    
    # 1. Sznurki pionowe
    for i in range(num_cells_x + 1):
        x = int(i * dx)
        if x >= W: x = W - 1
        col = RED_RGBA if (split1 <= x <= split2) else WHITE_RGBA
        draw.line([(x, 0), (x, H)], fill=col, width=cord_w)
        
    # 2. Sznurki poziome
    for j in range(num_cells_y + 1):
        y = int(j * dy)
        if y >= H: y = H - 1
        draw.line([(0, y), (split1, y)], fill=WHITE_RGBA, width=cord_w)
        draw.line([(split1, y), (split2, y)], fill=RED_RGBA, width=cord_w)
        draw.line([(split2, y), (W, y)], fill=WHITE_RGBA, width=cord_w)
        
    # 3. Węzły na skrzyżowaniach
    for i in range(num_cells_x + 1):
        x = int(i * dx)
        if x >= W: x = W - 1
        col = RED_RGBA if (split1 <= x <= split2) else WHITE_RGBA
        for j in range(num_cells_y + 1):
            y = int(j * dy)
            if y >= H: y = H - 1
            draw.ellipse([(x - 4, y - 4), (x + 4, y + 4)], fill=col)
            
    save_path = os.path.join(TEXTURES_DIR, "goal_net_striped.png")
    img.save(save_path)
    print(f"Zapisano teksturę siatki bramkarskiej: {save_path}")

def generate_ball_net_texture():
    """Zielona siatka piłkochwytów za bramką południową (bloczki_na_trybunie.png): oczka 12.5 cm, kafel 1 m."""
    W = H = 512
    cells = 8
    green = (46, 140, 58, 255)
    img = Image.new("RGBA", (W, H), green[:3] + (0,))   # tło w kolorze sznurka: mipmapy nie przyciemniają siatki
    draw = ImageDraw.Draw(img)
    for i in range(cells + 1):
        c = min(int(i * W / cells), W - 1)
        draw.line([(c, 0), (c, H)], fill=green, width=4)
        draw.line([(0, c), (W, c)], fill=green, width=4)
    save_path = os.path.join(TEXTURES_DIR, "pilkochwyt_siatka.png")
    img.save(save_path)
    print(f"Zapisano teksturę siatki piłkochwytów: {save_path}")

def generate_fence_texture():
    """
    Przęsło ogrodzenia trybun (2.5 m x 2.5 m, widok_z_galery.jpg): u dołu pełne, rdzawobrązowe panele
    blachy (~0.9 m), wyżej siatka z drutu w oczka ~10 cm, rama i słupki malowane na czerwonobrązowo.
    RGB przezroczystych pikseli = kolor drutu, żeby mipmapy nie dawały ciemnych obwódek.
    """
    W = H = 256
    px_per_m = W / 2.5
    frame = np.array([118, 40, 34])
    wire = np.array([96, 70, 58])
    arr = np.zeros((H, W, 4), dtype=np.uint8)
    arr[:, :, :3] = wire
    # siatka: druty co 10 cm
    step = int(round(0.10 * px_per_m))
    for k in range(0, W, step):   # 2 px (~2 cm), żeby druty nie znikały w mipmapach przy alpha test
        arr[:, k:k + 2, 3] = 255
        arr[k:k + 2, :, 3] = 255
    # pełny panel blachy u dołu z rdzawymi zaciekami
    panel_top = H - int(0.9 * px_per_m)
    rng = np.random.default_rng(7)
    rust = np.clip(np.array([92, 52, 36]) + rng.normal(0, 9, (H - panel_top, W, 1)), 0, 255)
    streaks = (rng.random(W) < 0.08)[None, :, None] * np.linspace(0, 25, H - panel_top)[:, None, None]
    arr[panel_top:, :, :3] = np.clip(rust - streaks, 0, 255).astype(np.uint8)
    arr[panel_top:, :, 3] = 255
    # rama: górna poręcz, rygiel nad panelem, słupki na krańcach przęsła
    for (y0, y1) in [(0, 7), (panel_top - 5, panel_top)]:
        arr[y0:y1, :, :3] = frame
        arr[y0:y1, :, 3] = 255
    for (x0, x1) in [(0, 6), (W - 6, W)]:
        arr[:, x0:x1, :3] = frame
        arr[:, x0:x1, 3] = 255
    save_path = os.path.join(TEXTURES_DIR, "fence_steel_red.png")
    Image.fromarray(arr, 'RGBA').save(save_path)
    print(f"Zapisano teksturę ogrodzenia: {save_path}")


def generate_facade_texture():
    """
    Elewacja bloku z wielkiej płyty (szarości, mnożona przez kolor bloku w materiale): kafel = 2 kondygnacje
    x 4 okna (5.6 m x 6 m), okna ciemne z lekkim zróżnicowaniem, pas podokienny jaśniejszy.
    """
    W = H = 256
    rng = np.random.default_rng(11)
    arr = np.full((H, W, 3), 225, dtype=np.float32)
    floor_h, win_w = H // 2, W // 4
    for f in range(2):
        for w in range(4):
            y0 = f * floor_h + int(floor_h * 0.28)
            y1 = f * floor_h + int(floor_h * 0.78)
            x0 = w * win_w + int(win_w * 0.18)
            x1 = w * win_w + int(win_w * 0.82)
            arr[y0:y1, x0:x1] = 70 + rng.uniform(-12, 25)
        arr[f * floor_h:f * floor_h + 4] = 190      # styk płyt
    arr += rng.normal(0, 4, arr.shape)
    save_path = os.path.join(TEXTURES_DIR, "facade_blok.png")
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), 'RGB').save(save_path)
    print(f"Zapisano teksturę elewacji bloku: {save_path}")


def generate_low_facade_texture():
    """
    Elewacja niskiej zabudowy otoczenia (kamienice, biurowce, hale; mnożona przez kolor budynku w materiale):
    kafel = 2 kondygnacje x 2 okna (6 m x 6,4 m), tynk z gzymsem międzykondygnacyjnym, okna z jasną ramą.
    """
    W = H = 256
    rng = np.random.default_rng(12)
    arr = np.full((H, W, 3), 218, dtype=np.float32)
    floor_h, win_w = H // 2, W // 2
    for f in range(2):
        for w in range(2):
            y0 = f * floor_h + int(floor_h * 0.25)
            y1 = f * floor_h + int(floor_h * 0.75)
            x0 = w * win_w + int(win_w * 0.3)
            x1 = w * win_w + int(win_w * 0.7)
            arr[y0 - 3:y1 + 3, x0 - 3:x1 + 3] = 240                  # rama / opaska
            arr[y0:y1, x0:x1] = 62 + rng.uniform(-10, 22)
            arr[y0:y1, (x0 + x1) // 2 - 1:(x0 + x1) // 2 + 1] = 200   # słupek
        arr[f * floor_h + floor_h - 6:f * floor_h + floor_h] = 196     # gzyms
    arr += rng.normal(0, 5, arr.shape)
    save_path = os.path.join(TEXTURES_DIR, "facade_niska.png")
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), 'RGB').save(save_path)
    print(f"Zapisano teksturę elewacji niskiej zabudowy: {save_path}")


# Bandy na koronie łuku południowego ze zdjęć 2012 r. (sloty 4–8 atlasu, kolejność jak SOUTH_ADS
# w build_horseshoe_bowl.py). Narożniki (lewy-górny, prawy-górny, prawy-dolny, lewy-dolny) w pikselach.
CROWN_AD_PHOTOS = [
    ("il20250305_898037763_xlarge.jpg", [(101, 167), (239, 170), (239, 195), (101, 192)]),       # ATLAS ARENA
    ("il20250305_898037763_xlarge.jpg", [(793, 161), (949, 151), (949, 185), (793, 191)]),       # zardzewiała
    ("il20250305_898037763_xlarge.jpg", [(991, 146), (1177, 128), (1177, 168), (991, 181)]),     # Aquapark FALA
    ("bannery_reklamowe.jpg", [(205, 1260), (648, 1279), (648, 1354), (205, 1347)]),            # MPK-Łódź
    ("bannery_reklamowe.jpg", [(780, 1299), (1198, 1298), (1198, 1366), (780, 1366)]),          # COLORIT
]
CROWN_ADS_GRID = (2, 5)                 # kolumny, wiersze slotów 1024 x 256


def generate_crown_ads_texture():
    """
    Atlas band reklamowych z korony łuku południowego (ads_crown.png, 2048 x 1280, sloty 1024 x 256 z białym
    marginesem 8 px — tył i boki tablic próbkują lewy dolny róg slotu). Sloty 0–3: napisy odczytane
    z widok_na_zegar_u2.png (nocne zdjęcie, odtworzone czcionką); 4–8: zdjęcia (CROWN_AD_PHOTOS), każde
    rozciągnięte na cały slot — proporcje przywraca wymiar tablicy w modelu.
    """
    cols, rows_n = CROWN_ADS_GRID
    S, M = (1024, 256), 8
    img = Image.new("RGB", (cols * S[0], rows_n * S[1]), (255, 255, 255))
    rows = [
        ((250, 250, 250), [((60, 55), "KORPORACJA UBEZPIECZENIOWA", 50, (20, 30, 90)), ((300, 140), "FILAR SA", 72, (15, 15, 15))]),
        ((246, 246, 242), [((150, 60), "Nasze okna", 64, (200, 25, 30)), ((300, 140), "na Twój świat", 64, (40, 40, 40))]),
        ((22, 32, 70), [((40, 40), "RADIO TAXI", 70, (255, 255, 255)), ((520, 30), "MER-C", 96, (240, 140, 20)),
                        ((40, 150), "TEL. 650 50 50", 56, (255, 255, 255))]),
        ((250, 250, 250), [((260, 30), "OPOCZNO", 110, (200, 20, 30)), ((230, 160), "naturalna woda mineralna", 44, (60, 60, 60))]),
    ]
    slots = []
    for r, (bg, texts) in enumerate(rows):
        slot = Image.new("RGB", (S[0] - 2 * M, S[1] - 2 * M), bg)
        d = ImageDraw.Draw(slot)
        if r == 1:
            d.ellipse([32, 62, 122, 152], fill=(30, 140, 60))
        for (x, y), text, size, color in texts:
            d.text((x - M, y - M), text, font=get_font(size), fill=color)
        slots.append(slot)
    for photo, quad in CROWN_AD_PHOTOS:
        im = Image.open(os.path.join(PHOTOS_DIR, photo)).convert("RGB")
        slots.append(_rectify(im, quad, (S[0] - 2 * M, S[1] - 2 * M)))
    for i, slot in enumerate(slots):
        img.paste(slot, ((i // rows_n) * S[0] + M, (i % rows_n) * S[1] + M))
    save_path = os.path.join(TEXTURES_DIR, "ads_crown.png")
    img.save(save_path)
    print(f"Zapisano atlas band reklamowych: {save_path}")


# Bandy przy linii bocznej Galery i za bramką południową, odczytane z transmisji ŁKS – Cracovia (5.03.2012).
# Atlas ads_pitch.png 1024 x 1280: 8 wierszy po 160 px (lico 6 x 0.9 m); bandy 3 m zajmują pół wiersza.
# Klucz: (wiersz, u0, szerokość w u) — kopia PITCH_AD_SLOTS w build_horseshoe_bowl.py.
PITCH_AD_SLOTS = {'retsat': (0, 0.0, 1.0), 'verasport': (1, 0.0, 1.0), 'colorit': (2, 0.0, 1.0),
                  'tmobile': (3, 0.0, 1.0), 'ekstraklasa': (4, 0.0, 1.0), 'lkslodz': (5, 0.0, 1.0),
                  'zina': (6, 0.0, 0.5), '1908': (6, 0.5, 0.5), 'rust': (7, 0.0, 1.0)}
PITCH_AD_ROW_H = 160


def _ad_canvas(key, bg):
    row, u0, du = PITCH_AD_SLOTS[key]
    w = round(1024 * du)
    return Image.new("RGB", (w, PITCH_AD_ROW_H), bg), (round(1024 * u0), row * PITCH_AD_ROW_H)


def _lks_badge(d, cx, cy, r, fg, bg):
    """Uproszczony herb ŁKS: koło z inicjałami."""
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=bg, outline=fg, width=max(2, r // 8))
    d.text((cx, cy), "ŁKS", font=get_font(int(r * 0.8)), fill=fg, anchor="mm")


def generate_pitch_ads_texture():
    """
    Atlas band przy boisku (ads_pitch.png). Reklamy odtworzone czcionką i prostymi kształtami z kadrów
    zdjecia/mecz_lks_cracovia_2012 (nocne ujęcia TV, za niska rozdzielczość na wycinanie); wiersz 7: rdzawy
    tył blachy (widok_z_galery.jpg).
    """
    atlas = Image.new("RGB", (1024, 8 * PITCH_AD_ROW_H), (255, 255, 255))
    H = PITCH_AD_ROW_H
    italic = lambda s: ImageFont.truetype("/usr/share/fonts/liberation/LiberationSans-BoldItalic.ttf", s)
    serif = lambda s: ImageFont.truetype("/usr/share/fonts/liberation/LiberationSerif-BoldItalic.ttf", s)

    im, pos = _ad_canvas('retsat', (18, 24, 48))
    d = ImageDraw.Draw(im)
    d.polygon([(40, 125), (980, 60), (980, 80), (40, 140)], fill=(40, 70, 140))     # smuga za napisem
    d.text((512, H // 2), "RET SAT", font=italic(118), fill=(250, 200, 30), anchor="mm",
           stroke_width=4, stroke_fill=(10, 10, 10))
    atlas.paste(im, pos)

    im, pos = _ad_canvas('verasport', (250, 250, 250))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, 600, H], fill=(225, 238, 248))
    d.text((40, 30), "verasport", font=get_font(78), fill=(40, 140, 205))
    d.text((44, 112), "DOŁĄCZ DO NAS JUŻ DZIŚ", font=get_font(30), fill=(25, 50, 100))
    for k in range(3):                                         # piktogramy dyscyplin w kwadratach
        x0 = 630 + k * 128
        d.rectangle([x0, 18, x0 + 112, 142], outline=(30, 30, 30), width=4)
        cx = x0 + 56
        d.ellipse([cx - 11 + 12 * (k - 1), 36, cx + 11 + 12 * (k - 1), 58], fill=(30, 30, 30))
        d.line([(cx + 12 * (k - 1), 58), (cx, 100)], fill=(30, 30, 30), width=9)
        d.line([(cx, 100), (cx - 26, 132)], fill=(30, 30, 30), width=8)
        d.line([(cx, 100), (cx + 24, 132)], fill=(30, 30, 30), width=8)
        d.line([(cx - 30, 72 + 10 * k), (cx + 30, 66)], fill=(30, 30, 30), width=7)
    atlas.paste(im, pos)

    im, pos = _ad_canvas('colorit', (250, 250, 248))
    d = ImageDraw.Draw(im)
    for cx in (170, 854):                                      # dwa logo z liściem i podpisem DREWNO
        for k, col in enumerate([(120, 70, 30), (60, 40, 25), (170, 110, 50)]):
            a = math.radians(-60 + 60 * k)
            px, py = cx + 26 * math.sin(a), 50 - 22 * math.cos(a)
            d.ellipse([px - 13, py - 20, px + 13, py + 20], fill=col)
        d.text((cx, 100), "COLORIT", font=get_font(58), fill=(55, 55, 60), anchor="mm")
        d.text((cx, 138), "DREWNO", font=get_font(20), fill=(90, 90, 90), anchor="mm")
    for k, col in enumerate([(150, 100, 55), (95, 70, 45), (185, 140, 90)]):   # próbki drewna
        cx = 400 + k * 112
        d.ellipse([cx - 48, 32, cx + 48, 128], fill=col, outline=(70, 50, 30), width=4)
        for j in range(4):
            d.arc([cx - 40 + j * 8, 40 + j * 8, cx + 40 - j * 8, 120 - j * 8], 200, 340, fill=(60, 40, 25), width=2)
    atlas.paste(im, pos)

    im, pos = _ad_canvas('tmobile', (226, 0, 116))
    d = ImageDraw.Draw(im)
    for k, x in enumerate([180, 250, 320, 390, 460, 690, 760]):    # 5 kropek, T, 2 kropki
        d.rectangle([x - 16, 64, x + 16, 96], fill=(255, 255, 255))
    d.rectangle([520, 36, 640, 62], fill=(255, 255, 255))
    d.rectangle([564, 36, 596, 140], fill=(255, 255, 255))
    d.rectangle([520, 36, 534, 76], fill=(255, 255, 255))
    d.rectangle([626, 36, 640, 76], fill=(255, 255, 255))
    atlas.paste(im, pos)

    im, pos = _ad_canvas('ekstraklasa', (248, 248, 248))
    d = ImageDraw.Draw(im)
    d.rectangle([150, 30, 250, 130], fill=(226, 0, 116))
    d.text((200, 82), "T", font=get_font(90), fill=(255, 255, 255), anchor="mm")
    d.ellipse([280, 22, 396, 138], fill=(255, 255, 255), outline=(150, 190, 40), width=6)
    d.pieslice([280, 22, 396, 138], 200, 290, fill=(140, 195, 40))
    d.pieslice([280, 22, 396, 138], 20, 110, fill=(230, 215, 40))
    d.text((430, 80), "EKSTRAKLASA", font=get_font(72), fill=(110, 110, 115), anchor="lm")
    atlas.paste(im, pos)

    im, pos = _ad_canvas('lkslodz', (250, 250, 248))
    d = ImageDraw.Draw(im)
    d.polygon([(40, 22), (130, 22), (130, 100), (85, 140), (40, 100)], fill=(200, 25, 35))   # tarcza herbu
    d.rectangle([40, 62, 130, 82], fill=(255, 255, 255))
    d.text((575, H // 2), "www.lkslodz.pl", font=serif(96), fill=(200, 25, 35), anchor="mm")
    atlas.paste(im, pos)

    im, pos = _ad_canvas('zina', (15, 15, 18))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([18, 24, 494, 136], radius=18, outline=(240, 240, 240), width=6)
    d.polygon([(60, 50), (140, 50), (100, 110), (150, 110), (140, 124), (50, 124), (92, 64), (54, 64)],
              fill=(240, 240, 240))
    d.text((300, 84), "zina", font=italic(104), fill=(240, 240, 240), anchor="mm")
    atlas.paste(im, pos)

    im, pos = _ad_canvas('1908', (30, 30, 32))
    d = ImageDraw.Draw(im)
    _lks_badge(d, 90, 80, 56, (200, 25, 35), (245, 245, 245))
    d.text((320, 84), "1908", font=serif(118), fill=(245, 245, 245), anchor="mm")
    atlas.paste(im, pos)

    rng = np.random.default_rng(23)
    rust = np.clip(np.array([88, 54, 34]) + rng.normal(0, 12, (H, 1024, 1)), 0, 255)
    streaks = (rng.random(1024) < 0.1)[None, :, None] * np.linspace(0, 30, H)[:, None, None]
    atlas.paste(Image.fromarray(np.clip(rust - streaks, 0, 255).astype(np.uint8), 'RGB'), (0, 7 * H))

    atlas.save(os.path.join(TEXTURES_DIR, "ads_pitch.png"))
    print("Zapisano atlas band przy boisku: ads_pitch.png")


# Flagi kibiców na siatce Galery (tryb „Kibice”, src/fans.ts), od północy. Prostokąty (x0, y0, x1, y1)
# w klatkach transmisji ŁKS – Cracovia (zdjecia/mecz_lks_cracovia_2012/klatka_<sekunda>s.png).
# Kolejność slotów atlasu = FLAGS w src/fans.ts.
FAN_FLAGS = [
    ("klatka_732s.png", (3, 108, 265, 205)),        # KOZINY
    ("klatka_700s.png", (93, 118, 557, 213)),       # ŁKS ŁÓDŹ — Fan Club Włocławek
    ("klatka_700s.png", (573, 128, 1523, 252)),     # FORZA ŁKS — Dopóki jesteśmy my / ŁKS nie zginie
    ("klatka_736s.png", (138, 150, 605, 248)),      # BAŁUTY Fan Club
    ("klatka_736s.png", (608, 145, 808, 222)),      # UŁŁ
    ("klatka_736s.png", (872, 135, 1232, 218)),     # TEOFILÓW
    ("klatka_736s.png", (1238, 132, 1458, 213)),    # Hell's Boys Stare Polesie
    ("klatka_656s.png", (412, 135, 612, 220)),      # flaga z herbem
    ("klatka_656s.png", (612, 127, 775, 223)),      # ŻABIENIEC
    ("klatka_656s.png", (780, 120, 1012, 227)),     # ŁKS ŁÓDŹ POLSKA
]


def _night_to_day(im):
    """
    Kadr spod jupiterów do światła dziennego: rozciągnięcie poziomów osobno w każdym kanale. Czarny punkt na
    1. percentylu; biały ze średniej najjaśniejszych nienasyconych pikseli (biel materiału), nie z percentyla
    kanału — w R ten łapałby czerwień i biel wpadałaby w cyjan. Biel staje się neutralnie biała, a w czerwieni
    kanały G i B zostają przy zerze, więc napisy nie bledną jak przy zwykłym rozjaśnieniu. Potem lekkie
    podbicie nasycenia.
    """
    a = np.asarray(im, dtype=np.float32)
    lo = np.percentile(a, 1, axis=(0, 1))
    lum, sat = a.mean(axis=2), a.max(axis=2) - a.min(axis=2)
    neutral = sat < 40
    hi = a[neutral & (lum >= np.percentile(lum[neutral], 90))].mean(axis=0) if neutral.sum() > 100 \
        else np.percentile(a, 97, axis=(0, 1))
    a = np.clip((a - lo) / np.maximum(hi - lo, 1.0) * 248.0, 0, 255)
    return ImageEnhance.Color(Image.fromarray(a.astype(np.uint8), 'RGB')).enhance(1.15)


def generate_fan_flags_texture():
    """Atlas flag kibiców (fan_flags.jpg, ładowany przez src/fans.ts; 2 x 5 slotów 1024 x 256): każda rozciągnięta na slot, proporcje daje siatka."""
    S = (1024, 256)
    atlas = Image.new("RGB", (2 * S[0], 5 * S[1]), (240, 240, 240))
    for i, (frame, (x0, y0, x1, y1)) in enumerate(FAN_FLAGS):
        im = Image.open(os.path.join(PHOTOS_DIR, "mecz_lks_cracovia_2012", frame)).convert("RGB")
        flag = im.crop((x0, y0, x1, y1)).resize(S, Image.Resampling.LANCZOS)
        atlas.paste(_night_to_day(flag), ((i // 5) * S[0], (i % 5) * S[1]))
    atlas.save(os.path.join(TEXTURES_DIR, "fan_flags.jpg"), quality=88)
    print("Zapisano atlas flag kibiców: fan_flags.jpg")


# Tekstury ładowane bezpośrednio przez Three.js; reszta trafia do aplikacji wyłącznie w GLB
RUNTIME_TEXTURES = ["floodlight_glow.png", "fan_flags.jpg"]


def sync_to_public():
    """Kopiuje do public/assets/textures tylko tekstury używane w runtime przez src/main.ts."""
    import shutil
    pub_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "assets", "textures")
    os.makedirs(pub_dir, exist_ok=True)
    for name in RUNTIME_TEXTURES:
        shutil.copy2(os.path.join(TEXTURES_DIR, name), os.path.join(pub_dir, name))
    print(f"Zsynchronizowano tekstury runtime do: {pub_dir}")

SOUTH_BANNERS = ['lech', 'hotel_boss', 'centrum_biletow', 'swspiz', 'angora']   # kolejność w atlasie (2 kolumny)
SOUTH_BANNER_SIZE = (640, 128)                                                 # baner 5 × 1 m


def generate_south_entrance_textures():
    """Wejście południowe od Bandurskiego (zdjecia/okolica_sv: Street View 09.2011): banery na ogrodzeniu odtworzone
    czcionką i prostymi kształtami (zrzuty za małe na wycinanie, jak bandy), przęsło ogrodzenia z prętów (alfa)
    i plakaty na słupie ogłoszeniowym."""
    W, H = SOUTH_BANNER_SIZE
    atlas = Image.new("RGB", (2 * W, 3 * H), (240, 240, 240))
    italic = lambda s: ImageFont.truetype("/usr/share/fonts/liberation/LiberationSans-BoldItalic.ttf", s)
    serif = lambda s: ImageFont.truetype("/usr/share/fonts/liberation/LiberationSerif-BoldItalic.ttf", s)

    def canvas(key, bg):
        k = SOUTH_BANNERS.index(key)
        return Image.new("RGB", (W, H), bg), ((k % 2) * W, (k // 2) * H)

    im, pos = canvas('lech', (12, 92, 48))
    d = ImageDraw.Draw(im)
    d.ellipse([20, 14, 120, 114], outline=(235, 235, 220), width=6)
    d.text((70, 64), "L", font=serif(64), fill=(235, 235, 220), anchor="mm")
    d.text((370, 54), "LECH", font=italic(84), fill=(250, 250, 245), anchor="mm", stroke_width=3, stroke_fill=(5, 50, 25))
    d.text((370, 108), "PREMIUM", font=get_font(22), fill=(225, 205, 120), anchor="mm")
    atlas.paste(im, pos)

    im, pos = canvas('hotel_boss', (248, 248, 246))
    d = ImageDraw.Draw(im)
    d.rectangle([150, 8, 490, 92], fill=(22, 110, 60))
    d.polygon([(290, 20), (305, 2), (320, 20), (335, 2), (350, 20)], fill=(230, 200, 60))   # korona
    d.text((320, 58), "Hotel Boss", font=serif(54), fill=(255, 255, 255), anchor="mm")
    d.text((320, 110), "www.hotelboss.pl", font=get_font(20), fill=(40, 90, 60), anchor="mm")
    atlas.paste(im, pos)

    im, pos = canvas('centrum_biletow', (28, 52, 140))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, W, 10], fill=(220, 30, 40))
    d.text((320, 42), "CENTRUM BILETÓW", font=get_font(44), fill=(255, 255, 255), anchor="mm")
    d.text((320, 82), "w Atlas Arenie", font=get_font(30), fill=(255, 255, 255), anchor="mm")
    d.text((320, 112), "WEJŚCIE NR 1", font=get_font(18), fill=(200, 210, 240), anchor="mm")
    atlas.paste(im, pos)

    im, pos = canvas('swspiz', (26, 34, 78))
    d = ImageDraw.Draw(im)
    d.ellipse([12, 14, 112, 114], fill=(245, 245, 245))
    d.rectangle([40, 44, 84, 84], outline=(26, 34, 78), width=5)
    d.text((126, 34), "SPOŁECZNA WYŻSZA SZKOŁA", font=get_font(24), fill=(255, 255, 255), anchor="lm")
    d.text((126, 68), "PRZEDSIĘBIORCZOŚCI I ZARZĄDZANIA", font=get_font(16), fill=(255, 255, 255), anchor="lm")
    d.text((126, 102), "www.swspiz.pl", font=get_font(18), fill=(190, 200, 230), anchor="lm")
    d.rectangle([500, 26, 628, 100], fill=(236, 222, 190))
    d.text((564, 50), "Bezpłatne", font=get_font(22), fill=(30, 30, 50), anchor="mm")
    d.text((564, 78), "studia", font=get_font(22), fill=(30, 30, 50), anchor="mm")
    atlas.paste(im, pos)

    im, pos = canvas('angora', (250, 250, 250))
    d = ImageDraw.Draw(im)
    d.rectangle([4, 4, W - 5, H - 5], outline=(60, 60, 60), width=3)
    d.text((320, 64), "ANGORA", font=serif(80), fill=(40, 40, 40), anchor="mm")
    atlas.paste(im, pos)
    atlas.save(os.path.join(TEXTURES_DIR, "banery_poludnie.png"))

    # Przęsło ogrodzenia z pionowych prętów co 12 cm (kafel 2 × 2 m), dwie poprzeczki; reszta przezroczysta
    N = 512
    fence = Image.new("RGBA", (N, N), (112, 116, 118, 0))
    d = ImageDraw.Draw(fence)
    steel = (112, 116, 118, 255)
    for x in range(8, N, 31):
        d.rectangle([x, 0, x + 3, N], fill=steel)
    for y in (18, N - 30):
        d.rectangle([0, y, N, y + 9], fill=steel)
    fence.save(os.path.join(TEXTURES_DIR, "ogrodzenie_pretowe.png"))

    # Plakaty na słupie ogłoszeniowym: obwód 3,5 m × wysokość 2,4 m, naklejki w kilku warstwach
    rng = np.random.default_rng(11)
    posters = Image.new("RGB", (700, 480), (205, 200, 185))
    d = ImageDraw.Draw(posters)
    palette = [(220, 60, 50), (240, 200, 40), (40, 90, 170), (245, 245, 240), (30, 30, 30), (90, 160, 80),
               (230, 120, 40), (180, 60, 140)]
    for _ in range(40):
        w, h = rng.integers(90, 220), rng.integers(110, 260)
        x, y = rng.integers(-40, 700), rng.integers(-40, 480)
        c = palette[rng.integers(len(palette))]
        d.rectangle([x, y, x + w, y + h], fill=c)
        d.rectangle([x + 10, y + 12, x + w - 10, y + 12 + h // 5], fill=tuple(255 - v for v in c))
    posters.filter(ImageFilter.GaussianBlur(0.8)).save(os.path.join(TEXTURES_DIR, "slup_plakaty.png"))


UNDERPASS_TEX_M = (16.0, 2.75)          # graffiti_przejscie.png: długość × wysokość ściany [m]


def generate_underpass_graffiti_texture():
    """Ściana przejścia podziemnego pod al. Bandurskiego: brudny tynk z cokołem i graffiti kibiców ŁKS (napisy
    narysowane czcionką w stylu wrzutów: kontur, cień 3D, zacieki farby; tagi odręczną kreską). Bez cudzych zdjęć."""
    W, H = 2048, 352
    rng = np.random.default_rng(1908)
    yy, xx = np.mgrid[0:H, 0:W]
    wall = np.zeros((H, W, 3), dtype=float)
    wall[:] = (196, 192, 180)
    wall *= (0.92 + 0.08 * np.sin(xx / 37.0 + np.sin(yy / 23.0)))[..., None]       # nierówny tynk
    wall[H - 60:] = (120, 118, 112)                                                 # cokół
    wall *= (1 - 0.35 * np.clip((yy - (H - 140)) / 140, 0, 1) ** 2)[..., None]     # brud przy posadzce
    wall += rng.normal(0, 6, wall.shape)
    img = Image.fromarray(np.clip(wall, 0, 255).astype(np.uint8)).convert("RGBA")

    black = lambda s: ImageFont.truetype("/usr/share/fonts/noto/NotoSans-Black.ttf", s)
    cond = lambda s: ImageFont.truetype("/usr/share/fonts/noto/NotoSans-ExtraCondensedBlackItalic.ttf", s)
    red, white, dark = (200, 24, 34), (244, 242, 236), (22, 20, 22)

    def piece(text, font, cx, cy, fill, outline, shadow, angle=0.0, drips=True):
        """Wrzut: cień 3D, gruby kontur, wypełnienie z jaśniejszym pasem, zacieki; obrócony o angle."""
        layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        for k in range(10, 0, -2):
            d.text((cx + k, cy + k), text, font=font, fill=shadow, anchor="mm", stroke_width=10, stroke_fill=shadow)
        d.text((cx, cy), text, font=font, fill=fill, anchor="mm", stroke_width=10, stroke_fill=outline)
        box = d.textbbox((cx, cy), text, font=font, anchor="mm")
        hi = tuple(min(255, v + 50) for v in fill)
        band = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        ImageDraw.Draw(band).text((cx, cy), text, font=font, fill=hi + (255,), anchor="mm")
        mask = Image.new("L", (W, H), 0)
        ImageDraw.Draw(mask).rectangle([box[0], box[1], box[2], box[1] + (box[3] - box[1]) // 3], fill=255)
        layer.paste(band, (0, 0), Image.composite(band, Image.new("RGBA", (W, H)), mask).split()[3])
        if drips:
            for _ in range(int((box[2] - box[0]) / 40)):
                x = int(rng.uniform(box[0] + 10, box[2] - 10))
                L = int(rng.uniform(12, 60))
                d.line([(x, box[3] - 14), (x, box[3] - 14 + L)], fill=outline, width=int(rng.integers(3, 6)))
                d.ellipse([x - 4, box[3] - 14 + L - 4, x + 4, box[3] - 14 + L + 4], fill=outline)
        if angle:
            layer = layer.rotate(angle, center=(cx, cy), resample=Image.BICUBIC)
        img.alpha_composite(layer)

    # pasy w barwach klubu (czerwony-biały-czerwony) przez całą ścianę nad cokołem
    d = ImageDraw.Draw(img)
    for k, c in enumerate((red, white, red)):
        d.rectangle([0, H - 84 + k * 8, W, H - 77 + k * 8], fill=c + (255,))
    piece("ŁKS", black(170), 230, 140, red, white, dark, -4)
    piece("GALERA", cond(130), 690, 150, white, red, dark, 3)
    piece("ŁKS ŁÓDŹ", black(90), 1160, 100, (250, 250, 250), dark, red, -2)
    piece("1908", cond(150), 1560, 160, red, dark, (90, 10, 15), 5)
    piece("RYCERZE WIOSNY", cond(60), 1150, 232, red, white, dark, 0, drips=False)
    piece("ŁKS", cond(120), 1890, 140, white, red, dark, -7)
    for _ in range(9):                                            # tagi: odręczne zygzaki markerem
        x, y = rng.uniform(0, W), rng.uniform(40, H - 100)
        pts = [(x + i * rng.uniform(6, 14), y + rng.uniform(-14, 14)) for i in range(int(rng.integers(5, 12)))]
        c = [dark, (30, 60, 150), red, (20, 110, 60)][int(rng.integers(4))]
        d.line(pts, fill=c + (230,), width=int(rng.integers(3, 6)), joint="curve")
    img.convert("RGB").filter(ImageFilter.GaussianBlur(0.6)).save(os.path.join(TEXTURES_DIR, "graffiti_przejscie.png"))


KALISKA_FACADE_M = (6.0, 8.0)           # kaliska_elewacja.png: moduł elewacji (szerokość, wysokość) [m]
KALISKA_GLASS_M = 3.0                   # kaliska_szklo.png: kafel przeszklenia [m]
TRAIN_TEX_M = 21.0                      # pociag_pr.png: długość wagonu [m]


def generate_kaliska_textures():
    """Dworzec Łódź Kaliska (zdjecia/kaliska_commons: Wikimedia Commons 2005–2015, wyłącznie wzór): elewacja z kremowego
    tynku z pasami okien w turkusowych ramach, przeszklenie portalu i świetlika (turkusowe szprosy na niebieskawym
    szkle), napis „ŁÓDŹ KALISKA” na dach (alfa), bok zespołu trakcyjnego w barwach Przewozów Regionalnych z 2012 r."""
    rng = np.random.default_rng(1994)
    teal, cream = (38, 128, 122), (226, 220, 200)
    # elewacja: 6 × 8 m (64 px/m): cokół, okna parteru 2,6 m, gzyms, okna piętra 1,8 m, attyka
    W, H = 384, 512
    im = Image.new("RGB", (W, H), cream)
    d = ImageDraw.Draw(im)
    d.rectangle([0, H - 32, W, H], fill=(150, 146, 136))
    for (y0, y1) in ((H - 32 - 166, H - 40), (H - 32 - 166 - 64 - 116, H - 32 - 166 - 64)):
        d.rectangle([24, y0, W - 24, y1], fill=teal)
        for k in range(4):
            x0 = 30 + k * (W - 60) // 4
            x1 = 30 + (k + 1) * (W - 60) // 4 - 6
            d.rectangle([x0, y0 + 6, x1, y1 - 6], fill=(70, 96, 112))
            d.rectangle([x0, y0 + 6, x1, y0 + (y1 - y0) // 3], fill=(96, 124, 138))      # odbicie nieba
    d.rectangle([0, H - 32 - 166 - 30, W, H - 32 - 166 - 18], fill=(206, 200, 182))      # gzyms
    arr = np.asarray(im, float) + rng.normal(0, 4, (H, W, 3))
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(os.path.join(TEXTURES_DIR, "kaliska_elewacja.png"))
    # przeszklenie: kafel 3 m, szprosy co 1 m i rygle co 1,5 m
    N = 192
    im = Image.new("RGB", (N, N), (92, 132, 150))
    d = ImageDraw.Draw(im)
    for k in range(N):
        t = k / N
        d.line([(0, k), (N, k)], fill=(int(120 - 40 * t), int(156 - 36 * t), int(170 - 30 * t)))
    for x in range(0, N, 64):
        d.rectangle([x, 0, x + 5, N], fill=teal)
    for y in range(0, N, 96):
        d.rectangle([0, y, N, y + 5], fill=teal)
    im.save(os.path.join(TEXTURES_DIR, "kaliska_szklo.png"))
    # napis na dach: niebieskie litery z ciemniejszym konturem, tło przezroczyste
    im = Image.new("RGBA", (1024, 128), (24, 40, 110, 0))
    d = ImageDraw.Draw(im)
    d.text((512, 66), "ŁÓDŹ KALISKA", font=ImageFont.truetype("/usr/share/fonts/noto/NotoSans-Black.ttf", 104),
           fill=(24, 40, 110, 255), anchor="mm", stroke_width=2, stroke_fill=(12, 22, 70, 255))
    im.save(os.path.join(TEXTURES_DIR, "kaliska_napis.png"))
    # bok wagonu 21 m × 4 m (48 px/m): biały pudło, czerwony pas dolny, ciemne okna, szare podwozie, drzwi
    W, H = 1008, 192
    im = Image.new("RGB", (W, H), (236, 236, 232))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 150, W, H], fill=(60, 60, 64))                 # podwozie
    d.rectangle([0, 122, W, 150], fill=(196, 24, 36))              # czerwony pas
    d.rectangle([0, 0, W, 14], fill=(150, 152, 156))               # dach
    for x0 in range(40, W - 60, 74):                               # okna
        if any(dx - 66 < x0 < dx + 72 for dx in (300, 640)):        # nie na drzwiach
            continue
        d.rounded_rectangle([x0, 46, x0 + 60, 98], 6, fill=(40, 48, 58))
    for x0 in (300, 640):                                          # drzwi
        d.rectangle([x0, 34, x0 + 66, 150], fill=(196, 24, 36))
        d.rectangle([x0 + 6, 44, x0 + 30, 100], fill=(40, 48, 58))
        d.rectangle([x0 + 36, 44, x0 + 60, 100], fill=(40, 48, 58))
    d.text((150, 112), "PRZEWOZY REGIONALNE", font=get_font(16), fill=(196, 24, 36), anchor="mm")
    im.save(os.path.join(TEXTURES_DIR, "pociag_pr.png"))


TRACK_TEX_M = (3.0, 2.4)                # tory.png: szerokość podsypki × okres wzdłuż toru [m] (4 podkłady co 0,6 m)


def generate_track_textures():
    """Podsypka z tłucznia z betonowymi podkładami (kafel 3 × 2,4 m) i tablica peronowa (biała, granatowy napis)."""
    rng = np.random.default_rng(57)
    W, H = 192, 154                                         # 64 px/m
    arr = rng.normal(118, 18, (H, W, 1)) * np.array([1.0, 0.97, 0.92])
    arr += rng.normal(0, 6, (H, W, 3))
    arr[:, :10] *= 0.8                                       # brzegi podsypki ciemniejsze
    arr[:, -10:] *= 0.8
    for k in range(4):                                       # podkłady 2,6 × 0,25 m
        y0 = int(k * H / 4 + 8)
        arr[y0:y0 + 16, 13:W - 13] = np.array((150, 148, 142)) + rng.normal(0, 5, (16, W - 26, 3))
        arr[y0 + 14:y0 + 16, 13:W - 13] *= 0.7
    arr[:, 50:54] *= 0.6                                     # rdza pod szynami
    arr[:, W - 54:W - 50] *= 0.6
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(os.path.join(TEXTURES_DIR, "tory.png"))

    im = Image.new("RGB", (512, 128), (245, 245, 242))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, 511, 127], outline=(20, 36, 90), width=8)
    d.line([(200, 8), (200, 120)], fill=(20, 36, 90), width=5)
    d.text((104, 64), "peron", font=get_font(44), fill=(20, 36, 90), anchor="mm")
    d.text((356, 64), "ŁÓDŹ KALISKA", font=get_font(40), fill=(20, 36, 90), anchor="mm")
    im.save(os.path.join(TEXTURES_DIR, "tablica_peronowa.png"))
    im = Image.new("RGB", (128, 128), (30, 30, 34))
    d = ImageDraw.Draw(im)
    d.ellipse([6, 6, 122, 122], fill=(248, 248, 244))
    for k in range(12):
        a = math.radians(k * 30)
        d.line([(64 + 50 * math.sin(a), 64 - 50 * math.cos(a)), (64 + 56 * math.sin(a), 64 - 56 * math.cos(a))],
               fill=(20, 20, 20), width=4)
    d.line([(64, 64), (64 + 26, 64 - 30)], fill=(20, 20, 20), width=6)       # 10:10
    d.line([(64, 64), (64 - 40, 64 - 18)], fill=(20, 20, 20), width=4)
    im.save(os.path.join(TEXTURES_DIR, "zegar_peronowy.png"))


if __name__ == "__main__":
    generate_pitch_texture()
    generate_fascia_banner()
    generate_clock_face()
    generate_scoreboard_textures()
    generate_przeplatanka_texture()
    generate_mural_texture()
    generate_block_graffiti_atlas()
    generate_corrugated_roof_textures()
    generate_floodlight_glow_sprite()
    generate_goal_net_texture()
    generate_ball_net_texture()
    generate_gate_mesh_texture()
    generate_entrance_textures()
    generate_vip_step_textures()
    generate_cobble_texture()
    generate_east_exterior_textures()
    generate_fence_texture()
    generate_facade_texture()
    generate_low_facade_texture()
    generate_crown_ads_texture()
    generate_pitch_ads_texture()
    generate_fan_flags_texture()
    generate_south_entrance_textures()
    generate_underpass_graffiti_texture()
    generate_kaliska_textures()
    generate_track_textures()
    sync_to_public()
    print("Wszystkie tekstury wygenerowane i zsynchronizowane pomyślnie!")
