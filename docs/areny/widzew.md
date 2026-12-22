# Arena 1: stary stadion Widzewa (al. Piłsudskiego 138), wiosna 1998

Wspólne założenia: [README](README.md). Fakty i źródła: raport, sekcja „Widzew”, i
`research_notes/…/widzew_legia.md`.

## Wersja do zbudowania

**Wiosna 1998, trybuna A bez dachu.** To stan rewanżu sezonu 1997/98 i zarazem wersja najprostsza. Nagrania
z 9.05 i 20.05.1998 pokazują trybunę A bez dachu. Dach wspornikowy pojawia się dopiero na nagraniu z 13.09.1998
(porównanie: `zdjecia/areny/widzew_trybuna_A_1998-05-09_vs_1998-09-13.jpg` (poza gitem, kadry z transmisji)). Bez przełącznika
stanu: jesień 1998 z dachem to ewentualnie osobne zadanie w przyszłości.

## Jak wygląda (do odtworzenia)

- **Misa**: prostokąt ze ściętymi narożnikami, cztery odkryte trybuny ziemno-betonowe blisko boiska, bez bieżni.
  A zachód („Główna”), B północ („Niciarka”), C wschód („Prosta”), D południe („Zegar”). Narożniki według planu
  sektorów: A8/B1 (NW), B10/C1 (NE), C9/D1 (SE), D6/A1 (SW)
  ([plan na Commons](https://commons.wikimedia.org/wiki/File:Stary_stadion_Widzewa_-_plan_(2).png)).
- **Orientacja**: boisko N–S, kamery TVP i Canal+ na trybunie A. Pasuje do układu gry 1:1 (A = zachód), więc
  `azimuth_deg` ≈ 0 (do potwierdzenia na ortofotomapie).
- **Zegar**: na koronie trybuny D w osi boiska. W maju 1998 r. był to czerwony pylon, na nim biała tablica
  „GOŚCIE / WIDZEW” z wynikiem, nad nią zegar, pod nią reklama (kadr: Widzew–Legia 20.05.1998, ok. 18:40).
  To główny znak rozpoznawczy areny.
- **Maszty**: cztery kratownicowe w narożnikach, na zewnątrz misy. Wysokość „ponad 70 m” ze źródeł tekstowych
  jest wątpliwa: zmierzyć w LiDAR 2011. Kształt głowicy odczytać z nagrań i zdjęć z Commons (2005–2010).
- **Budynek klubowy**: czterokondygnacyjny w narożniku SW, połączony z trybuną A łącznikiem z wjazdem na boisko.
  Drużyny wychodzą z tego narożnika.
- **Napis „WIDZEW” z krzesełek** na trybunie za bramką: najpewniej B (północ), wschodnia część.
- **Kibice w 1998 r.**: gospodarze pod zegarem (D), metalowa platforma prowadzącego doping na środku D. Goście
  na nagraniu z 9.05.1998 w zachodniej części B (w stanie końcowym sektor gości to B10, róg NE, więc do
  potwierdzenia na drugim nagraniu).
- **Widownia**: mieszanka ławek i pierwszych krzesełek (czerwone i białe), więcej krzesełek na A. Za B topole,
  za D bloki mieszkalne po drugiej stronie al. Piłsudskiego.

## Źródła do pomiarów

| Co | Źródło | Dostęp |
|---|---|---|
| Obrys misy, narożniki, maszty, budynek klubowy | ortofotomapa Łodzi 1994, 0,5 m, kolor | `mapa.lodz.pl`, usługa `ortofotomapy`, warstwa 15 |
| To samo, kontrola | GUGiK 2003 cz.-b. i 2008 kolor (stadion z dachem A) | WMS `StandardResolutionTime`, `TIME=2003-12-31`, `2008-12-31` |
| Wysokości koron, maszty, zegar | LiDAR 2011, 12 pkt/m² (stadion stał do 2014 r.) | indeks `DanePomiaroweLidarKRON86/WFS/Skorowidze`, LAZ za darmo |
| Barwy, zegar, napis, kibice | Widzew–GKS 9.05.1998, Widzew–Legia 20.05.1998, Widzew–ŁKS 5.03.1997 | YouTube: `OZ_O8d76ruw`, `8ujiEIOo-A8`, `MUcwXHJqoZI` |
| Głowice masztów, detale | Commons, kategoria starego stadionu (2005–2010) | zdjęcia po 1998 r., tylko jako wzór kształtu |

LiDAR 2011 pokazuje trybunę A po przebudowie, z dachem. Dla A bierzemy z niego przekrój stopni, a dach pomijamy.

## Etapy

### Etap 0. Wspólna baza (raz dla wszystkich aren)

Opis w [README](README.md), rozdział „Architektura”. Zakres:
1. `tools/arena_kit.py` z prymitywami wydzielonymi z builderów ŁKS. Kryterium: `build_full_stadium.py` daje
   bajtowo ten sam GLB i FBX co przed zmianą (porównanie sum kontrolnych).
2. Manifest `arena_lks.json` z obecnych stałych ŁKS.
3. Unity: `-arena`, `Crowd` / `Jupiters` / tv z manifestu, import aren w `import-stadium.sh`, scena na arenę.
   Kryterium: dla `-arena lks` zrzut identyczny z dzisiejszym (`magick compare -metric AE` = 0 przy MSAA)
   i te same pozycje kibiców.

### Etap 1. Pomiary

1. Kalibracja ortofotomapy 1994 jak `tools/ortho_calibration.py`: skala z linii bramkowych i pola karnego,
   obrót osi, środek boiska.
2. Z ortofotomapy: linie czoła i korony każdej trybuny, ścięcia narożników, pozycje masztów, obrys budynku
   klubowego i łącznika, położenie zegara.
3. Z LiDAR-u: wysokość korony każdej trybuny, profil stopni (wystarczy liczba stopni i wysokość pierwszego
   rzędu), wysokość masztów i głowic, wysokość pylonu zegara, wysokość budynku klubowego.
4. Stałe w `tools/arenas/widzew.py` z komentarzem, skąd pochodzą. Dokładność ±2–3 m wystarczy.

### Etap 2. Blokada i pierwszy mecz (grywalna arena)

1. Murawa i linie bez bieżni, misa z `outline_rect_chamfer`, wały ze stopniami, ogrodzenie czoła.
2. Maszty z istniejącą głowicą ŁKS (zamiana w etapie 3), budynek klubowy jako bryła.
3. Eksport FBX i manifestu (strefy widowni, maszty, kamera tv), import, scena `Match_widzew`.
4. Kryterium: `tools/unity.sh run -arena widzew -control -players 26` działa, punkty kontrolne boiska ≤ 1 cm,
   zrzuty z kamer tv i action pokazują zamkniętą misę bez dziur, kibice siedzą na stopniach.

### Etap 3. Elementy charakterystyczne

1. Zegar: czerwony pylon, biała tablica z tekstury (napisy „GOŚCIE” i „WIDZEW”, cyfry wyniku i czasu jako
   osobne kwadraty, aktualizowane w grze jak tablica ŁKS), panel reklamy w kolorze.
2. Głowice masztów według nagrań.
3. Budynek klubowy: okna pasami, płaski dach, łącznik z bramą wjazdową.
4. Napis „WIDZEW” z krzesełek (funkcja koloru po rzędzie i kolumnie, czcionka jak `LKS_FONT`).
5. Platforma prowadzącego doping na środku D.

### Etap 4. Barwy i materiały

1. Rozkład ławek i krzesełek oraz ich kolory według kadrów z maja 1998 (czerwone i białe bloki, ławki na łukach).
2. Beton stopni i ścian, ogrodzenie (barwa i wysokość z kadrów), szare panele zamiast reklam.
3. Kryterium: zrzut z kamery tv ustawionej jak kadr TVP z 20.05.1998 jest rozpoznawalny obok kadru z nagrania.

### Etap 5. Kibice i strefy oprawy

1. Manifest: `home_ultras` na D (pod zegarem, z gniazdem), `away` w zachodniej części B z wysokim płotem
   (klatka), reszta `home`. Zapełnienie jak na derbach (limit 12 638 jak `Crowd.Attendance`).
2. `plot`: odcinki płotu przed D i przed klatką gości, na flagi.
3. `korona`: korona D i klatki gości, na race i flagowisko.
4. Atlas flag Widzewa (czerwono-biało-czerwone, napisy klubowe i dzielnicowe, rysowane samodzielnie). W klatce
   gości wspólny atlas ŁKS.

### Etap 6. Noc i wydajność

1. Cztery spoty z manifestu (1500 lx w 1998 r.), wypiek dzień i noc.
2. `tools/unity.sh bench -arena widzew`: p95 < 16,7 ms (action, 0,7, MSAA 4×).

### Etap 7. Otoczenie (niski priorytet)

`build_okolica.py` ze środkiem na Widzewie (ok. 51,7648 N, 19,5127 E) i ortofotomapą 1994. Ważne w kadrze:
bloki za D, topole za B, tory na północy. Budynki po 1998 r. usunąć z listy.

## Otwarte

- Czy trybuna A wiosną 1998 r. miała już nowy przekrój i przedłużenie na południe (przebudowa 1996–2000), czy
  stary wał. Rozstrzygnąć na kadrach z maja; w razie wątpliwości budować jak pozostałe wały.
- Wysokość i głowice masztów (LiDAR i zdjęcia).
- Położenie sektora gości w 1998 r. (zachodnia część B na nagraniu z GKS-em).

## Nakład

Etap 0: 2–3 sesje (wspólne dla wszystkich aren). Etapy 1–6: 3–4 sesje. Etap 7: 1 sesja.
