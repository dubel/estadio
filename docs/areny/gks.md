# Arena 3: GKS Katowice, Stadion przy ul. Bukowej, 1998

Wspólne założenia: [README](README.md). Fakty i źródła: raport, sekcja „GKS Katowice”, i
`research_notes/…/slask.md`. Wymaga etapu 0 z [planu Widzewa](widzew.md).

## Co wiemy, a czego nie

Wiemy:
- stadion z 1955 r. na wałach ziemnych, w lesie Parku Śląskiego, po remoncie z lat 1986–87, przed modernizacją
  z lat 2008–2012. Boisko 110 × 70 m (w grze 105 × 68 m, trybuny dalej od linii);
- kryta trybuna główna z zapleczem;
- „Blaszok”: zachodnia trybuna na konstrukcji ziemnej, dach dobudowany później niż sama trybuna;
- obiekt stoi: ostatni mecz GKS-u 9.03.2025, dalej służy sekcji kobiet i treningom. Wizja lokalna jest możliwa.

Nie wiemy, a to określa wygląd w 1998 r.:
- czy Blaszok miał już dach;
- czy stała stalowa trybuna północna;
- czy w ogóle były maszty (obecne 4 × 40 m pochodzą najpewniej z modernizacji 2008–2012). Jeśli nie było,
  arena jest tylko dzienna;
- orientacja boiska i strona kamery tv.

Dlatego plan zaczyna się od zwiadu, który zamyka te pytania, zanim powstanie choć jedna bryła.

## Źródła

| Co | Źródło | Dostęp |
|---|---|---|
| Obrys, dachy, maszty (cienie), orientacja | ortofotomapa 1996, 0,65 m, kolor | indeks `ORTO/WFS/Skorowidze`, GeoTIFF za darmo; WMS `TIME=1996-…` (data z arkusza) |
| Stan dokładnie z sezonu derbów | dwie klatki PHARE, kolor, 11.05.1998 | indeks `ZDJ/WFS/Skorowidze_Srodki_Rzutow_Zdjec`, miniatury za darmo, skany płatne |
| Kontrola | ortofotomapy 2003 (0,25 m cz.-b.) i 2009 (0,25 m kolor) | WMS z datą |
| Wysokości wałów i dachów | LiDAR 2011 (przed modernizacją), arkusz `4998_92589_M-34-63-A-a-3-1-3-1.laz` | indeks `DanePomiaroweLidarKRON86/WFS/Skorowidze` |
| Barwy, dachy, kibice, maszty | kompilacja „Taśmy GieKSy” 1997/98 i 1998/99 | YouTube `jyYAS6ANw58` |
| Obecny stan, tekstury betonu i lasu | wizyta albo Street View | tylko jako wzór |

Mecz Widzew–GKS z 9.05.1998 pokazuje Łódź, nie Bukową.

## Etapy

### Etap 1. Zwiad (bramka decyzyjna)

1. Pobrać GeoTIFF 1996 i miniatury PHARE 1998, skalibrować jak `ortho_calibration.py`.
2. Odczytać z 1996 r. i z PHARE: obrys widowni, które trybuny mają dach (cień i jasna płaszczyzna), maszty
   (cienie, tak jak przy Ruchu widać je wyraźnie), azymut boiska.
3. Przejrzeć „Taśmy GieKSy”: mecze wieczorne (są światła czy nie), wygląd Blaszoka, trybuna główna, barwy, strona
   kamery, kocioł gospodarzy i sektor gości.
4. Zapisać wynik w tym pliku (rozdział „Stan 1998, ustalony”) i zdecydować:
   - **noc**: tak (są maszty) albo nie (arena dzienna, bez sceny nocnej);
   - **zakres dachów**: które trybuny je dostają;
   - **mapowanie na układ gry**: trybuna kamery tv na zachód.
5. Jeśli materiał z lat 90. okaże się zbyt ubogi, porównać koszt z Ruchem Chorzów (najlepiej udokumentowany
   1998 r. w zestawie) i ewentualnie zamienić arenę po decyzji użytkownika.

### Etap 2. Pomiary

1. Z ortofotomapy 1996: czoło i korona trybun, obrys dachów, maszty, budynek zaplecza.
2. Z LiDAR-u 2011: wysokości koron, wysokość i spadek dachów, profil stopni. Elementy dobudowane po 1998 r. pominąć
   według ustaleń z etapu 1.

### Etap 3. Blokada i pierwszy mecz

1. Wały ze stopniami według obrysu (prostokąt albo owal, wyjdzie z ortofotomapy), ogrodzenie czoła.
2. Trybuna główna z dachem: prosta bryła z dachem na słupach albo wspornikowym, według kadrów. To pierwszy
   zadaszony typ trybuny w `arena_kit` poza ŁKS; ten sam prymityw przyda się w Legii (Kryta).
3. Blaszok (z dachem albo bez, według etapu 1).
4. Maszty (jeśli były), manifest, scena `Match_gks`.
5. Kryterium jak w Widzewie: mecz `-arena gks` działa, punkty kontrolne ≤ 1 cm, misa bez dziur.

### Etap 4. Elementy charakterystyczne i barwy

1. Las Parku Śląskiego tuż za trybunami: pierścień drzew z `generate_trees.mjs`, gęsty, rozstawiony
   po ortofotomapie 1996 (`extract_trees_from_ortho.py`). To jest tło, po którym Bukową się rozpoznaje.
2. Blaszok w blasze falistej (tekstura i przetłoczenia jak `_corrugated_extrude` z builderów ŁKS).
3. Tablica wyników albo zegar, jeśli był (z nagrań).
4. Barwy krzesełek i ławek z nagrań, szare panele zamiast reklam.

### Etap 5. Kibice i strefy oprawy

1. `home_ultras` i `away` według nagrań, `plot` i `korona` przy obu.
2. Atlas flag GKS-u: żółto-zielono-czarne, napisy klubowe i śląskie, rysowane samodzielnie. Klatka gości z atlasem
   ŁKS.

### Etap 6. Noc (jeśli były maszty) i wydajność

Spoty z manifestu, wypiek, bench `-arena gks`. Bez masztów: tylko scena dzienna, `-night` daje zmierzch.

### Etap 7. Otoczenie (niski priorytet)

Las i grunt z ortofotomapy 1996. Czy coś wystaje ponad drzewa (kominy, wieże, bloki), sprawdzić na kadrach
z etapu 1. Dodać tylko to, co widać.

## Stan 1998, ustalony

Zwiad 22.12.2026, ortofotomapy 1996 i 2009, LiDAR 2011, plansza Canal+ z meczu GKS–Lech (jesień 1998):

- **Dachy**: w 1996 r. były już oba. Trybuna główna: 19,9 m z tyłu, 22,5 m z przodu, ok. 27 × 112 m. Blaszok: 9,7 m
  z przodu, 8,4 m z tyłu, ok. 17 × 97 m, na wale o wysokości 5,3 m.
- **Trzecia trybuna** na konstrukcji za jedną z bramek (ok. 75 × 30 m, żółto-zielona, z lożą), po drugiej stronie
  niski łuk betonowy (2,5 m). Do 2011 r. trybuna za bramką już nie istniała, jej wysokość (11 m) to szacunek.
- **Maszty**: cztery, cienie widać na zdjęciu z 1996 r., głowice prostokątne na planszy Canal+. Arena ma **noc**.
  Wysokość 40 m przyjęta z obecnego stanu.
- **Mapowanie**: trybuna główna (kamera tv) na zachód gry, więc góra gry to SSE, `azimuthDeg` = 156,5.
- **Nieustalone**: kocioł gospodarzy (przyjęty Blaszok) i sektor gości (przyjęty łuk).

## Nakład

Etap 1: 1 sesja. Etapy 2–6: 2–3 sesje, więcej, jeśli wyjdą dwie zadaszone trybuny. Etap 7 w praktyce zawiera się
w etapie 4 (las).
