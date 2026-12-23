# Tekstury strojów (własny rysunek, bez zdjęć; zdjęcia tylko jako wzór):
# - ŁKS, sezon mistrzowski 1997/98 (zdjęcia meczowe 1998, replika koszulki): biała koszulka z niebieskim rombem ATLAS,
#   czarno-białą i czerwono-białą szachownicą wzdłuż boków, czerwonymi bokami, paskami na barkach i czarno-białym
#   kołnierzem w serek; czerwone spodenki, białe getry;
# - Widzew, koszulka wyjazdowa z drugiej połowy lat 90. (zdjęcie koszulki Bakoma): żółta z czarnym pasem na piersi,
#   napisem Bakoma, trzema paskami na barkach i czarnym kołnierzem; czarne spodenki, żółte getry.
#   python3 tools/players/kit_textures.py build/players     → build/players/kits/<klub>/*.png
# Koszulka: 1024², lewa połowa przód, prawa tył, rzut na płaszczyznę czołową w metrach (X w prawo patrząc na zawodnika,
# Z w górę od dołu koszulki). tools/players/build_players.py mapuje na to UV z wymiarów ciała (KIT_* niżej).
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

# zakres rzutu (m): połowa szerokości i wysokość od dołu koszulki; build_players.py czyta te same liczby
KIT_HALF = 0.30
KIT_Z0, KIT_Z1 = -0.04, 0.62
SIZE = 1024

WHITE = (240, 240, 236)
RED = (200, 22, 38)
BLUE = (22, 74, 168)
BLACK = (22, 22, 24)
FONT = "/usr/share/fonts/noto/NotoSans-CondensedBlack.ttf"
# nazwiska na plecach: składy z src/squads.json (wspólne z grą: znacznik sterowanego zawodnika)
import json  # noqa: E402
import shutil  # noqa: E402
SQUADS = {k: v for k, v in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../src/squads.json"),
                                            encoding="utf-8")).items() if not k.startswith("_")}
HERE = os.path.dirname(os.path.abspath(__file__))
CREST = os.path.join(HERE, "przeplatanka.png")             # herb ŁKS, czerwony na białym
CREST_WIDZEW = os.path.join(HERE, "herb_widzew.png")       # herb Widzewa, RGBA
YELLOW = (240, 204, 34)
YELLOW_DARK = (233, 196, 30)
NAVY = (26, 42, 96)

# wymiary w metrach na „przeciętnym” zawodniku (koszulka od dołu do szyi ok. 0,56 m, pół klatki ok. 0,17 m)
NECK = 0.56
ARMPIT = 0.40
PANEL = 0.150        # czerwony bok od |X|
BAND = 0.046         # szachownica: dwie kolumny po 0,023
SQUARE = 0.023


def grid():
    """współrzędne (X, Z) środków pikseli jednej połowy (512 × 1024)"""
    w = SIZE // 2
    x = (np.arange(w) + 0.5) / w * 2 * KIT_HALF - KIT_HALF
    z = KIT_Z1 - (np.arange(SIZE) + 0.5) / SIZE * (KIT_Z1 - KIT_Z0)
    return np.meshgrid(x, z)


def to_px(x, z):
    w = SIZE // 2
    return ((x + KIT_HALF) / (2 * KIT_HALF) * w, (KIT_Z1 - z) / (KIT_Z1 - KIT_Z0) * SIZE)


def front(base=WHITE, side=RED, check=RED, crest_color=RED):
    """`base`, `side`, `check`, `crest_color`: kolory wariantów (KITS_EXTRA); domyślnie biała koszulka"""
    X, Z = grid()
    img = np.empty(X.shape + (3,), np.uint8)
    img[:] = base
    ax = np.abs(X)
    body = (Z >= 0) & (Z < ARMPIT)
    # czerwone boki
    img[body & (ax > PANEL)] = side
    # szachownica wzdłuż boku, lekko zbiegająca się ku górze (repliki: od dołu koszulki pod pachę i wyżej, w pasy)
    inner = PANEL - BAND + 0.018 * (Z / ARMPIT)
    col = (ax - inner) / SQUARE
    row = np.floor(Z / SQUARE)
    band = body & (col >= 0) & (col < 2) & (ax <= PANEL + 0.018 * (Z / ARMPIT))
    dark = ((np.floor(col) + row) % 2) == 0
    img[band & (col < 1) & dark] = BLACK
    img[band & (col >= 1) & dark] = check
    # falujące czarno-białe paski: ukośny pas od kołnierza do szczytu szachownicy (na zewnątrz od niego biel barku)
    t = np.clip((Z - ARMPIT) / (NECK - ARMPIT), 0, 1)
    c_in = (PANEL - BAND + 0.018) * (1 - t) + 0.075 * t      # wewnętrzna krawędź: od szachownicy do kołnierza
    up = (Z >= ARMPIT - 0.01) & (Z < NECK + 0.01) & (ax > c_in) & (ax < c_in + 0.075)
    wave = np.floor((Z + 0.005 * np.sin(X * 60)) / 0.0145) % 2 == 0
    img[up] = WHITE
    img[up & wave] = BLACK
    # czerwony bok przechodzi pod pachą w wąski pas wzdłuż szwu rękawa
    img[(Z >= ARMPIT) & (Z < ARMPIT + 0.05) & (ax > PANEL + 0.01)] = side
    # pod spodem (Z < 0): czysta biel — tu UV rękawów (build_players.py)
    img[Z < 0] = base
    im = Image.fromarray(img)
    d = ImageDraw.Draw(im)
    # romb ATLAS z czerwonym „dachem”
    cx, cz, r = 0.0, 0.29, 0.105
    d.polygon([to_px(cx, cz + r), to_px(cx + r, cz), to_px(cx, cz - r), to_px(cx - r, cz)], fill=BLUE)
    roof = cz + 0.045
    k = (cz + r - roof) / r            # szerokość rombu na wysokości dachu
    d.polygon([to_px(cx, cz + r - 0.006), to_px(cx + r * k * 0.92, roof), to_px(cx - r * k * 0.92, roof)], fill=RED)
    d.line([to_px(cx - r * k * 0.95, roof - 0.004), to_px(cx + r * k * 0.95, roof - 0.004)], fill=WHITE, width=3)
    text(d, "ATLAS", cx, cz - 0.012, 0.042, WHITE)
    # herb (Przeplatanka) na lewej piersi zawodnika, czyli po prawej patrząc na niego
    crest(im, 0.082, ARMPIT + 0.06, 0.072, crest_color)
    collar(d, front=True)
    return im


def back(number=None, fill=RED, edge=BLACK, base=WHITE, stripe=WHITE, name=None):
    X, Z = grid()
    img = np.empty(X.shape + (3,), np.uint8)
    img[:] = base
    im = Image.fromarray(img)
    d = ImageDraw.Draw(im)
    collar(d, front=False, stripe=stripe)
    if number is not None:
        # numer jak na replice: czerwony z obwódką, ok. 24 cm; nad nim nazwisko
        names(d, number, name, fill, edge)
    return im


def names(d, number, name, fill, edge=None):
    """numer na plecach; z nazwiskiem: numer niżej i mniejszy, nazwisko wersalikami łukiem nad nim"""
    if not name:
        text(d, str(number), 0.0, 0.31, 0.24, fill, edge)
        return
    text(d, str(number), 0.0, 0.265, 0.21, fill, edge)
    text(d, name.upper(), 0.0, 0.452, 0.046, fill, edge, max_w=0.27, ring=5)


def collar(d, front, stripe=WHITE, color=BLACK):
    """kołnierz w serek z przodu, prosty z tyłu: czarny (`color`) z prążkiem"""
    if front:
        pts = [(-0.085, NECK + 0.01), (0.0, NECK - 0.085), (0.085, NECK + 0.01)]
    else:
        pts = [(-0.09, NECK - 0.005), (0.0, NECK - 0.02), (0.09, NECK - 0.005)]
    px = [to_px(x, z) for x, z in pts]
    d.line(px, fill=color, width=26, joint="curve")
    d.line(px, fill=stripe, width=6, joint="curve")


def text(d, s, x, z, h, fill, edge=None, max_w=None, ring=9):
    """napis wyśrodkowany w (x, z), wysokość wersalików h (m), z obwódką `edge`; najwyżej `max_w` m szeroki"""
    hpx = h / (KIT_Z1 - KIT_Z0) * SIZE
    f = ImageFont.truetype(FONT, int(hpx * 1.38))
    l, t, r, b = d.textbbox((0, 0), s, font=f)
    img = Image.new("L", (r - l + 12, b - t + 12), 0)
    ImageDraw.Draw(img).text((6 - l, 6 - t), s, font=f, fill=255)
    if edge is not None:
        from PIL import ImageFilter
        ring = img.filter(ImageFilter.MaxFilter(ring))
    # (piksele niekwadratowe: 512 px na 0,6 m w poziomie, 1024 na 0,66 m w pionie)
    sx = (SIZE // 2) / (2 * KIT_HALF) / (SIZE / (KIT_Z1 - KIT_Z0))
    w = img.width * sx
    if max_w is not None:
        w = min(w, max_w / (2 * KIT_HALF) * (SIZE // 2))
    img = img.resize((max(1, int(w)), img.height), Image.LANCZOS)
    cx, cy = to_px(x, z)
    at = (int(cx - img.width / 2), int(cy - img.height / 2))
    if edge is not None:
        ring = ring.resize(img.size, Image.LANCZOS)
        d._image.paste(Image.new("RGB", img.size, edge), at, ring)
    d._image.paste(Image.new("RGB", img.size, fill), at, img)


def crest(im, x, z, h, color=RED):
    """herb z pliku (czerwone piksele jako maska) wyśrodkowany w (x, z), wysokość h (m), w kolorze `color`"""
    src = np.asarray(Image.open(CREST).convert("RGBA").convert("RGB")).astype(np.float32)
    mask = np.clip((src[..., 0] - (src[..., 1] + src[..., 2]) / 2) / 160.0, 0, 1)
    ys, xs = np.nonzero(mask > 0.5)
    mask = mask[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    hpx = h / (KIT_Z1 - KIT_Z0) * SIZE
    wpx = h * mask.shape[1] / mask.shape[0] * (SIZE // 2) / (2 * KIT_HALF)
    m = Image.fromarray((mask * 255).astype(np.uint8)).resize((max(1, int(wpx)), max(1, int(hpx))), Image.LANCZOS)
    cx, cy = to_px(x, z)
    im.paste(Image.new("RGB", m.size, color), (int(cx - m.width / 2), int(cy - m.height / 2)), m)


def crest_rgba(im, path, x, z, h):
    """herb z pliku RGBA (z alfą) wyśrodkowany w (x, z), wysokość h (m)"""
    src = Image.open(path).convert("RGBA")
    src = src.crop(src.getbbox())
    hpx = h / (KIT_Z1 - KIT_Z0) * SIZE
    wpx = h * src.width / src.height * (SIZE // 2) / (2 * KIT_HALF)
    m = src.resize((max(1, int(wpx)), max(1, int(hpx))), Image.LANCZOS)
    cx, cy = to_px(x, z)
    im.paste(m, (int(cx - m.width / 2), int(cy - m.height / 2)), m)


def widzew_front():
    """żółta koszulka Widzewa z czarnym pasem na piersi (Bakoma), trzema paskami na barkach, herbem"""
    X, Z = grid()
    img = np.empty(X.shape + (3,), np.uint8)
    img[:] = YELLOW
    ax = np.abs(X)
    img[(((X + 1) / 0.03) % 1.0 < 0.25) & (Z >= 0)] = YELLOW_DARK               # wzór w tkaninie: pionowe prążki
    band = (Z > 0.265) & (Z < 0.395)
    img[band] = BLACK
    # trzy paski z barków w dół do pasa: czarne na żółtym, żółte na czarnym pasie
    for k in range(3):
        lo = 0.128 + k * 0.016
        stripe = (ax > lo) & (ax < lo + 0.008) & (Z > 0.265) & (Z < NECK + 0.02)
        img[stripe & ~band] = BLACK
        img[stripe & band] = YELLOW
    img[Z < 0] = YELLOW                                                         # rękawy
    im = Image.fromarray(img)
    d = ImageDraw.Draw(im)
    text(d, "Bakoma", 0.0, 0.33, 0.05, YELLOW)
    crest_rgba(im, CREST_WIDZEW, 0.088, ARMPIT + 0.07, 0.085)
    collar(d, front=True, stripe=YELLOW)
    return im


def widzew_back(number=None, name=None):
    im = back(None, base=YELLOW, stripe=YELLOW)
    if number is not None:
        names(ImageDraw.Draw(im), number, name, BLACK)
    return im


def goalkeeper(base=(24, 92, 58), dark=(14, 50, 34), name=None):
    """bramkarz: jednolita koszulka z ciemniejszymi bokami, czarnymi barkami i kołnierzem (projekt umowny)"""
    X, Z = grid()
    green = base
    img = np.empty(X.shape + (3,), np.uint8)
    img[:] = green
    img[(np.abs(X) > PANEL) & (Z < ARMPIT)] = dark
    img[Z > ARMPIT + 0.05] = BLACK
    img[Z < 0] = green
    half = Image.fromarray(img)
    collar(ImageDraw.Draw(half), front=True)
    back = Image.fromarray(img.copy())
    collar(ImageDraw.Draw(back), front=False)
    names(ImageDraw.Draw(back), 1, name, WHITE, BLACK)
    out = Image.new("RGB", (SIZE, SIZE))
    out.paste(half, (0, 0))
    out.paste(back, (SIZE // 2, 0))
    return out


def plain(color, n=64):
    return Image.new("RGB", (n, n), color)


# stroje: przód, tył z numerem, bramkarz; kolory spodenek i getr (sRGB) czyta też tools/players/build_from_glb.py
PURPLE = (88, 34, 118)
PATCH_REF = os.path.join(HERE, "naszywka_sedziow.png")      # naszywka Kolegium Sędziów PZPN (wycięta ze zdjęcia)


def referee_half(front_side):
    """sędzia: pionowe pasy fioletowo-czarne (4,5 cm), czarny kołnierz; z przodu naszywka na lewej piersi"""
    X, Z = grid()
    img = np.empty(X.shape + (3,), np.uint8)
    img[:] = BLACK
    img[((X + 1) / 0.09) % 1.0 < 0.5] = PURPLE
    im = Image.fromarray(img)
    collar(ImageDraw.Draw(im), front=front_side, stripe=BLACK)
    if front_side:
        crest_rgba(im, PATCH_REF, 0.09, ARMPIT + 0.07, 0.09)
    return im


KITS = {
    "lks": dict(front=front, back=lambda n, name=None: back(n, name=name), keeper=lambda name=None: goalkeeper(name=name),
                shorts=(196, 22, 36), socks=(236, 236, 232), keeper_shorts=(30, 30, 32)),
    "widzew": dict(front=widzew_front, back=widzew_back, keeper=lambda name=None: goalkeeper(NAVY, (14, 24, 60), name=name),
                   shorts=(26, 26, 28), socks=(236, 200, 30), keeper_shorts=(30, 30, 32)),
    # sędzia i liniowi (bez numerów): fioletowo-czarne pasy, czarne spodenki i getry
    "sedzia": dict(front=lambda: referee_half(True), back=lambda n, name=None: referee_half(False),
                   keeper=lambda name=None: _full(referee_half(True), referee_half(False)),
                   shorts=(22, 22, 24), socks=(22, 22, 24), keeper_shorts=(22, 22, 24)),
}


WIDZEW_RED = (190, 20, 34)


def widzew_red_front():
    """
    czerwona koszulka Widzewa (sezon 1997/98, zdjęcie koszulki domowej Bakoma): biały pas przez środek piersi
    z czerwonym napisem Bakoma, biały kołnierzyk polo z czerwonymi prążkami, herb na lewej piersi
    """
    X, Z = grid()
    img = np.empty(X.shape + (3,), np.uint8)
    img[:] = WIDZEW_RED
    img[(((X + 1) / 0.03) % 1.0 < 0.25) & (Z >= 0)] = (178, 16, 30)            # prążki w tkaninie
    img[(Z > 0.20) & (Z < 0.36) & (Z >= 0)] = WHITE
    img[Z < 0] = WIDZEW_RED                                                     # rękawy
    im = Image.fromarray(img)
    d = ImageDraw.Draw(im)
    text(d, "Bakoma", 0.0, 0.28, 0.055, WIDZEW_RED)
    crest_rgba(im, CREST_WIDZEW, 0.088, ARMPIT + 0.07, 0.085)
    collar(d, front=True, stripe=WIDZEW_RED, color=WHITE)
    return im


def widzew_red_back(number=None, name=None):
    im = back(None, base=WIDZEW_RED, stripe=WIDZEW_RED)
    d = ImageDraw.Draw(im)
    collar(d, front=False, stripe=WIDZEW_RED, color=WHITE)
    if number is not None:
        names(d, number, name, WHITE, BLACK)
    return im


def lks_keeper(name=None):
    """
    bramkarz ŁKS jak w transmisji derbów 1997 (tylko KITS_EXTRA, prośba użytkownika estadio-unity): czarny trykot
    z białymi barkami i bokami, biały herb (przeplatanka) na piersi, na plecach „BODZIO W.” i jedynka
    """
    X, Z = grid()
    img = np.empty(X.shape + (3,), np.uint8)
    img[:] = BLACK
    body = (Z >= 0) & (Z < ARMPIT)
    # białe pasy wzdłuż boków i szwu rękawa
    side = (np.abs(X) > PANEL) & (np.abs(X) < PANEL + 0.025)
    img[body & side] = WHITE
    img[(Z >= ARMPIT) & (Z < ARMPIT + 0.05) & (np.abs(X) > PANEL + 0.01) & (np.abs(X) < PANEL + 0.035)] = WHITE
    img[Z < 0] = BLACK
    half = Image.fromarray(img)
    collar(ImageDraw.Draw(half), front=True, stripe=WHITE)
    crest(half, 0.082, ARMPIT + 0.06, 0.072, WHITE)
    back_im = Image.fromarray(img.copy())
    collar(ImageDraw.Draw(back_im), front=False, stripe=WHITE)
    names(ImageDraw.Draw(back_im), 1, "Bodzio W.", WHITE)
    return _full(half, back_im)


# warianty tylko dla Unity (KITS_EXTRA=1: menu wyboru strojów w estadio-unity); bez flagi wynik weba bez zmian.
# Klub to przedrostek przed „_” (składy, numery). shorts_stripe: pas wzdłuż boku spodenek (build_from_glb.py).
EXTRA_KITS = {
    # czerwona koszulka w stylu białej (zdjęcia z fety mistrzowskiej 1998): czarno-biała szachownica, czerwone
    # spodenki i getry
    "lks_czerwony": dict(front=lambda: front(base=RED, side=RED, check=WHITE, crest_color=WHITE),
                         back=lambda n, name=None: back(n, fill=WHITE, edge=BLACK, base=RED, stripe=WHITE, name=name),
                         keeper=lambda name=None: goalkeeper(name=name),
                         shorts=(196, 22, 36), socks=(196, 22, 36), keeper_shorts=(30, 30, 32)),
    # cali na biało
    "lks_bialy": dict(front=front, back=lambda n, name=None: back(n, name=name), keeper=lambda name=None: goalkeeper(name=name),
                      shorts=(236, 236, 232), socks=(236, 236, 232), keeper_shorts=(30, 30, 32)),
    # domowy Widzewa: czerwona z białym pasem, czerwone spodenki z białym pasem z boku, czerwone getry
    "widzew_czerwony": dict(front=widzew_red_front, back=widzew_red_back,
                            keeper=lambda name=None: goalkeeper(NAVY, (14, 24, 60), name=name),
                            shorts=WIDZEW_RED, socks=WIDZEW_RED, keeper_shorts=(30, 30, 32), shorts_stripe=(236, 236, 232)),
}
if os.environ.get("KITS_EXTRA"):
    KITS.update(EXTRA_KITS)
    # bramkarz ŁKS we wszystkich kompletach ŁKS jak w transmisji (czarny z białym, „BODZIO W.”)
    for _k in ("lks", "lks_czerwony", "lks_bialy"):
        KITS[_k] = dict(KITS[_k], keeper=lks_keeper)


def _full(front_im, back_im):
    out = Image.new("RGB", (SIZE, SIZE))
    out.paste(front_im, (0, 0))
    out.paste(back_im, (SIZE // 2, 0))
    return out


def main(out):
    for name, kit in KITS.items():
        d = os.path.join(out, "kits", name)
        shutil.rmtree(d, ignore_errors=True)            # numery zmieniają się ze składem: bez starych koszulek
        os.makedirs(d, exist_ok=True)
        f = kit["front"]()
        shirt = Image.new("RGB", (SIZE, SIZE))
        shirt.paste(f, (0, 0))
        shirt.paste(kit["back"](None), (SIZE // 2, 0))
        shirt.save(os.path.join(d, "koszulka.png"))
        # skład: [nazwisko, numer] w kolejności ustawienia (0: bramkarz); sędzia bez składu — jedna koszulka „02”
        squad = SQUADS.get(name.split("_")[0], [[None, 1], [None, 2]])
        kit["keeper"](squad[0][0]).save(os.path.join(d, "koszulka_bramkarz.png"))
        # zawodnicy z pola: koszulka z numerem z transmisji (koszulka_NN.png) i nazwiskiem na plecach
        for surname, n in squad[1:]:
            im = Image.new("RGB", (SIZE, SIZE))
            im.paste(f, (0, 0))
            im.paste(kit["back"](n, name=surname), (SIZE // 2, 0))
            im.save(os.path.join(d, f"koszulka_{n:02d}.png"))
        print(f"[kit] {name} → {d}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "build/players")
