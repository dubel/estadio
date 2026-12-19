# Otoczenie stadionu — stan z 2012 r. (od 28.10.2026)

Osobny model `public/assets/okolica.glb` doczytywany po stadionie (`src/main.ts`, `loadSurroundings`), bez kolizji i bez rzucania cieni. Budowanie: `npm run okolica:build` (`tools/build_okolica.py`). Dane wejściowe są w repozytorium, więc build nie wymaga sieci. Odświeżenie danych: `python tools/fetch_okolica_data.py`.

## Co jest w modelu

- **Grunt**: ortofotomapa z 2012 r. (Geoportal, GUGiK, WMS z wymiarem czasu), ok. 1,6 × 1,2 km, 4096 × 2880 px (ok. 0,4 m/px), `assets/textures/orto_2012_okolica.jpg`. Pokazuje drogi, tory, perony, parkingi i zieleń w układzie z 2012 r. (al. Unii, Łódź Kaliska przed przebudową, skrzyżowanie al. Mickiewicza z al. Włókniarzy). Teren stadionu z modelu (plac i chodnik do al. Unii, `SITE_HOLE`) jest wycięty. Grunt leży 10 cm nad terenem modelu i 10 cm pod placem. Zdjęcie jest rozjaśnione i zamglone (asfalt ok. 135/255), więc przy pobieraniu ma korektę poziomów, gammy i nasycenia (`ORTHO_LEVELS`, `ORTHO_GAMMA`, `ORTHO_SATURATION`), a w materiale mnożnik albedo `ORTHO_ALBEDO` 0,62. WMS potrafi zwrócić pustą białą klatkę — pobieranie idzie kaflami 2 × 2 z ponowieniem.
- **Budynki** (804): obrysy z OpenStreetMap wytłoczone na wysokość z tagów `height` / `building:levels` (2,9 m na kondygnację + 1,2 m), a bez tagów — domyślnie wg rodzaju (`DEFAULT_HEIGHT`, inaczej 8 m). Od 20 m wzwyż elewacja bloku z wielkiej płyty (`facade_blok.png`), niżej elewacja niskiej zabudowy (`facade_niska.png`). Kolor elewacji i dachu losowany z palety po id OSM, więc jest stały między buildami.
- **Estakada al. Włókniarzy** z przedłużeniem al. Jana Pawła II, 629 m: jedna płyta pod obiema jezdniami (oś między osiami jezdni z OSM 2013), bariery, podpory co 30 m. Profil wysokości jest **założeniem**: końce 2 m, rampy 5%, wierzch jezdni 7,8 m (nad skrzyżowaniem z al. Mickiewicza). Na ortofotomapie widać, że to środkowa, wyniesiona jezdnia między dwiema przyziemnymi jezdniami bocznymi.
- Wieżowce „za estakadą” to siedem bloków po ok. 36 m na X 470–555, Y −21…168 (12 kondygnacji wg OSM). Zastąpiły dawną orientacyjną panoramę `SKYLINE`.

## Dopasowanie do układu stadionu

Środek boiska w WGS84: `STADIUM_LATLON = (51.7577638, 19.4275283)`, kąt osi jak dla ortofotomapy 2013 (`AXIS_DEG = 24,92°`, `tools/ortho_calibration.py`). Odwzorowanie lokalne równoodległościowe, błąd < 0,1 m na 800 m.

Wyznaczenie: środek okręgu obrysu Atlas Areny z OSM zrównany z `ATLAS_CENTER` (ortofotomapa 2013), potem przesunięcie o 7 m wzdłuż X, bo grunt (budynki przy torach, obrys starego stadionu w OSM 2013, al. Unii) leżał o 5–10 m za daleko na wschód. Sprawdzenie na ortofotomapie 2012 w wysokiej rozdzielczości: siatka Galery (X = 45) leży na granicy murawy i Galery, al. Unii z OSM wypada na X 79–94 (w modelu 78–94). Dokładność ok. ±2 m. Dach Atlas Areny na ortofotomapie 2013 jest przesunięty przez pochylenie wysokiego obiektu — dlatego nie wystarczył jako jedyna kotwica.

## Stan z 2012 r. — jak odfiltrowane

Obecny OSM pokazuje okolicę po budowie nowego stadionu (bardziej na północ, na miejscu starego jest parking), Sport Areny i przebudowie Łodzi Kaliskiej.

1. Historia OSM (Overpass, parametr `date`): w 12.2012 zmapowanych było tylko 341 budynków okolicy, w 06.2013 już 572 (masowe dorysowanie), później liczba rosła powoli. Stan z 06.2013 przyjęty jako „stały” zbiór budynków z 2012 r. (`budynki_2013.json`).
2. Budynki z obecnego OSM (`budynki_2026.json`), których nie było w 06.2013 (ani po id, ani w tym samym miejscu), przejrzane ręcznie na ortofotomapie 2012. Nowe (pusta działka, budowa, zieleń w 2012 r.) trafiły do `NEW_AFTER_2012` w `tools/build_okolica.py` — m.in. Sport Arena, nowy stadion, Lidl przy al. Unii, wieża 51 m przy estakadzie, bloki przy al. Mickiewicza, nowe wiaty i budynki Łodzi Kaliskiej. Pozostałe (zmapowane później, ale stojące w 2012 r., np. jeden z wieżowców 36 m) zostają.
3. Budynki z 06.2013, których dziś w OSM nie ma (rozebrane albo przerysowane pod innym id), dobudowane z archiwalnych obrysów, jeśli w ich miejscu nie stoi budynek z obecnego OSM.
4. Pominięte: teren stadionu i Atlas Arena (są w modelu stadionu), `building=roof|construction|ruins`.

## Licencje

- Dane OSM (`tools/data/osm/*.json`): © OpenStreetMap contributors, ODbL 1.0. Pliki z danymi są bazą danych na ODbL (uznanie autorstwa, share-alike). Model `okolica.glb` to „Produced Work” — wymaga podania źródła (stopka strony, README).
- Ortofotomapa: Główny Urząd Geodezji i Kartografii (geoportal.gov.pl), dane otwarte.
- Paczka „ŁKS Okolica” z gen-map (OSM + NMT GUGiK) posłużyła do analizy; leży lokalnie w `zdjecia/osm_lks_okolica/` i nie jest używana w buildzie (budynki jako prostopadłościany z teksturami 128 px, mosty bez wyniesienia).

## Obserwacje z 2011 r. (obchód Street View, 28.10.2026)

Widok historyczny Google Street View z 09.2011 przejrzany wzdłuż al. Unii, al. Włókniarzy, Karolewskiej i Bandurskiego. Zrzuty ekranu są wyłącznie lokalnym wzorem (`zdjecia/okolica_sv/`, z pozycją, kierunkiem i id panoramy w `README.md`) — nie trafiają do repozytorium ani na stronę. Poniżej same obserwacje do modelowania.

Otoczenie:
- **Wieżowce przy al. Włókniarzy**: elewacje z wielkiej płyty w ochrze z pionowymi pasami różowymi, zielonymi i pomarańczowymi (inny układ na każdym bloku), loggie z balustradami w kolorze elewacji; na szczytach południowych wielkoformatowe reklamy (RTV Euro AGD, Bednarek, Manufaktura), szczyty pod reklamami łososiowe lub białe. Od al. Włókniarzy oddziela je ekran akustyczny (beżowe panele, przeszklone wstawki z naklejkami ptaków).
- **Estakada**: niska (prześwit nad Karolewską ok. 5,5 m), czerwonobrązowy gzyms płyty, podpory parami.
- **Poczta**: całość w morskiej blasze z poziomymi przetłoczeniami; biurowiec ok. 6 kondygnacji z literami „POCZTA” na dachu, przed nim dwukondygnacyjne skrzydło z dużymi oknami, na północy hala ok. 4 kondygnacji z pasami okien. W OSM 2013 to jeden obrys bez wysokości, w obecnym OSM brak głównej bryły — w modelu jej nie ma.
- **Łódź Kaliska**: przy al. Unii żółty pawilon (część niska z oknami, hala z pasem okien pod wysuniętym dachem o spodzie z desek); wiaty peronowe z półkolistymi czołami na niebieskich słupach; ceglana nastawnia przy wiadukcie Bandurskiego; wiata dworca autobusowego z morskim gzymsem.
- **Długi biały budynek z niebieskimi drzwiami** naprzeciw stadionu po wschodniej stronie al. Unii (OSM 509777803) stał w 2011 r. — wcześniej omyłkowo wykluczony jako nowy; przywrócony.
- Nad al. Unii przy skrzyżowaniu z Bandurskiego bramownica ze znakami; billboardy przy pawilonie i przy wejściu południowym.

Przy stadionie (do poprawek w modelu stadionu):
- **Al. Unii, odcinek północny**: ogrodzenie z szarych ażurowych prefabrykatów betonowych (z rdzawymi zaciekami), nie z ciemnych sztachet; mur szary z zamalowanymi plamami graffiti i gablotą reklamową; chodnik z szarych płyt, przy krawężniku betonowe donice z krzewami; za ogrodzeniem wysokie topole. Na koronie przy maszcie NE kontenery/budki i kilka zardzewiałych tablic reklamowych tyłem do ulicy oraz ciemny panel.
- **Narożnik SE**: plac z szarej kostki, ogrodzenie z metalowych przęseł, dwie szare budki „KASA”, szerokie schody na koronę z żółtymi poręczami, baner sponsora na ogrodzeniu korony.
- **Wejście południowe od Bandurskiego** (zrobione: `tools/build_south_entrance.py` — plac, ogrodzenie z prętów z bramami, banery odrysowane czcionką, kasy kontenerowe, słup ogłoszeniowy, promenada z trawnikami; brak jeszcze topoli; przejście podziemne pod Bandurskiego zrobione — zejście od promenady, tunel ze świetlówkami i graffiti ŁKS (tekstura generowana, `graffiti_przejscie.png`), wyjście po południowej stronie; wnętrze nieoświetlane słońcem, z wypalonym AO): przejście podziemne pod Bandurskiego (zielone poręcze), ogrodzenie z banerami (SWSPiZ, Lech, Hotel Boss, „Centrum biletów w Atlas Arenie”), kontenerowe kasy, słup ogłoszeniowy z zielonym daszkiem, tablice, wysokie topole; dalej Atlas Arena z ogrodzeniem z banerami i billboardem.
- Na północ od stadionu pusty, ogrodzony plac (żwir, stare bramy z siatki) z topolami.

## Łódź Kaliska (`tools/build_kaliska.py`)

Wzory: zdjęcia z Wikimedia Commons z lat 2005–2015 (`zdjecia/kaliska_commons/`, CC BY / CC BY-SA, tylko lokalnie), Street View 09.2011, ortofotomapa 2012. Tekstury rysowane procedurą (`generate_kaliska_textures`), więc model nie dziedziczy licencji zdjęć.

- Budynek dworca (OSM 101005080, na wschód od torów, wejście od placu z rondem na południu): kremowa bryła 8,5 m z pasami okien w turkusowych ramach, przeszklony portal z łukiem, przeszklony świetlik łukowy nad halą, niebieski napis „ŁÓDŹ KALISKA” na dachu, turkusowe daszki nad oknami.
- Perony 1–6 z OSM 2013 (wielokąty) podniesione o 0,55 m, z czerwonawych płyt.
- Trzy krótkie wiaty peronowe z 2012 r. odczytane z ortofotomapy (dzisiejsze długie wiaty z OSM są z ok. 2020 r.): kremowy dach na niebieskich słupach, półkoliste czoła.
- Pawilon przy al. Unii, ceglana nastawnia przy wiadukcie Bandurskiego, turkusowa wiata dworca autobusowego.
- Dwa elektryczne zespoły trakcyjne (2 i 3 wagony) w barwach Przewozów Regionalnych — pudła z teksturą boku, skośne czoła z szybą.
- Tory z OSM 2013: podsypka z podkładami (tekstura `tory.png`) i szyny; sieć trakcyjna — słupy co 55 m z wysięgnikiem (tylko tam, gdzie międzytorze na to pozwala) i przewód jezdny nad każdym torem; na każdym peronie tablica „peron | ŁÓDŹ KALISKA” z zegarem.
- Kładka dla pieszych nad al. Bandurskiego (przebieg i schody z obecnego OSM, `kladka.json`; w OSM 2013 jej nie było, ale stoi na zdjęciach z Commons z 2013 r.): pomost 5,5 m na okrągłych słupach, czerwony gzyms, balustrady, schody z OSM i schody z wolnych końców pomostu (na plac przed dworcem, na chodnik Bandurskiego). Tory przechodzą nad Bandurskiego mostami (OSM), w modelu tor i jezdnia są na jednym poziomie — do poprawy razem z rzeźbą terenu.
- Brakuje: przejścia podziemnego dworca, wnętrza hali, numerów peronów na tablicach, rozjazdów jako geometrii (tory z OSM nakładają się w rozjazdach).

## Prywatny wariant ze Street View (`?sv`)

Tekstury wieżowców (zdjęcia elewacji wyprostowane z modelu kamery panoramy), bryły Łodzi Kaliskiej, Poczta i poprawiona estakada są w wariancie otoczenia budowanym z lokalnych zrzutów Street View (`zdjecia/demo/build.sh`: `sv_textures.py`, `build_okolica_sv.py`). Zrzuty i niezaszyfrowany model nie wychodzą z komputera; publikowany jest wyłącznie szyfrogram `public/assets/okolica_sv.enc` (`tools/encrypt_asset.mjs`: PBKDF2-SHA256, 600 000 iteracji, AES-256-GCM). Strona z parametrem `?sv` pyta o hasło, zapamiętuje je w localStorage przeglądarki i deszyfruje model lokalnie (`src/private.ts`); bez hasła ładuje zwykłe otoczenie. Hasło jest tylko w `zdjecia/demo/HASLO.txt`. Tym samym hasłem zaszyfrowany jest prywatny wariant drużyny
(`public/assets/pilkarze_sv.enc`, `tools/players/build.sh` z `PLAYER_MODEL=cr`): po podaniu hasła [P] wypuszcza
zawodników z modelu z gry zamiast publicznego Man Playera. Każda przebudowa dodaje nowy szyfrogram (ok. 2 MB) do historii repozytorium.

## Dalsze kroki (propozycja kolejności)

1. **Grunt z bliska**: z lotu ptaka i z trybun ortofotomapa wygląda dobrze, ale z poziomu oczu (chodnik przy al. Unii) 0,4 m/px pod małym kątem daje rozmytą plamę — gorzej niż dawny płaski pas asfaltu. Rozwiązanie: bliski pierścień do ok. 250 m od stadionu w wyższej rozdzielczości (Geoportal ma dla 2012 r. ok. 0,1–0,25 m/px) i/lub zamodelowana al. Unii (jezdnie, torowisko tramwajowe, krawężniki) z teksturą asfaltu i ortofotomapą tylko jako tłem dalej.
2. **Weryfikacja wzrokowa z trybun** i ze zdjęć z epoki (`lks07`, `lks08`, kadry z transmisji): sylwetka wieżowców za Galerą, wysokość estakady, budynki Łodzi Kaliskiej. Poprawki wysokości i koloru konkretnych budynków jako słownik nadpisań po id OSM.
3. **Tekstury elewacji**: zamiast dwóch ogólnych kafli — kilka typów (wielka płyta w kilku odmianach, kamienica, hala z pasmowymi oknami, biurowiec) przypisanych po rodzaju i wysokości budynku, plus nadpisania dla budynków charakterystycznych (wieżowce przy al. Włókniarzy, dworzec Łódź Kaliska, hotel). Wzory: zdjęcia własne albo zrzuty Street View trzymane lokalnie w `zdjecia/` wyłącznie jako odniesienie (jak bandy i flagi — tekstura odrysowana, nie wycinek zdjęcia). Bezpośrednie pobieranie zdjęć ze Street View łamie warunki Google i nie wchodzi w grę. Zdjęcia do użycia wprost: Mapillary (CC BY-SA 4.0) i Wikimedia Commons (licencja wg zdjęcia).
4. **Światła miasta nocą** (latarnie zrobione: `build_lamps` w `tools/build_okolica.py` rozstawia je co 32 m po zewnętrznej stronie jezdni z OSM 2013 — `drogi_2013.json`, bez estakady — plus wysokie maszty z OSM; `Lighting.addStreetLamps` nocą zapala oprawy, poświatę i plamy sodowego światła 2000 K na jezdni, bez prawdziwych źródeł światła; zostały okna i łuna): mapa emisji okien (losowo zapalone, cieplejsze i zimniejsze) w drugiej teksturze elewacji, włączana w trybie nocnym przez reguły `lighting.trackModel`; latarnie wzdłuż ulic (sprite z poświatą jak `floodlight_glow.png`, sodowy pomarańcz) z OSM `highway=street_lamp` i z przebiegu ulic; światła na estakadzie.
5. **Dalsza panorama Łodzi**: nie modelować miasta w 3D. Pierścień (walec) w odległości ok. 1,5–2 km z teksturą panoramy wyrenderowaną w Blenderze ze środka stadionu: budynki z OSM w promieniu 3–5 km (wytłoczone jak tutaj) i charakterystyczne dominanty z 2012 r. (kominy elektrociepłowni, wieżowce w centrum). Dwie wersje — dzień i noc (okna, łuna). Tekstura 4096 × 512, mgła w Three.js maskuje styk z gruntem.
6. **Rzeźba terenu**: NMT GUGiK (4 m) pokazuje różnice ±3 m w promieniu 500 m — na razie wszystko na płasko; wrócić, jeśli wysokie bloki będą wyglądały na „zapadnięte” lub „wiszące”.
7. **Detale przy stadionie**: trakcja kolejowa nad torami Łodzi Kaliskiej (OSM: słupy i sieć), wiaty peronowe z 2012 r., latarnie al. Unii, drzewa z ortofotomapy 2012 dalej od stadionu (dziś tylko 96 drzew do ok. 250 m).
8. **Kolizje**: budynki otoczenia nie kolidują (można przez nie przejść). Jeśli spacer ma wychodzić poza plac, dodać je do BVH (`world.build`).
