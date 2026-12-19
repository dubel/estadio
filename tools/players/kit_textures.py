# Tekstury stroju ŁKS z sezonu mistrzowskiego 1997/98 (wzór: zdjęcia meczowe 1998 i replika koszulki; własny rysunek,
# bez zdjęć): biała koszulka z niebieskim rombem ATLAS, czarno-białą i czerwono-białą szachownicą wzdłuż boków, czerwonymi
# bokami, paskami na barkach i czarno-białym kołnierzem w serek; czerwone spodenki, białe getry, czarne buty.
#   python3 tools/players/kit_textures.py build/players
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
CREST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "przeplatanka.png")   # herb ŁKS, czerwony na białym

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


def front():
    X, Z = grid()
    img = np.empty(X.shape + (3,), np.uint8)
    img[:] = WHITE
    ax = np.abs(X)
    body = (Z >= 0) & (Z < ARMPIT)
    # czerwone boki
    img[body & (ax > PANEL)] = RED
    # szachownica wzdłuż boku, lekko zbiegająca się ku górze (repliki: od dołu koszulki pod pachę i wyżej, w pasy)
    inner = PANEL - BAND + 0.018 * (Z / ARMPIT)
    col = (ax - inner) / SQUARE
    row = np.floor(Z / SQUARE)
    band = body & (col >= 0) & (col < 2) & (ax <= PANEL + 0.018 * (Z / ARMPIT))
    dark = ((np.floor(col) + row) % 2) == 0
    img[band & (col < 1) & dark] = BLACK
    img[band & (col >= 1) & dark] = RED
    # falujące czarno-białe paski: ukośny pas od kołnierza do szczytu szachownicy (na zewnątrz od niego biel barku)
    t = np.clip((Z - ARMPIT) / (NECK - ARMPIT), 0, 1)
    c_in = (PANEL - BAND + 0.018) * (1 - t) + 0.075 * t      # wewnętrzna krawędź: od szachownicy do kołnierza
    up = (Z >= ARMPIT - 0.01) & (Z < NECK + 0.01) & (ax > c_in) & (ax < c_in + 0.075)
    wave = np.floor((Z + 0.005 * np.sin(X * 60)) / 0.0145) % 2 == 0
    img[up] = WHITE
    img[up & wave] = BLACK
    # czerwony bok przechodzi pod pachą w wąski pas wzdłuż szwu rękawa
    img[(Z >= ARMPIT) & (Z < ARMPIT + 0.05) & (ax > PANEL + 0.01)] = RED
    # pod spodem (Z < 0): czysta biel — tu UV rękawów (build_players.py)
    img[Z < 0] = WHITE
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
    crest(im, 0.082, ARMPIT + 0.06, 0.072)
    collar(d, front=True)
    return im


def back(number=None, fill=RED, edge=BLACK, base=WHITE):
    X, Z = grid()
    img = np.empty(X.shape + (3,), np.uint8)
    img[:] = base
    im = Image.fromarray(img)
    d = ImageDraw.Draw(im)
    collar(d, front=False)
    if number is not None:
        # numer jak na replice: czerwony z obwódką, ok. 24 cm
        text(d, str(number), 0.0, 0.31, 0.24, fill, edge)
    return im


def collar(d, front):
    """kołnierz w serek z przodu, prosty z tyłu: czarny z białym prążkiem"""
    if front:
        pts = [(-0.085, NECK + 0.01), (0.0, NECK - 0.085), (0.085, NECK + 0.01)]
    else:
        pts = [(-0.09, NECK - 0.005), (0.0, NECK - 0.02), (0.09, NECK - 0.005)]
    px = [to_px(x, z) for x, z in pts]
    d.line(px, fill=BLACK, width=26, joint="curve")
    d.line(px, fill=WHITE, width=6, joint="curve")


def text(d, s, x, z, h, fill, edge=None):
    """napis wyśrodkowany w (x, z), wysokość wersalików h (m), z obwódką `edge`"""
    hpx = h / (KIT_Z1 - KIT_Z0) * SIZE
    f = ImageFont.truetype(FONT, int(hpx * 1.38))
    l, t, r, b = d.textbbox((0, 0), s, font=f)
    img = Image.new("L", (r - l + 12, b - t + 12), 0)
    ImageDraw.Draw(img).text((6 - l, 6 - t), s, font=f, fill=255)
    if edge is not None:
        from PIL import ImageFilter
        ring = img.filter(ImageFilter.MaxFilter(9))
    # (piksele niekwadratowe: 512 px na 0,6 m w poziomie, 1024 na 0,66 m w pionie)
    sx = (SIZE // 2) / (2 * KIT_HALF) / (SIZE / (KIT_Z1 - KIT_Z0))
    img = img.resize((max(1, int(img.width * sx)), img.height), Image.LANCZOS)
    cx, cy = to_px(x, z)
    at = (int(cx - img.width / 2), int(cy - img.height / 2))
    if edge is not None:
        ring = ring.resize(img.size, Image.LANCZOS)
        d._image.paste(Image.new("RGB", img.size, edge), at, ring)
    d._image.paste(Image.new("RGB", img.size, fill), at, img)


def crest(im, x, z, h):
    """herb z pliku (czerwone piksele jako maska) wyśrodkowany w (x, z), wysokość h (m)"""
    src = np.asarray(Image.open(CREST).convert("RGBA").convert("RGB")).astype(np.float32)
    mask = np.clip((src[..., 0] - (src[..., 1] + src[..., 2]) / 2) / 160.0, 0, 1)
    ys, xs = np.nonzero(mask > 0.5)
    mask = mask[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    hpx = h / (KIT_Z1 - KIT_Z0) * SIZE
    wpx = h * mask.shape[1] / mask.shape[0] * (SIZE // 2) / (2 * KIT_HALF)
    m = Image.fromarray((mask * 255).astype(np.uint8)).resize((max(1, int(wpx)), max(1, int(hpx))), Image.LANCZOS)
    cx, cy = to_px(x, z)
    im.paste(Image.new("RGB", m.size, RED), (int(cx - m.width / 2), int(cy - m.height / 2)), m)


def goalkeeper():
    """bramkarz: ciemnozielona koszulka z czarnymi barkami i kołnierzem (projekt umowny, bez zdjęć)"""
    X, Z = grid()
    green, dark = (24, 92, 58), (14, 50, 34)
    img = np.empty(X.shape + (3,), np.uint8)
    img[:] = green
    img[(np.abs(X) > PANEL) & (Z < ARMPIT)] = dark
    img[Z > ARMPIT + 0.05] = BLACK
    img[Z < 0] = green
    half = Image.fromarray(img)
    collar(ImageDraw.Draw(half), front=True)
    back = Image.fromarray(img.copy())
    collar(ImageDraw.Draw(back), front=False)
    text(ImageDraw.Draw(back), "1", 0.0, 0.31, 0.24, WHITE, BLACK)
    out = Image.new("RGB", (SIZE, SIZE))
    out.paste(half, (0, 0))
    out.paste(back, (SIZE // 2, 0))
    return out


def plain(color, n=64):
    return Image.new("RGB", (n, n), color)


def main(out):
    os.makedirs(out, exist_ok=True)
    shirt = Image.new("RGB", (SIZE, SIZE))
    shirt.paste(front(), (0, 0))
    shirt.paste(back(), (SIZE // 2, 0))
    shirt.save(os.path.join(out, "koszulka.png"))
    goalkeeper().save(os.path.join(out, "koszulka_bramkarz.png"))
    # numery 2–11 (zawodnicy z pola): koszulka z numerem na plecach
    for n in range(2, 12):
        im = Image.new("RGB", (SIZE, SIZE))
        im.paste(front(), (0, 0))
        im.paste(back(n), (SIZE // 2, 0))
        im.save(os.path.join(out, f"koszulka_{n:02d}.png"))
    plain(RED).save(os.path.join(out, "spodenki.png"))
    plain((236, 236, 232)).save(os.path.join(out, "getry.png"))
    plain((24, 24, 26)).save(os.path.join(out, "buty.png"))
    print(f"[kit] → {out}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "build/players")
