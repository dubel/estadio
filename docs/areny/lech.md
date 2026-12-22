# Arena 2: Lech Poznań, Stadion przy ul. Bułgarskiej, 1998

Wspólne założenia: [README](README.md). Fakty i źródła: raport, sekcja „Bułgarska”, i
`research_notes/…/wielkopolska.md`. Wymaga etapu 0 z [planu Widzewa](widzew.md) (wspólna baza).

## Jak wygląda (do odtworzenia)

- **Podkowa bez dachu**: trzy trybuny na nasypie (dwie boczne i łuk), czwarta strona otwarta do lat 2002–2004
  (IV trybuna). Na kaflu satelitarnym z 2000/01 nad widownią nie ma żadnego dachu. Plastikowe krzesełka na całym
  obiekcie od początku lat 90., ok. 20 tys. miejsc. Brak bieżni (żadne źródło jej nie wymienia, na ortofotomapie
  jest tylko wąski pas przed cokołem).
- **Orientacja rzeczywista**: oś boiska ok. 35°/215° (NNE–SSW, OSM way 168055754). Trybuny boczne od NW i SE,
  łuk od SSW, otwarta strona NNE (asfaltowy plac, ul. Ptasia).
- **Mapowanie na układ gry**: trybuna NW to zachód gry (strona kamery tv; na niej żeberkowana kubatura, najpewniej
  prasa albo „kogut”), łuk SSW to południe, otwarta strona NNE to północ, trybuna SE to wschód. Oś +Y gry wskazuje NNE, więc `azimuth_deg` = 35 (do sprawdzenia na kadrach,
  po której stronie stała kamera TVP).
- **Łabędzie**: cztery maszty po 56 m z 1986 r., sprowadzone z Węgier, 1890 lx, w narożnikach. Białe, rozwidlone
  głowice są czytelne nawet na kaflu 1 m/px, długie cienie padają na NNW. To główny znak rozpoznawczy areny
  i jedyny nowy model o wysokim priorytecie.
- **„Kogut”**: wieża centralnej obsługi nad trybunami.
- **Zegar** elektroniczny z tablicą (od 1981 r.) na łuku za sektorem 8.
- **Kocioł Lecha** w 1998 r. w sektorze 6, na betonowej wylewce, z wieżyczką dla prowadzącego doping (koniec
  lat 90.). Do sektorów 8–9 „pod zegarem” przeniósł się dopiero w sezonie 1999/2000.
- **Barwy**: z lotu ptaka trybuna NW jasna, SE ciemna (granat albo szarość). Odczyt niepotwierdzony, do weryfikacji
  na nagraniach.

## Źródła

| Co | Źródło | Dostęp |
|---|---|---|
| Obrys podkowy, maszty (cienie), otwarta strona | satelita 2000/01, 1 m/px, kolor | WMS `StandardResolutionTime`, `TIME=2000-12-31` (kafel: `research_notes/…/zalaczniki/poz_crop.jpg`) |
| Kontrola obrysu | zdjęcia lotnicze cz.-b. 24.04.1994, 24.05.1995, 18.05.1997 | indeks `ZDJ/WFS/Skorowidze_Srodki_Rzutow_Zdjec`, miniatury za darmo, skany płatne |
| Sylwetka, wysokość wałów, łabędzie, kogut, zegar, barwy | pełny finał Pucharu Polski 1998 Amica–Aluminium Konin rozegrany przy Bułgarskiej | YouTube `bCqcNPePZXQ` (2:43:43) |
| Stan ligowy i kibice Lecha | skrót TVP Lech–Legia 3:0, 6.06.1998; kompilacje sezonu 1998/99 (Paju) | lechpoznan.pl „Tak było 1997/1998”, YouTube `MXoNe4Jdo0s`, `JACPdHm1DiA` |
| Kształt głowic | zdjęcie masztów z 2006 r. | Commons `Poznań_2.jpg` |

LiDAR nie pomoże: skan z 2012 r. pokazuje już przebudowę. Wysokości bierzemy z kadrów (fSpy na liniach boiska,
skala z bramki 7,32 × 2,44 m) i z wysokości masztu 56 m jako wzorca w kadrze.

## Etapy

### Etap 1. Pomiary

1. Kalibracja kafla 2000/01 (skala z boiska 105 m, obrót osi): czoło i korona trzech trybun, promień łuku, koniec
   trybun bocznych przy otwartej stronie, pozycje masztów, obrys koguta.
2. Z finału PP 1998: 3–5 kadrów do fSpy (szeroki plan z kamery głównej, ujęcie zza bramki, ujęcie na łuk), z nich
   wysokość korony wałów i liczba rzędów (rzędy liczone na kadrze ze zbliżenia).
3. Ustalić stronę kamery tv i położenie sektorów 6 i 8 oraz sektora gości.

### Etap 2. Blokada i pierwszy mecz

1. `outline_horseshoe` z otwartym końcem na północy gry, wały ze stopniami, ogrodzenie czoła, krawędzie
   na otwartym końcu zakończone jak `_cap_bowl_end` w builderze ŁKS.
2. Strona północna: płaski plac asfaltowy i ogrodzenie, bez trybuny.
3. Maszty z tymczasową głowicą, manifest, scena `Match_lech`.
4. Kryterium jak w Widzewie: mecz `-arena lech` działa, punkty kontrolne ≤ 1 cm, misa bez dziur w kamerach tv i action.

### Etap 3. Łabędzie i elementy charakterystyczne

1. Głowica „łabędź” jako nowy typ w `arena_kit` (rozwidlona biała rama z reflektorami) według zdjęcia z 2006 r.
   i kadrów z 1998 r.; trzon: kratownica albo rura według zdjęć. Wysokość 56 m.
2. Kogut: wieża nad trybuną (bryła, okna pasem).
3. Zegar z tablicą na łuku za sektorem 8, z aktualizacją czasu i wyniku.
4. Wieżyczka prowadzącego doping przy sektorze 6.
5. Kryterium: z kamery tv w ujęciu szerokim łabędzie i otwarta strona są widoczne od razu.

### Etap 4. Barwy

Krzesełka według kadrów (podział na sektory i barwy), szare panele zamiast reklam, beton.

### Etap 5. Kibice i strefy oprawy

1. `home_ultras`: sektor 6 (betonowa wylewka, na stojąco), z gniazdem na wieżyczce.
2. `away`: sektor gości według nagrań, z wysokim płotem; w nim kibice ŁKS (wspólny atlas ŁKS).
3. `plot` i `korona` przy kotle i klatce gości.
4. Atlas flag Lecha: niebiesko-białe, napisy klubowe i miejskie, rysowane samodzielnie.
5. Pusta strona północna daje ciekawy plan dla race: dym z kotła widać na tle placu.

### Etap 6. Noc i wydajność

Cztery spoty z manifestu (1890 lx), wypiek dzień i noc, bench `-arena lech`.

### Etap 7. Otoczenie (niski priorytet)

Pierścień zabudowy z OSM wokół Bułgarskiej, obrócony o `azimuth_deg`. Otwarta strona NNE odsłania plac i zabudowę
za nim, więc w tym kierunku otoczenie jest ważniejsze niż w innych.

## Otwarte

- Strona kamery TVP (zakładamy trybunę NW).
- Położenie sektorów 6, 8 i gości na planie.
- Kształt trzonu masztów (kratownica czy rura) i dokładna forma głowicy.
- Barwy krzesełek na trybunach NW i SE.

## Nakład

Etapy 1–6: 2–3 sesje (najwięcej pracy w łabędziach). Etap 7: 1 sesja.
