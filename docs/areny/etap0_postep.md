# Areny: postęp

Polecenie użytkownika (2026-12-22): plan etapu 0 przyjęty, dalej wszystkie areny po kolei (Widzew, Lech, GKS, Legia).
Bez commitów. Narzędzia robocze (poza gitem): `build/arena0/`: `run.sh` (buildy z kopii builderów), `fbxsum.py`
(porównanie FBX), `sync.sh` + `unity/work` (kopia projektu Unity na buildy i testy), `shots.sh` (zrzuty ŁKS),
`out/ref1` (zrzuty bazowe).

## Etap 0

- [x] Baza: bajtowa zgodność GLB i FBX jest niemożliwa już bez zmian (losowe id w FBX, kolejność ścian z
  `extrude_face_region`, przez nią układ UV i AO w GLB). Kryterium zastępcze: ten sam zbiór ścian z UV, normalnymi
  i materiałami (`fbxsum.py`), w obu erach.
- [x] `tools/arena_kit.py`, `tools/arena_manifest.py`, `tools/build_arena.py`: era 1998 i 2012 po 0 różnic.
- [x] Unity: `Arena.cs` (manifest w `Resources/Arenas`), `-arena`, `Crowd`, `CameraRig`, `Sun`, `Setup.ArenaScenes`,
  `tools/unity.sh setup|bake ARENA`, `tools/import-stadium.sh ARENA`. Miejsca kibiców ŁKS co do bitu, zrzuty AE = 0.
- [x] Pełna ścieżka import, setup, bake na czterech arenach (w kopii `build/arena0/unity/work`).
- [x] Bench ŁKS (mecz AI, action, skala 0,7, MSAA 4×, 1920×1080, Radeon 860M): p95 GPU 8,5 ms przed, 8,3 ms po.

## Areny

- [x] Pomiary: ortofotomapy (Widzew 1994, Lech 2000/01, Legia 2001, GKS 1996 i 2009), LiDAR 2011 (Widzew, GKS).
- [x] `tools/arena_stands.py` (trybuny, maszty, łabędzie, dachy, tablice, drzewa), `tools/generate_arena_textures.py`,
  `tools/arenas/{widzew,lech,gks,legia}.py`. Podgląd w Blenderze: `build/arena0/pv.sh ID...`.
- [x] Zrzuty z playera (`build/arena0/ashots.sh ID...` → `out/ID/gra.png`), testy na arenę: linie i bramki ≤ 1 cm,
  każde miejsce kibica na stopniu, tablica i światła zgodne z manifestem.
- [x] Bench p95 GPU (action / tv / noc, ms): Widzew 7,5 / 8,0 / 8,7; Lech 7,0 / 8,5 / 9,5; GKS 6,4 / 8,4 / 9,4;
  Legia 7,1 / 9,2 / 9,8.
- [x] Runda 2 (polecenie z 2026-12-22, „kolejne stadiony z listy wykonalności”): `tools/arenas/{ruch,pogon,polonia,stomil}.py`,
  nowe prymitywy `tube_mast` i `track`. Polonia i Stomil bez jupiterów, tylko scena dzienna. Pełny zestaw testów w kopii roboczej:
  240, z tego 225 zielonych, 0 błędów, 15 pominiętych (nie dotyczą danej areny albo brak danych prywatnych).
- [x] Bench p95 GPU (action / tv / noc, ms): Ruch 6,6 / 8,0 / 9,2; Pogoń 7,0 / 8,4 / 9,8; Polonia 7,3 / 8,9; Stomil 5,9 / 7,1;
  ŁKS w tej samej sesji 8,5 (action). Build z dziewięcioma arenami: 1,4 GB.
- [x] Siatki bramek w barwach gospodarzy (umownych): `generate_arena_textures.py` (`NETS`), `build_arena.py`. ŁKS bez zmian.
- [x] Przeniesienie do właściwego projektu Unity (za zgodą użytkownika, 2026-12-22): import, sceny i wypiek ośmiu aren (ok. 10 min),
  `Build/` 1,4 GB. Testy 240: 227 zielonych, 0 błędów, 13 pominiętych. Sceny ŁKS bajtowo bez zmian.
- [x] Oprawa (2026-12-22): barwy kibiców i szalików na klub, flagi na płocie, sektorówka na wszystkich dziewięciu arenach (repo Unity,
  `docs/ROADMAP.md`, faza 6). Manifest ŁKS ma dodatkową strefę `plot` za bramką południową.

## Założenia do potwierdzenia

- Widzew: czy napis z krzesełek był biały na czerwonym tle; jesienny dach trybuny A pominięty zgodnie z planem.
- Lech: wysokość wałów (10,8 m), kształt „koguta”, sektor gości (północny koniec trybuny wschodniej).
- GKS: kocioł na Blaszoku, goście na łuku, wysokość trybuny za bramką (11 m) i masztów (40 m).
- Legia: wysokości Krytej, Żylety i łuków, położenie masztów zachodnich, mozaika i napis LEGIA już w 1998 r.
- Ruch: zegar (miejsce i kształt), sektor gości. Pogoń: mozaika i napis z 2003 r., maszty sprzed modernizacji z 2001 r., kocioł.
  Polonia: barwy krzesełek, liczba rzędów, tablica. Stomil: przekrój pod dachem, tablica, doping na zamkniętym wale.
- Światłość jupiterów poza ŁKS dobrana na oko (5500 do 10 000 cd), w kolejności luksów z epoki.

## Następne z listy

Płock (światła w 1998 r. niepewne) i Raków (dzienny).

## Poza tym etapem

Dynamiczny wynik na tablicach, race i dym, flagi na tyczkach, wybór areny w menu,
napis „Derby Łodzi” na innych stadionach, dokładne otoczenie z OSM.
