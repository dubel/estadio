# Arena 4: Legia Warszawa, Stadion Wojska Polskiego (ul. Łazienkowska 3), 1998

Wspólne założenia: [README](README.md). Fakty i źródła: raport, sekcja „Łazienkowska”, i
`research_notes/…/widzew_legia.md`. Wymaga etapu 0 z [planu Widzewa](widzew.md) i zadaszonej trybuny
z [planu GKS-u](gks.md) (etap 3), jeśli powstała wcześniej.

## Jak wygląda (do odtworzenia)

- **Owal po dawnej bieżni**: podłużna misa na osi N–S. Wały ziemne pod Żyletą (wschód), oboma łukami (północny
  od ul. Łazienkowskiej, południowy) i sektorami przed Krytą. Między boiskiem a widownią szeroki pas trawy
  po bieżni 400 m × 7,5 m. Wewnętrzna krawędź wałów to rząd 180 × 90 m (szacunek do sprawdzenia).
- **Kryta** (zachód): trybuna z 1930 r. projektu Dudryka-Darlewskiego, długi niski dach na słupach ustawionych tak,
  żeby jak najmniej zasłaniały widok, zaplecze klubu w środku. Pokrycie dachu wymienione w 1997 r., więc w 1998 r.
  dach jest nowy. Kamera tv stoi po tej stronie, więc układ gry pasuje 1:1, `azimuth_deg` ≈ 0 (do potwierdzenia).
  To jedyny naprawdę nowy model na tej arenie.
- **Żyleta** (wschód): otwarta trybuna na wale. Reklamy Polsilver nad nią w 1998 r. już nie było (wisiała
  w latach 1973–1985), została tylko nazwa.
- **Łuki w stanie sprzed 1999 r.**: przebudowane z krzesełkami przed meczem Polska–Anglia 8.09.1999, więc w 1998 r.
  mają stary wygląd (najpewniej ławki albo miejsca stojące na wale; do odczytu z nagrań).
- **Maszty**: cztery smukłe kratownicowe z prostokątnymi rampami reflektorów, za narożnikami łuków, 800 lx
  (od 1960 r., remont dopiero w 2004 r.).
- **Zegar** nad sektorem gości na łuku; z zestawienia źródeł wynika łuk **południowy** (wniosek, nie potwierdzenie).
- **Barwy**: krzesełka i nowe ogrodzenie od 1995 r. Mozaika zieleni, czerwieni, czerni i bieli z białym napisem
  „LEGIA” na Żylecie jest na ortofotomapie z 2001 r.; czy była już w 1998 r., do sprawdzenia na nagraniach.
- **Kibice**: kocioł Legii na Żylecie, goście „pod zegarem” na łuku.

## Źródła

| Co | Źródło | Dostęp |
|---|---|---|
| Owal, Kryta, Żyleta, pas po bieżni | ortofotomapa 13.05.2001, 0,75 m, kolor (łuki już po 1999 r.) | WMS `StandardResolutionTime`, `TIME=2001-12-31` |
| Łuki sprzed przebudowy, dach Krytej | zdjęcia lotnicze 17.05.1997 kolor (4 klatki), 1994 cz.-b. | indeks `ZDJ/WFS/Skorowidze_Srodki_Rzutow_Zdjec`, miniatury za darmo, skany płatne |
| Kryta, maszty, detale | wirtualny spacer, panorama z Żylety | [Wirtualna Łazienkowska 3](https://legionisci.com/wirtualna/lazienkowska3/), Commons `Legia_stadion_panorama.jpg` |
| Łuki, zegar, barwy, kibice w 1998 r. | Legia–Polonia 8.04.1998 (pełny mecz), Legia–Lech 18.11.1998 | YouTube `1GQP9FT7wug`, `NmcsVSsiFDQ` |
| Kontrola stanu przed 1998 i po 1999 r. | Legia–Widzew 18.06.1997, Superpuchar 3.08.1997, Legia–Widzew 29.10.1997; Polska–Anglia 8.09.1999 | YouTube `geaQU3N7z9Y`, `fpmoHolXiIM`, `q1k2gnpx4zo`, `HaKVHNZDhKk` |

LiDAR 2012 jest bezużyteczny (budowa nowego stadionu). Wysokości: Kryta i wały z kadrów (fSpy), maszty z cieni
na ortofotomapie 2001 (data nalotu znana) i z kadrów.

## Etapy

### Etap 1. Pomiary

1. Kalibracja ortofotomapy 2001: owal (krawędź czoła i korony), Kryta (długość, głębokość, linia dachu), maszty.
2. Z nagrań z 1998 r.: wygląd łuków przed przebudową, wysokość wałów (fSpy na liniach boiska), liczba rzędów,
   położenie zegara, barwy sektorów.
3. Kryta: 3–4 kadry z boiska i panorama, z nich wysokość dachu, rozstaw słupów, wysięg dachu.

### Etap 2. Blokada i pierwszy mecz

1. `outline_track_oval` (obecne `stadium_path` ŁKS: łuki ±42 m, R ok. 45 m) zamknięty po wschodniej prostej,
   pas trawy zamiast bieżni żużlowej, wały ze stopniami, ogrodzenie czoła z 1995 r.
2. Kryta jako bryła z dachem na słupach (prymityw zadaszonej trybuny z GKS-u albo nowy, jeśli Legia idzie przed nim).
3. Maszty z tymczasową głowicą, manifest, scena `Match_legia`.
4. Kryterium jak w Widzewie: mecz `-arena legia` działa, punkty kontrolne ≤ 1 cm, misa bez dziur.

### Etap 3. Elementy charakterystyczne

1. Kryta: elewacja od strony boiska (kamera tv widzi tylko front i spód dachu), słupy, dach z nowym pokryciem
   z 1997 r., wejścia drużyn.
2. Maszty z prostokątnymi rampami.
3. Zegar na łuku nad sektorem gości.
4. Napis „LEGIA” i mozaika na Żylecie, jeśli nagrania z 1998 r. je potwierdzą (funkcja koloru jak `LKS_FONT`).

### Etap 4. Barwy i łuki sprzed 1999 r.

Ławki albo stopnie bez siedzisk na łukach według nagrań, krzesełka z 1995 r. tam, gdzie były. Szare panele zamiast
reklam, beton, trawa pasa po bieżni.

### Etap 5. Kibice i strefy oprawy

1. `home_ultras`: Żyleta (gęsto, na stojąco), `away`: łuk pod zegarem z wysokim płotem; w nim kibice ŁKS.
2. `plot` przed Żyletą i klatką gości, `korona` Żylety na race i flagowisko.
3. Atlas flag Legii: zielono-biało-czerwono-czarne, napisy klubowe i warszawskie, rysowane samodzielnie.

### Etap 6. Noc i wydajność

Cztery spoty z manifestu (800 lx, ciemniej niż ŁKS i Lech: to też charakter tej areny), wypiek, bench
`-arena legia`.

### Etap 7. Otoczenie (niski priorytet)

Pierścień zabudowy i zieleni z OSM wokół 52,2207 N, 21,0402 E (Łazienki, park Agrykola, zabudowa wzdłuż
Łazienkowskiej). Budynki po 1998 r. usunąć z listy.

## Otwarte

- Wygląd łuków w 1998 r. (ławki, miejsca stojące, wysokość).
- Wymiary Krytej i dachu (rozstaw słupów, wysięg).
- Położenie zegara (łuk południowy to wniosek).
- Czy mozaika i napis „LEGIA” na Żylecie były już w 1998 r.

## Nakład

Etapy 1–6: 3–4 sesje (Kryta i odczyt łuków z nagrań). Etap 7: 1 sesja.
