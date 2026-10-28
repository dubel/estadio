"""
Pobiera dane otoczenia stadionu (docs/otoczenie.md) do tools/data/osm/ i assets/textures/:
- obrysy budynków z OpenStreetMap: stan obecny i stan archiwalny z 1.06.2013 (Overpass API, parametr date),
- przebieg estakady al. Włókniarzy (stan 2013),
- osie jezdni ulic (stan 2013) i wysokie maszty oświetleniowe (stan obecny) — rozstawienie latarni,
- ortofotomapę z 2012 r. z Geoportalu (WMS GUGiK z wymiarem czasu) — tekstura gruntu otoczenia.
Dane OSM: © OpenStreetMap contributors, ODbL 1.0. Ortofotomapa: GUGiK (dane otwarte).
Uruchomienie: python tools/fetch_okolica_data.py (bez zależności poza Pillow; wynik zapisany w repo, więc build
okolicy nie wymaga sieci).
"""
import io
import json
import os
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OSM_DIR = os.path.join(ROOT, "tools", "data", "osm")
ORTHO_PATH = os.path.join(ROOT, "assets", "textures", "orto_2012_okolica.jpg")

# Obszar otoczenia (lat_min, lon_min, lat_max, lon_max): ok. 1,6 x 1,2 km wokół stadionu
BBOX = (51.7525, 19.4188, 51.7632, 19.4430)
ORTHO_SIZE = (4096, 2880)        # ok. 0,41 m/px (E-W) i 0,41 m/px (N-S)
ORTHO_TIME = "2012-06-01"
# Ortofotomapa jest rozjaśniona i zamglona (asfalt al. Unii ok. 135/255 zamiast ok. 90): poziomy (czerń, biel),
# gamma > 1 przyciemnia półtony, nasycenie przywraca kolor stłumiony mgiełką
ORTHO_LEVELS, ORTHO_GAMMA, ORTHO_SATURATION = (40, 220), 1.25, 1.1
ARCHIVE_DATE = "2013-06-01T00:00:00Z"   # w 2012 r. budynki okolicy były zmapowane w połowie; do 06.2013 prawie wszystkie

OVERPASS = "https://overpass-api.de/api/interpreter"
WMS = "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolutionTime"
USER_AGENT = "estadiodagruz/1.0 (rekonstrukcja stadionu LKS Lodz)"
BUILDING_TAGS = ("building", "building:levels", "roof:levels", "height", "min_height", "name", "roof:shape")


def _get(url, data=None):
    req = urllib.request.Request(url, data=data, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=300) as r:
        return r.read()


def overpass(query, date=None, attempts=6):
    """Zapytanie Overpass; serwer bywa przeciążony (502/504/429) — ponowienie z rosnącym odstępem."""
    import time
    settings = "[out:json][timeout:240]" + (f'[date:"{date}"]' if date else "")
    body = urllib.parse.urlencode({"data": f"{settings};{query}"}).encode()
    for k in range(attempts):
        try:
            return json.loads(_get(OVERPASS, body))["elements"]
        except urllib.error.HTTPError as e:
            if e.code not in (429, 502, 503, 504) or k == attempts - 1:
                raise
            time.sleep(15 * 2 ** k)


def _ways(elements, tags):
    return [{"id": e["id"], "tags": {k: v for k, v in e["tags"].items() if k in tags},
             "geometry": [[round(g["lat"], 7), round(g["lon"], 7)] for g in e["geometry"]]}
            for e in elements if e["type"] == "way" and len(e.get("geometry", [])) >= 3]


def fetch_buildings():
    bbox = ",".join(map(str, BBOX))
    for name, date in (("budynki_2026.json", None), ("budynki_2013.json", ARCHIVE_DATE)):
        ways = _ways(overpass(f"way[building]({bbox});out geom tags;", date), BUILDING_TAGS)
        _save(name, ways, date)


def fetch_estakada():
    """Jezdnie estakady (bridge=viaduct) al. Włókniarzy i jej przedłużenia al. Jana Pawła II w stanie z 2013 r."""
    bbox = ",".join(map(str, BBOX))
    els = overpass(f'way[highway][bridge][name~"Włókniarzy|Jana Pawła II",i]({bbox});out geom tags;', ARCHIVE_DATE)
    ways = [{"id": e["id"], "tags": {k: v for k, v in e["tags"].items() if k in ("lanes", "layer", "oneway", "width")},
             "geometry": [[round(g["lat"], 7), round(g["lon"], 7)] for g in e["geometry"]]} for e in els]
    _save("estakada_wlokniarzy_2013.json", ways, ARCHIVE_DATE)


ROAD_TYPES = "primary|secondary|tertiary|trunk|residential|unclassified"


def fetch_drogi():
    """Osie jezdni ulic w stanie z 2013 r. (latarnie wzdłuż nich) i wysokie maszty oświetleniowe z obecnego OSM."""
    bbox = ",".join(map(str, BBOX))
    els = overpass(f'way[highway~"^({ROAD_TYPES})$"]({bbox});out geom tags;', ARCHIVE_DATE)
    ways = [{"id": e["id"], "tags": {k: v for k, v in e["tags"].items()
                                     if k in ("highway", "lanes", "oneway", "bridge", "layer", "name", "width")},
             "geometry": [[round(g["lat"], 7), round(g["lon"], 7)] for g in e["geometry"]]} for e in els]
    _save("drogi_2013.json", ways, ARCHIVE_DATE)
    els = overpass(f'node[highway=street_lamp][support=high_mast]({bbox});out;')
    _save("maszty_oswietleniowe.json", [{"id": e["id"], "tags": e.get("tags", {}),
                                         "geometry": [[round(e["lat"], 7), round(e["lon"], 7)]]} for e in els], None)


def fetch_kolej():
    """Tory i perony Łodzi Kaliskiej w stanie z 2013 r. (pociągi na peronach, tools/build_kaliska.py)."""
    bbox = ",".join(map(str, BBOX))
    els = overpass(f'(way[railway=rail]({bbox});way[railway=platform]({bbox});way[public_transport=platform][train]({bbox}););'
                   'out geom tags;', ARCHIVE_DATE)
    ways = [{"id": e["id"], "tags": {k: v for k, v in e["tags"].items()
                                     if k in ("railway", "service", "ref", "name", "usage", "public_transport")},
             "geometry": [[round(g["lat"], 7), round(g["lon"], 7)] for g in e["geometry"]]} for e in els]
    _save("kolej_2013.json", ways, ARCHIVE_DATE)


def fetch_kladka():
    """Kładka dla pieszych nad al. Bandurskiego przy Łodzi Kaliskiej ze schodami (obecny OSM: w 2013 r. kładka
    stała, ale nie była zmapowana — zdjęcia z Wikimedia Commons z 2013 r.)."""
    bbox = ",".join(map(str, BBOX))
    els = overpass(f'way[highway~"^(footway|steps)$"][bridge]({bbox});out geom tags;')
    ways = [{"id": e["id"], "tags": {k: v for k, v in e["tags"].items() if k in ("highway", "bridge", "layer")},
             "geometry": [[round(g["lat"], 7), round(g["lon"], 7)] for g in e["geometry"]]} for e in els]
    _save("kladka.json", ways, None)


def _save(name, ways, date):
    os.makedirs(OSM_DIR, exist_ok=True)
    doc = {"source": "© OpenStreetMap contributors, ODbL 1.0 (Overpass API)", "date": date or "aktualny",
           "bbox": BBOX, "ways": ways}
    with open(os.path.join(OSM_DIR, name), "w") as f:
        json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{name}: {len(ways)} obiektów")


def fetch_ortho(tiles=(2, 2), attempts=5):
    """Kafelkami: WMS przy dużych obrazach bywa zawodny i potrafi zwrócić pustą (białą) klatkę — wtedy ponowienie."""
    import time

    import numpy as np                      # lokalnie: moduł importuje też Blender (BBOX), bez Pillow i numpy
    from PIL import Image, ImageEnhance
    lat0, lon0, lat1, lon1 = BBOX
    (nx, ny), (W, H) = tiles, ORTHO_SIZE
    tw, th = W // nx, H // ny
    img = Image.new("RGB", ORTHO_SIZE)
    for j in range(ny):
        for i in range(nx):
            bbox = (lat1 - (lat1 - lat0) * (j + 1) / ny, lon0 + (lon1 - lon0) * i / nx,
                    lat1 - (lat1 - lat0) * j / ny, lon0 + (lon1 - lon0) * (i + 1) / nx)
            q = {"SERVICE": "WMS", "VERSION": "1.3.0", "REQUEST": "GetMap", "LAYERS": "Raster", "STYLES": "",
                 "CRS": "EPSG:4326", "BBOX": ",".join(f"{v:.7f}" for v in bbox), "WIDTH": tw, "HEIGHT": th,
                 "FORMAT": "image/jpeg", "TIME": ORTHO_TIME}
            for k in range(attempts):
                tile = Image.open(io.BytesIO(_get(WMS + "?" + urllib.parse.urlencode(q)))).convert("RGB")
                if np.asarray(tile).std() > 5:
                    break
                time.sleep(5 * 2 ** k)
            else:
                raise RuntimeError(f"WMS zwraca pusty kafel {i},{j}")
            img.paste(tile, (i * tw, j * th))
    lo, hi = ORTHO_LEVELS
    arr = np.clip((np.asarray(img, np.float32) - lo) / (hi - lo), 0, 1) ** ORTHO_GAMMA
    img = ImageEnhance.Color(Image.fromarray((arr * 255).round().astype(np.uint8))).enhance(ORTHO_SATURATION)
    img.save(ORTHO_PATH, quality=86, optimize=True)
    print(f"Ortofotomapa {ORTHO_TIME}: {ORTHO_PATH} {img.size}")


if __name__ == "__main__":
    fetch_buildings()
    fetch_estakada()
    fetch_drogi()
    fetch_kolej()
    fetch_kladka()
    fetch_ortho()
