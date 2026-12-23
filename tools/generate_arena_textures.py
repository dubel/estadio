"""
Lica tablic i zegarów oraz siatki bramek aren (assets/textures/areny/*.png i *_emisja.png), rysowane od zera: python3 tools/generate_arena_textures.py
Napisy i układ według nagrań z 1998 r. tylko jako wzór, bez kopiowania reklam i herbów.
"""
import math
import os

from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets", "textures", "areny")
FONTS = ("/usr/share/fonts/TTF/DejaVuSans-Bold.ttf", "/usr/share/fonts/liberation/LiberationSans-Bold.ttf",
         "/usr/share/fonts/noto/NotoSans-Bold.ttf")


def font(size):
    return ImageFont.truetype(next(f for f in FONTS if os.path.exists(f)), size)


def text(d, xy, s, size, fill):
    d.text(xy, s, font=font(size), fill=fill, anchor="mm")


def clock(d, cx, cy, r, face, ink):
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=face, outline=ink, width=max(3, r // 18))
    for k in range(12):
        a = math.radians(30 * k)
        d.line([(cx + math.sin(a) * r * 0.78, cy - math.cos(a) * r * 0.78), (cx + math.sin(a) * r * 0.92, cy - math.cos(a) * r * 0.92)], fill=ink, width=max(3, r // 16))
    for a, l, w in ((math.radians(30 * 5 + 5), 0.5, r // 11), (math.radians(60), 0.75, r // 16)):
        d.line([(cx, cy), (cx + math.sin(a) * r * l, cy - math.cos(a) * r * l)], fill=ink, width=max(3, w))


def save(name, size, draw):
    for suffix, lit in (("", False), ("_emisja", True)):
        im = Image.new("RGB", size, (0, 0, 0))
        draw(ImageDraw.Draw(im), lit)
        im.save(os.path.join(OUT, name + suffix + ".png"))


def dim(c, lit):
    """W nocy świeci lico (przygaszone), cyfry pełną mocą."""
    return tuple(int(v * 0.35) for v in c) if lit else c


def widzew(d, lit):
    # czerwony pylon: zegar u góry, biała tablica GOŚCIE / WIDZEW, pod nią panel
    red, white, ink = (178, 20, 28), (240, 238, 230), (25, 25, 28)
    d.rectangle([0, 0, 640, 960], fill=dim(red, lit))
    clock(d, 320, 190, 160, dim(white, lit), ink)
    d.rectangle([40, 390, 600, 760], fill=dim(white, lit))
    for y, name in ((480, "GOŚCIE"), (670, "WIDZEW")):
        text(d, (235, y), name, 74, dim(red, lit) if name == "WIDZEW" else ink)
        d.rectangle([460, y - 68, 570, y + 68], fill=(18, 18, 18))
        text(d, (515, y), "0", 118, (255, 190, 60))
    d.rectangle([40, 800, 600, 920], fill=dim((225, 190, 60), lit))


def pylon_clock(back):
    """Sam zegar na kwadratowym licu."""
    def draw(d, lit):
        d.rectangle([0, 0, 512, 512], fill=dim(back, lit))
        clock(d, 256, 256, 220, dim((240, 240, 235), lit), (20, 20, 20))
    return draw


def panel(home, colors):
    """Szeroka tablica świetlna: gospodarze, goście, wynik i zegar."""
    def draw(d, lit):
        back, ink = colors
        d.rectangle([0, 0, 1024, 512], fill=dim(back, lit))
        d.rectangle([24, 24, 1000, 488], fill=(16, 18, 18))
        clock(d, 850, 170, 118, dim((238, 238, 230), lit), (20, 20, 20))
        for y, name in ((150, home), (330, "GOŚCIE")):
            text(d, (270, y), name, 84, dim(ink, lit) if lit else ink)
            text(d, (620, y), "0", 130, (255, 190, 60))
        text(d, (850, 380), "0:00", 96, (255, 190, 60))
    return draw


# siatki bramek w barwach gospodarzy: (pasy zewnętrzne, pas środkowy); umowne, układ pasów jak w ŁKS
WHITE = (255, 255, 255)
NETS = {
    "widzew": ((225, 25, 35), WHITE), "lech": ((25, 75, 190), WHITE), "gks": ((250, 205, 20), (10, 125, 55)),
    "legia": (WHITE, (0, 125, 65)), "ruch": ((40, 130, 215), WHITE), "pogon": ((25, 45, 120), (150, 20, 45)),
    "polonia": (WHITE, (25, 25, 28)), "stomil": (WHITE, (30, 90, 190)),
}


def net(arena, outer, mid):
    """Kopia siatki ŁKS (goal_net_striped.png: dwa płaskie kolory i alfa) z podmienionymi barwami pasów."""
    im = Image.open(os.path.join(os.path.dirname(OUT), "goal_net_striped.png")).convert("RGBA")
    r, g, b, a = im.split()
    red = g.point(lambda v: 255 if v < 140 else 0)
    out = Image.composite(Image.new("RGB", im.size, mid), Image.new("RGB", im.size, outer), red)
    out.putalpha(a)
    out.save(os.path.join(OUT, f"siatka_bramki_{arena}.png"))


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    save("tablica_widzew", (640, 960), widzew)
    save("tablica_lech", (1024, 512), panel("LECH", ((30, 60, 140), (240, 240, 240))))
    save("tablica_gks", (1024, 512), panel("GKS", ((20, 90, 50), (250, 215, 40))))
    save("tablica_legia", (1024, 512), panel("LEGIA", ((30, 100, 60), (240, 240, 240))))
    save("tablica_ruch", (512, 512), pylon_clock((25, 85, 150)))
    save("tablica_pogon", (1024, 512), panel("POGOŃ", ((25, 45, 100), (240, 240, 240))))
    save("tablica_polonia", (1024, 512), panel("POLONIA", ((30, 30, 32), (240, 240, 240))))
    save("tablica_stomil", (1024, 512), panel("STOMIL", ((40, 70, 130), (240, 240, 240))))
    for arena, colors in NETS.items():
        net(arena, *colors)
