"""
Okres, w którym budowany jest stadion (docs/UNITY_MIGRACJA.md, ADR-14):
  2012 — stan z lat 2010–2012 (domyślny, wersja webowa),
  1998 — sezon derbów 1997/98 (port do Unity): bez blachy na łuku północnym, bez trybuny tymczasowej
         za bramką południową, bez reklam T-Mobile / T-Mobile Ekstraklasa, bez Atlas Areny, z czynną bieżnią
         żużlową zamiast zarośniętej.

Wybór z linii poleceń Blendera, po "--":
  blender -b --python tools/build_full_stadium.py -- --era 1998 --fbx build/unity/stadium.fbx
Elementy zależne od okresu warunkuje się stałą ERA (nie kasuje), żeby oba stany budowały się z tego samego kodu.
"""

import sys

ERAS = (2012, 1998)


def _args():
    return sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    """Wartość opcji `--name wartość` podanej po "--" w linii poleceń Blendera."""
    a = _args()
    flag = "--" + name
    if flag in a:
        i = a.index(flag)
        if i + 1 >= len(a):
            raise SystemExit(f"{flag}: brak wartości")
        return a[i + 1]
    return default


ERA = int(arg("era", 2012))
if ERA not in ERAS:
    raise SystemExit(f"--era {ERA}: dozwolone {ERAS}")
