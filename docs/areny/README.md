# Areny alternatywne: wspólne założenia

Plany budowy czterech dodatkowych stadionów do portu Unity, w kolejności: [Widzew](widzew.md), [Lech](lech.md),
[GKS Katowice](gks.md), [Legia](legia.md). Źródła i ranking: `reports/Stadiony końca lat 90 jako areny.md`,
notatki w `research_notes/Stadiony końca lat 90 jako areny/`.

## Poziom szczegółu

ŁKS zostaje jedynym stadionem odtwarzanym dokładnie (`docs/zrodla.md`). Pozostałe areny mają być **grywalne
i rozpoznawalne**, nie wierne:

- boisko jak w ŁKS: te same wymiary symulacji (105 × 68 m, `src/ball.ts`), te same linie i bramki, ta sama murawa
  w shaderze. Rzeczywiste 106 × 70 m Widzewa czy 110 × 70 m Bukowej nie zmieniają gry; zmienia się tylko odległość
  trybun od linii;
- **układ trybun i sylwetka**: liczba i kształt trybun, wysokość wałów, dachy, maszty, otwarte strony, budynki
  w narożnikach. To widać z kamer tv i action;
- **elementy charakterystyczne**: zegar Widzewa, łabędzie Lecha, Kryta Legii i to, co wyjdzie z nagrań Bukowej;
- **barwy** krzesełek i ławek, napisy z krzesełek;
- strefy kibiców (kocioł gospodarzy, klatka gości, płot, korona) jako dane dla oprawy.

Na razie pomijamy: reklamy i bandy (zostają gładkie panele w kolorze, slot na atlas później), detale wejść
i zaplecza, wnętrza, dokładne otoczenie. Pomiary do ±2–3 m wystarczą, często wystarczy szacunek z kadru.

## Układ współrzędnych areny

Każdą arenę budujemy w tym samym układzie co ŁKS (`docs/zrodla.md`): środek boiska w początku układu, oś długa
wzdłuż Y, **strona kamery tv na zachodzie (X < 0)**. Rzeczywisty azymut boiska nie wchodzi do geometrii,
tylko do danych areny (kierunek słońca, obrót otoczenia). Dzięki temu `CameraRig`, symulacja, punkty kontrolne
boiska i `Coords` działają bez zmian.

## Architektura

### Buildery (estadiodagruz)

Domyślny wynik builderów ŁKS dla weba się nie zmienia (`AGENTS.md` w estadio-unity).

1. **Wspólne prymitywy** w nowym `tools/arena_kit.py`, wydzielone z builderów ŁKS bez zmiany ich wyniku:
   - obrys widowni jako polilinia (`outline_rect_chamfer`, `outline_horseshoe`, `outline_track_oval`, ten ostatni
     to obecne `stadium_path`);
   - wał ze stopniami wzdłuż obrysu: przekrój (liczba stopni, głębokość, wysokość korony, pierwszy rząd),
     przerwy na wejścia;
   - krzesełka i ławki na stopniach: wrapper na `place_seats` (`tools/build_seats.py`), kolor z funkcji
     (sektor, rząd, kolumna), żeby budować mozaiki i napisy jak `LKS_FONT`;
   - ogrodzenie czoła (siatka, płot z prętów, wysoka klatka);
   - maszt: `build_floodlight_mast` (`tools/build_floodlight_mast.py`) z wymiennym typem głowicy (trapez ŁKS,
     łabędź Lecha, rampa Legii, rama Widzewa) i wysokością;
   - zegar / tablica: bryła pylonu plus tarcza z tekstury;
   - murawa, linie i bramki z `build_pitch_and_track` / `build_pitch_lines` bez bieżni (`track=None`).
2. **Jeden builder na arenę**: `tools/arenas/<id>.py` (stałe areny plus wywołania prymitywów i elementy unikalne).
   Uruchomienie wspólne:
   `blender -b --python tools/build_arena.py -- --arena widzew --fbx build/unity/arena_widzew.fbx`.
3. **Manifest areny** `arena_<id>.json`, zapisywany obok FBX (tak jak `stadium_materials.json`). Opisuje to,
   czego Unity nie może odczytać z siatki:
   - `pitch`: punkty kontrolne (narożniki, słupki), do testu jak `StadiumControlPointsTests`;
   - `azimuth_deg`: azymut osi długiej w rzeczywistości (słońce);
   - `masts`: pozycja głowicy, cel, natężenie (lx z epoki) dla `Setup.Jupiters`, albo pusta lista, gdy w 1998 r.
     nie było świateł (arena tylko dzienna);
   - `tv`: wysokości i odsunięcie kamery tv dla `CameraRig` (`TvHeights`);
   - `terraces`: lista stref widowni z polilinią czoła, liczbą rzędów, krokiem stopnia, gęstością zapełnienia
     i rolą (`home`, `home_ultras`, `away`, `neutral`). To zastępuje stałe ŁKS w `Crowd.cs` i `src/crowd.ts`;
   - `fan_zones`: `kociol` (polilinia i rzędy, sektorówki), `klatka_gosci`, `plot` (odcinki płotu na flagi kibiców
     jak `src/fans.ts`), `korona` (linia na flagowisko i race), `gniazdo` (platforma prowadzącego doping);
   - `scoreboard`: pozycja tarczy zegara do aktualizacji czasu i wyniku w grze.
4. **ŁKS też eksportuje manifest** (`build_full_stadium.py -- --fbx` dopisuje `arena_lks.json` z obecnych stałych),
   żeby Unity miało jedną ścieżkę dla wszystkich aren.

### Unity (estadio-unity)

1. Flaga playera **`-arena lks|widzew|lech|gks|legia`** (domyślnie `lks`) w `Config`.
2. `tools/import-stadium.sh` buduje też areny: `arena_<id>.fbx`, `.fbm/`, `_materials.json`, `arena_<id>.json`
   do `Assets/Estadio/Art/Arenas/<id>/`.
3. `Setup` tworzy scenę na arenę i porę (`Match_<id>.unity`, `MatchNight_<id>.unity`; ŁKS zostaje pod obecnymi
   nazwami). Osobny wypiek na arenę: lightmapy zależą od geometrii. Arena bez masztów w 1998 r. nie ma sceny nocnej
   i `-night` przełącza na zmierzch.
4. `Crowd`, `Jupiters`, `CameraRig` (tv) i przyszłe `Tifo` / `FanFlags` czytają manifest zamiast stałych ŁKS.
   To jest jedyny refaktor kodu gry. Robimy go raz, przy Widzewie, z testem, że ŁKS z manifestu daje te same
   pozycje kibiców i masztów co dziś.
5. Test na arenę: punkty kontrolne boiska ≤ 1 cm (jak `StadiumControlPointsTests`), liczba kibiców > 0 w każdej
   strefie, maszty celują w boisko.
6. Budżet jak ŁKS: kamera action przy skali 0,7, MSAA 4×, p95 < 16,7 ms na Radeonie 860M (`tools/unity.sh bench
   -arena <id>`). Areny mają być prostsze od ŁKS, więc powinny być tańsze.

### Otoczenie

Dla aren otoczenie ma tylko domknąć horyzont w kamerach tv i action:
- pierścień zabudowy z OSM (bryły bez tekstur, wysokość z tagów albo z liczby kondygnacji) w promieniu ok. 400 m,
  przez `build_okolica.py` z parametrami środka (`STADIUM_LATLON`, `BBOX` w `fetch_okolica_data.py`) i obrotem
  o `azimuth_deg`;
- drzewa: istniejące modele z `generate_trees.mjs`, rozstawione po ortofotomapie (`extract_trees_from_ortho.py`);
- grunt z ortofotomapy GUGiK z roku najbliższego 1998 (WMS z wymiarem czasu, skill `lodz-3d-otoczenie`).

Budynki postawione po 1998 r. usuwamy ręczną listą, jeśli widać je w kadrze. Bez Street View i bez wariantu
prywatnego.

## Oprawa kibicowska

Klimat trybun lat 90. ma być wizytówką gry, więc każdy plan areny kończy się etapem oprawy. Wspólny system
(faza 6 planu migracji, ADR-12) musi działać na strefach z manifestu, a nie na Galerze:

- **Kocioł gospodarzy**: gęste zapełnienie na stojąco, szaliki, skoki, „gniazdo” z prowadzącym, sektorówka
  (rzadka w 1998 r., raczej na wielkie mecze), race i dym na koronie.
- **Klatka gości**: w każdej arenie poza ŁKS siedzą w niej kibice ŁKS (mecz wyjazdowy). Wysoki płot, czerwono-biało-
  czerwone flagi na płocie, race. Tę samą bibliotekę flag i transparentów ŁKS używamy w każdej arenie.
- **Flagi na płocie**: najbardziej charakterystyczny element lat 90. Prostokątne płachty z nazwą klubu, miasta
  albo dzielnicy, wywieszone na płocie przed sektorem. Dane: odcinki `plot` z manifestu plus atlas flag na klub.
- **Transparenty i napisy z krzesełek** są geometrią areny (builder), a flagi i oprawa są dynamiczne (Unity).
- Rzeczy z epoki do rozważenia: serpentyny z rolek papieru rzucane przy wyjściu drużyn, konfetti, race na płocie,
  dym zasłaniający kamerę, gwizdy przy stałych fragmentach.

**Atlas flag na klub** rysujemy sami: typografia, barwy, proste herby z kształtów, tak jak graffiti bloczków ŁKS
(`generate_block_graffiti_atlas`). Nie wycinamy flag ani transparentów z nagrań, nie kopiujemy herbów 1:1. Napisy
i układ barw z nagrań służą tylko jako wzór. Barwy: Widzew czerwono-biało-czerwony, Lech niebiesko-biały, GKS
żółto-zielono-czarny, Legia zielono-biało-czerwono-czarna.

## Kolejność i nakład

| Arena | Nowe prymitywy i kod gry | Nakład areny (sesje) | Noc w 1998 |
|---|---|---|---|
| Widzew | `arena_kit`, manifest, `-arena`, refaktor `Crowd` / `Jupiters` / tv | 3–4 + 2–3 wspólne | tak, 1500 lx |
| Lech | głowica „łabędź”, podkowa otwarta | 2–3 | tak, 1890 lx |
| GKS Katowice | zależnie od zwiadu (zadaszone trybuny) | 2–4 | do ustalenia |
| Legia | Kryta (budynek z dachem na słupach), owal | 3–4 | tak, 800 lx |

Sesja to jedna rozmowa robocza z agentem. Oprawa kibicowska (system z fazy 6) to osobna pozycja; plany aren
opisują tylko jej dane.
