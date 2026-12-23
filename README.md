# Stadion ŁKS — Rekonstrukcja Historyczna 3D Stadionu ŁKS Łódź (1969–2012)

Trójwymiarowa rekonstrukcja architektoniczna oraz wirtualny spacer 3D (WebGL / Three.js) po nieistniejącym już, kultowym stadionie **ŁKS Łódź** przy **al. Unii Lubelskiej 2** w jego historycznym kształcie z lat 1969–2012.

Spacer online: https://dubel.dev/estadio/ (deploy z gałęzi `master`, GitHub Pages).

Obiekt został zrekonstruowany w skali 1:1 w programie **Blender** przy użyciu automatycznych skryptów Python (`bpy`) oraz przeniesiony do interaktywnej aplikacji webowej w **Three.js** (Vite + TypeScript).

---

## 🏛️ Główne Elementy Architektoniczne

1. **Trybuna Główna (Zachodnia)**:
   - Konstrukcja żelbetowa późnego modernizmu/brutalizmu PRL (proj. J. Wyżnikiewicz, 1969): 14 przęseł po ~9,3 m (ok. 130 m długości) i zewnętrzne ukośne odciągi.
   - Przekrój wg rysunku projektowego: sektor górny 33 rzędy ławek (malowane drewno w kolorze kości słoniowej), korona ok. 18,4 m nad terenem, bez dachu; biała balustrada czołowa z Przeplatanką ŁKS.
   - Sektor dolny: 10 rzędów plastikowych krzesełek pod daszkiem (biały–czerwony–biały), za nim promenada na wysokości 3,2 m.
   - Tunel w każdym z 14 przęseł: schody z hali pod trybuną wyprowadzają na 7. rząd sektora górnego. Poniżej wyjść, 4–5 rzędów nad daszkiem, stoją bloczki z Przeplatanką. Przejścia mają żółte poręcze. W północnej części mural „Tutaj wychowani … wierni i oddani” na balustradzie czołowej i graffiti dzielnic na bloczkach, na koronie platforma kamery.
   - Ławki rezerwowych z mlecznej pleksi wpuszczone w sektor dolny.
   - Z tyłu (od zachodu, strona Atlas Areny) podwieszony budynek ze wstęgą okien.

2. **Maszty Oświetleniowe (Jupitery z 1970 r.)**:
   - 4 maszty kratownicowe o wysokości 46 m. Poniżej 15 m trzon rozchodzi się na 3 nogi zakotwione w betonowych blokach. W połowie wysokości jest pomost z dodatkowymi reflektorami.
   - Głowica w kształcie odwróconego krótszym bokiem trapezu (szerokość od 3.8 m do 7.4 m).
   - 45 reflektorów na każdym maszcie, pochylonych pod kątem $28^\circ$ w dół bezpośrednio w płytę boiska.

3. **Podkowa Ziemna i Galera (Wschód)**:
   - Trybuna wschodnia (**Galera**) biegnąca wzdłuż **al. Unii Lubelskiej**. Przed nią, ok. 3,5 m od linii bocznej, bandy reklamowe z sezonu 2011/12 (T-Mobile Ekstraklasa, ZINA, COLORIT, RETSAT…), także za bramką południową.
   - Podkowa trybun oparta na wałach ziemnych z 20 betonowymi stopniami.
   - Bez muru oporowego: rzędy kończą się ok. 1,5 m przed ogrodzeniem na gruncie. Przed Galerą i między jej sekcjami stoi stalowe ogrodzenie (pełne panele u dołu, siatka wyżej), na łukach niskie z biało-czerwonymi słupkami. Północny kraniec boiska zamyka ogrodzenie z blachy trapezowej (za nim trawa przed łukiem).
   - Galera ma 6 sekcji kolorystycznych krzesełek: czerwoną, cztery biało-czerwono-białe (w jednej pikselowy napis ŁKS) i sekcję z czerwonym pasem u góry i gołym betonem z żółtymi barierkami.
   - Czerwone plastikowe krzesełka na prostej Galery.
   - Dwa duże tunele wejściowe Galery przy styku z łukami: wcięcie o przekroju trapezu w 10 pierwszych rzędów, w jego głębi wylot przelotu pod wałem z Przeplatanką na nadprożu.

4. **Tablica Wyników i Zegar Omega (Południe)**:
   - Zlokalizowana na koronie krótkiej trybuny od południa, skierowana frontem na północ ku murawie.
   - Duża ciemna tablica z okrągłą białą tarczą zegarową Omega / ŁKS z cyframi rzymskimi.

5. **Płyta Boiska**:
   - Pełnowymiarowe boisko piłkarskie $105\text{ m} \times 68\text{ m}$ z fotorealistyczną murawą PBR (CC0 ambientCG) i 20 naprzemiennymi pasami koszenia.
   - Oficjalne kredowe oznaczenia PZPN / FIFA (linie, koło środkowe $R=9.15\text{ m}$, pola karne, łuki).
   - Bramki z siatkami.
   - Pas dawnej bieżni (8 m) porośnięty trawą aż do ogrodzenia: model pokazuje stan z lat 2010–2012.

6. **Otoczenie (stan z 2012 r.)**: teren i plac wokół stadionu, Atlas Arena i 96 drzew (EZ-Tree) z ortofotomapy 2013. Dalej osobny model `okolica.glb`: grunt z ortofotomapy 2012 (al. Unii, tory i perony Łodzi Kaliskiej, al. Mickiewicza), ok. 800 budynków z OpenStreetMap odfiltrowanych do stanu z 2012 r. (wieżowce za Galerą przy al. Włókniarzy) i estakada al. Włókniarzy. Szczegóły i plan: [`docs/otoczenie.md`](docs/otoczenie.md).

Wymiary, kalibracja ortofotomapy, mapa zdjęć archiwalnych i otwarte pytania: [`docs/zrodla.md`](docs/zrodla.md).

---

## 🚀 Uruchomienie Wirtualnego Spaceru (Three.js)

```bash
# Instalacja zależności
npm install

# Uruchomienie serwera deweloperskiego (http://localhost:3000)
make run        # wariant publiczny; prywatny przez ?sv i hasło
make dev-run    # pełny pakiet bez ?sv i bez hasła (zdjecia/demo/HASLO.txt, tylko localhost)
```

Aplikacja uruchomi się pod adresem: `http://localhost:3000/`.

### Sterowanie:
- **[1]–[8]:** Teleportacja do kluczowych sektorów:
  - `1` — Środek Murawy
  - `2` — Korona Trybuny Głównej (Rząd 33)
  - `3` — Loża VIP
  - `4` — Zegar (Łuk Południowy)
  - `5` — Galera (Al. Unii Lubelskiej)
  - `6` — Jupiter NW
  - `7` — Bramka Południowa
  - `8` — Tunel pod Trybuną Główną (schody na widownię)
- **[L]:** Przełączanie oświetlenia Dzień / Noc (włączenie jupiterów).
- **[O]:** Pogoda: pochmurne popołudnie (17.09, 16:00), upalne bezchmurne popołudnie (20.07, 17:30, niebo z modelu atmosfery, ostre cienie), mgła (nocą świeci w niej światło jupiterów), burza (deszcz, błyskawice, mokra murawa z kałużami w polu bramkowym); każda także nocą.
- **[M]:** Dźwięk pogody wł./wył. (deszcz, grzmoty; startuje po pierwszym kliknięciu lub klawiszu).
- **Menu główne** (po wczytaniu, w zwiedzaniu przycisk „Menu” albo [G]): dwie ścieżki — **Zwiedzanie** (spacer, dron, punkty widokowe, pora dnia, pogoda, kibice, drużyna pokazowa) i **Mecz** (derby z Widzewem, zawsze jako nr 10 ŁKS, Marek Saganowski; wybór pory, pogody i kamery). W meczu ekran zwiedzania jest schowany, a jego klawisze nieaktywne.
- **Mecz:** od pierwszych sekund widok z oczu zawodnika: kolumny obu drużyn w tunelu harmonijkowym, marsz do wylotu, trucht do rzędów przy linii środkowej, ustawienie do rozpoczęcia ([Enter] / A pomija wstęp). Sterowanie jak w FIFA, akcje zależne od tego, czy masz piłkę:

  | | klawiatura i mysz | pad Xbox |
  |---|---|---|
  | bieg / sprint | WASD / Shift | lewa gałka / RT |
  | podanie po ziemi; bez piłki: pressing (trzymane) | PPM | A |
  | strzał (przytrzymaj: siła); bez piłki: odbiór przy rywalu z piłką, główka (strzał) do lecącej piłki, inaczej przepchnięcie | LPM | B |
  | z piłką (kamera akcji / telewizyjna): prawa gałka do przodu — pchnięcie piłki i dobiegnięcie, w bok — zwód (krok odstawny, rywal obok daje się nabrać), do tyłu — cofnięcie piłki podeszwą z obrotem | — | prawa gałka do końca |
  | nisko na nogach: z piłką osłona plecami do rywala (stojąc odebrać prawie się nie da), bez piłki krycie bokiem | lewy Alt (trzymany) | LT |
  | główka do lecącej piłki: zgranie do partnera / wybicie | PPM / F | A / X |
  | strzał techniczny (wolniejszy, podkręcony do środka bramki) | G | RB + B |
  | mocne podanie po ziemi | C | RB + A |
  | górą, przy linii końcowej dośrodkowanie; bez piłki: wślizg | F | X |
  | mocne górą / mocne dośrodkowanie (płasko, szybko) | X | RB + X |
  | prostopadła; bez piłki przy ataku rywala pod naszą bramką (trzymane): wyjście bramkarza do napastnika | R | Y |
  | prostopadła górą (nad obrońcami; z RB mocna) | T | LB + Y |
  | przepchnięcie / wślizg / główka wprost | E / Q / Spacja | — |
  | rozglądanie (z oczu), obrót kamery (za zawodnikiem) | mysz | prawa gałka |
  | kamera: akcja (domyślna) → z oczu → za zawodnikiem → telewizyjna | V | View |
  | zmiana zawodnika (kamera telewizyjna, bez piłki): partner najbliżej piłki | Tab | LB |
  | odległość kamery akcji / wysokość telewizyjnej: trzy stopnie | Z | krzyżak ↑ ↓ |
  | pressing drużyny: niski / średni / wysoki | ← → | krzyżak ← → |
  | radar (boisko z góry na dole ekranu, jak w FIFA: ŁKS czerwone, Widzew żółte, piłka biała, sterowany z obwódką; włącz / wyłącz, zapamiętywane) | H | pauza → Radar |
  | bramkarz z piłką w rękach (sterowanie przechodzi na niego po chwycie): rzut ręką / wykop, ruch w polu karnym | PPM / F, LPM | A / X, B |
  | pauza (tam też kamera, odległość kamery, radar, podpowiedzi sterowania — domyślnie wyłączone) | Esc | Menu |
  | pominięcie wstępu, przerywnika z kartką, cieszynki i powtórki | Enter | A |

  Z oczu celuje się wzrokiem (wysokość strzału ze spojrzenia); w kamerach z zewnątrz kierunkiem ruchu (strzał w stronę bramki trafia w miejsce na linii z wychylenia, wysokość z siły). Strzałka na krawędzi ekranu pokazuje piłkę poza kadrem, żółty grot — daleką piłkę; w kamerach z zewnątrz nad sterowanym zawodnikiem numer i nazwisko (białe z czarną obwódką) z paskiem kondycji, a pod nim pierścień z grotem w stronę biegu. W kamerze telewizyjnej, jak w FIFA, sterowanie przechodzi samo na partnera, który przejmie piłkę (po podaniu, odbiorze); wysokość tej kamery także w menu meczu i w pauzie.
- **[P]:** Drużyna ŁKS w strojach z sezonu mistrzowskiego 1997/98: pierwsze naciśnięcie — wybiegnięcie z tunelu harmonijkowego, rząd przy linii środkowej przodem do trybuny głównej, potem rozbiegnięcie na pozycje (4-4-2); drugie — rozgrzewka z piłkami (pary podające, żonglerka, ćwiczenia, dośrodkowania do bramkarza); trzecie — drużyna schodzi.
- **[K]:** Tryb Kibice: flagi kibiców na siatce Galery (KOZINY, FORZA ŁKS, BAŁUTY, TEOFILÓW…, z meczu z Cracovią 5.03.2012).
- **[V]:** Przełączanie trybu: Spacer (widok FPV z kolizjami, grawitacją i wchodzeniem po stopniach do 48 cm) / Dron (lot swobodny).
- **Mysz + WASD + Shift:** Rozglądanie po kliknięciu w canvas, poruszanie się, sprint.
- **Spacja:** skok (Spacer, ok. 0.5 m) / wznoszenie (Dron). **[C]:** opadanie (Dron).
- **Pad Xbox w zwiedzaniu** (bez klikania w canvas): lewa gałka ruch, prawa rozglądanie, RT sprint, A skok / wznoszenie, B opadanie (Dron), LB / RB poprzedni / następny punkt widokowy, View Spacer / Dron, krzyżak ↑ dzień / noc, → pogoda, ← kibice, ↓ drużyna, Menu — menu główne.

### Test fizyki

```bash
npm run test:physics
```

Uruchamia Vite i headless Chrome, sprawdza grawitację, wysokość skoku, schodzenie i wchodzenie po stopniach trybuny głównej i Galery, schody tunelu (także poza osią), przejście tunelem Galery, ogrodzenie oraz teren za stadionem.

---

## 🌥️ Oświetlenie

Pochmurne popołudnie (17.09.2011, 16:00): słońce liczone z położenia Łodzi i obrotu osi stadionu (`src/lighting.ts`),
światło otoczenia z HDRI [Overcast Soil (Pure Sky)](https://polyhaven.com/a/overcast_soil_puresky), Poly Haven, CC0
(`public/assets/env/`), AO wypalone w Blenderze dla betonu i placu, ziarno i mapowanie tonów (`src/postfx.ts`).

Pogoda (`src/weather.ts`, [O]): presety dnia i nocy (data i położenie słońca, ostrość cieni, IBL, mgła, rozpraszanie
światła jupiterów), deszcz jako odcinki zawijane wokół kamery w shaderze (pod daszkiem sucho), błyskawice rozjaśniające
niebo i światło otoczenia. Dźwięk (`src/ambience.ts`) jest syntetyzowany w WebAudio bez nagrań: deszcz z trzech
warstw (szum, krople, daleki deszcz), przytłumiony w hali i tunelach, grzmoty po błyskawicach z opóźnieniem zależnym od
odległości uderzenia (343 m/s), bliskie z trzaskiem. Murawa boiska jest liczona w shaderze (`src/pitch.ts`): kolor
z palety, struktura z luminancji Grass001 w dwóch skalach, pasy koszenia zależne od kierunku patrzenia, wydeptane pole
bramkowe z prześwitami błota, przerzedzone okolice punktów karnych i środka, mokra murawa w deszczu. Z bliska (kamera
nisko, do ok. 6,5 m) źdźbła z 6 oświetlanych warstw nad murawą (pochylone w kierunku koszenia, białe na liniach); ok.
1,2 ms GPU na Radeonie 860M, wyłączane, gdy adaptacyjna rozdzielczość zejdzie o dwa kroki.

Noc: cztery jupitery jako `SpotLight` ze statycznymi mapami cieni (cień bramki rozchodzi się gwiazdą, daszek i stropy
tuneli nie przepuszczają światła), odbicie od murawy jako światło otoczenia, świetlówki w tunelach trybuny głównej
(dwa światła punktowe przypinane do lamp najbliższych kamery). Poświata głowic i smugi w powietrzu to rozpraszanie
liczone analitycznie w przejściu „finish” (`src/postfx.ts`), bez sprite'ów i stożków; do tego bloom z piramidy.

Render: scena do jednego celu MSAA 4× R11G11B10F z głębią, potem jedno pełnoekranowe przejście na ekran. Światła
niepotrzebne w danej porze są ukryte (nie wchodzą do shaderów); warianty nocne kompilowane w tle po wczytaniu.
Rozdzielczość dopasowuje się do 60 FPS (`src/quality.ts`, skala 1…0,58; `?scale=0.75` ustala ją na stałe).

```bash
npm run perf            # czas GPU (Vulkan, timer query) i draw calle w 4 ujęciach, dzień i noc; zrzuty w .shots/
npm run test:quality    # adaptacyjna rozdzielczość bez GPU
```

## ⚽ Piłkarze

Strój z sezonu 1997/98 rysuje `tools/players/kit_textures.py` (biała koszulka z rombem ATLAS, szachownicą i czerwonymi
bokami, herb z `tools/players/przeplatanka.png`, numery; czerwone spodenki, białe getry) i strój Widzewa (żółta
koszulka w delikatne prążki, czarny pas z napisem sponsora, trzy paski na ramionach, herb z
`tools/players/herb_widzew.png`; czarne spodenki, żółte getry; bramkarz w granatowym). `tools/players/build.sh`
przerabia w Blenderze gotowy model z rigiem — publikowany jest [„Man Player”](https://sketchfab.com/3d-models/man-player-4c7133dbb06e4136891d59231372d818)
autorstwa RiverofCreative (Sketchfab, CC BY 4.0), plik źródłowy w `build/players/src/` (poza gitem; profil
`PLAYER_MODEL`, domyślnie `man`): wzór przeniesiony
na UV koszulki przez punkt 3D każdego texela, spodenki, buty i getry przemalowane, klipy Mixamo (`build/mixamo/*.fbx`,
pobrane z konta Mixamo, poza gitem) przeniesione na kości modelu względem pozy odniesienia. Wynik: `public/assets/pilkarze.glb`,
`pilkarze.json`, stroje klubów (koszulki z numerami, bramkarz, spodenki, getry) w `public/assets/textures/pilkarze/<klub>/`. W grze (`src/team.ts`) klony modelu z własnymi
mikserami, piłki z 32 łat liczone w shaderze, miękkie cienie na murawie od słońca albo od czterech masztów.

Na plecach nazwiska z wyjściowych składów derbów ŁKS – Widzew 2:3 z 8 listopada 1997 (I liga, 15. kolejka;
[90minut.pl](http://www.90minut.pl/mecz.php?id_mecz=69619)), numery na koszulkach z plansz składów transmisji Canal+
(ŁKS: 1, 3–11, 15; Widzew: 1, 2, 3, 5, 7, 9, 11, 13, 15, 16, 19); składy w `src/squads.json` (czyta je gra
i `tools/players/kit_textures.py`).

Mecz (`src/match.ts`, menu główne): kamera w miejscu oczu sterowanego zawodnika (`src/fp.ts`): pozycja stawu głowy z
animacji, wygładzona poziomo, z kołysaniem kroku; głowa zwinięta w punkt cofnięty do wnętrza tułowia (skóra szyi nie
wchodzi w kadr), więc widać własne nogi, piłkę przy stopach i ręce. Wstrząs kamery z „traumy” (strzał, zderzenie,
wślizg), szersze pole widzenia w sprincie, przechył w skrętach, chwilowe zatrzymanie klatki przy mocnym strzale; praca
rąk w biegu i przepchnięcie oburącz dokładane proceduralnie na kościach ramion po mikserze. IK po mikserze (`legIk`,
`headReach` w `src/team.ts`): przy podaniu, strzale i odbiorze czubek buta (stopa zmierzona w klipie) sięga piłki
w chwili kontaktu (udo i łydka, prawo cosinusów), przy prowadzeniu i przyjęciu bliższa stopa dotyka piłki, przy
główce tułów i szyja pochylają głowę do piłki; piłka nie jest już ściągana do buta. Lokomocja z prędkości
względem tułowia (chód, trucht, bieg, sprint, krok odstawny, bieg tyłem, prowadzenie piłki), czynności z chwilą kontaktu
zmierzoną w klipach (strzał, podanie, główka, wyrzut z autu, parady bramkarza startujące od środka klipu tak, by dłonie
doszły do piłki w chwili jej przelotu). Piłka (`src/ball.ts`): opór powietrza, podkręcenie (Magnus), odbicia od murawy,
słupków i poprzeczki, siatka bramki. AI pozostałych 21: ustawienie przesuwane za piłką, pressing (poziom drużyny:
niski — doskok dopiero na własnej połowie, blok cofnięty; wysoki — dwóch doskakuje na całym boisku, pomocnicy kryją
krótko, blok wyżej), odbiory i wślizgi, podania z oceną wolnej linii, strzały, główki (wybicie, zgranie, strzał; do
górnej piłki biegnie się w miejsce, gdzie spadnie), bramkarz; aut, rożny (atakujący w polu karnym, broniący w strefie),
od bramki, rzut wolny, karny, gol, przerwa, koniec (zegar 6×). Rożny i rzut wolny ŁKS wykonuje gracz. Przy rozpoczęciu
obie drużyny czekają na swoich połowach (rywal poza kołem, partner rozpoczynającego na kole), aż piłka ruszy ze środka;
gdy rozpoczyna ŁKS, sterowanie przechodzi na zawodnika przy piłce, a bez podania przez 3 s podanie otwierające
wykonuje się samo. Podanie od partnera bramkarz przyjmuje nogą (bez parady i chwytu); w kamerze z boku sterowanie
przechodzi na niego i można z nim wyjść w pole. Trzymane Y / R przy ataku rywala: bramkarz wybiega do napastnika —
wybiera piłkę spod nóg, mija się z nią albo fauluje (karny i żółta kartka). Bramkarza z piłką w rękach nikt nie atakuje (rywale stoją 6 m dalej). Podanie po
ziemi jest lekko dociągane pod nogę adresata (ostatnie 2 m), adresat i zawodnik bez rywala w pobliżu przyjmują piłkę
z nieco dalszego zasięgu, a piłka dotacza się wtedy do stopy. Przy prowadzeniu (chód, bieg, sprint, obroty) piłki się nie traci —
tracą ją tylko podanie, strzał, rywal i pchnięcie; dotknięcie w zasięgu wypadu nogi, wolno i w obrotach piłka przy
nodze. Atak skrzydłem: skrzydłowy AI biegnie do linii końcowej i dośrodkowuje, napastnicy wbiegają na bliższy i dalszy
słupek, pomocnik na 11.–14. metr; dośrodkowanie gracza (X / F z tercji rywala przy linii bocznej) leci na głowę
najlepiej ustawionego partnera; główka napastnika w polu karnym wygrywa częściej pojedynek, idzie w róg z dala od
bramkarza i trudniej ją obronić. W ataku cała drużyna podłącza się szybciej i wyżej (boczni obrońcy dobiegają
skrzydłem, wyżej przy wyższym pressingu). Wyrzucony z boiska schodzi do tunelu. Odbiór w trakcie zamachu do podania lub strzału prawie się nie udaje, a świeżo zagranej piłki
rywal stojący przy podającym nie zbiera z nogi (może ją najwyżej zablokować ciałem). Podanie po ziemi (A / PPM): krótszy
zamach, siła dobrana do odległości, adresat w kierunku celowania z wolną linią podania (krótkie rozegranie od tyłu); strzały z daleka
mają większy rozrzut, a bramkarz pewniej je broni. Rzut wolny: wykonawca od razu przy piłce i (gdy wykonuje gracz, także przy rożnym) przyklejony za nią — gałka
albo spojrzenie obraca go wokół piłki; mur na 9,15 m, partnerzy
wychodzą do krótkiego podania i wbiegają w pole karne; przy ładowaniu strzału i stałym fragmencie strzałka na murawie
pokazuje kierunek (długość i kolor z siły). Przy wyrzucie z autu i stałym fragmencie wykonawca jest chroniony (rywal trzyma dystans, nie wolno
go wślizgiem); świeżo wygrana piłka po wślizgu albo kiwce zostaje przy nodze zwycięzcy.

Sędziowie (`Officials` w `src/team.ts`): główny w koszulce w fioletowo-czarne pionowe paski z naszywką PZPN
(`tools/players/naszywka_sedziow.png`) i czarnych spodenkach, trzyma się po przekątnej
od piłki; liniowi na przeciwnych połówkach, wzdłuż linii bocznych na wysokości przedostatniego obrońcy, z chorągiewkami
w żółto-czerwoną kratkę. Spalony liczony z chwili podania, odgwizdany przy przyjęciu, liniowy podnosi chorągiewkę.
Faule i kartki: wślizg od tyłu w 90% czerwona, faul taktyczny ostatniego obrońcy (DOGSO) czerwona, lekki wślizg
w pierwszych minutach kończy się upomnieniem, druga żółta to czerwona; faul w polu karnym — karny. Przerywnik z kartką:
kamera na sędziego unoszącego kartkę, ukarany się złości, koledzy protestują; czerwona zdejmuje zawodnika z boiska
(drużyna gra w dziesiątkę, przy wykluczeniu gracza sterowanie przechodzi na partnera). Po golu strzelec biegnie do
chorągiewki rożnej i się cieszy, dobiegają koledzy, potem powtórka z 9 s (taśma 30 Hz: pozycje, klatki mikserów,
piłka) w zwolnieniu z kamery telewizyjnej.
Dźwięki syntetyzowane (`src/sfx.ts`): gwizdek z kulką, uderzenia, kroki (korki na betonie tunelu z pogłosem), słupek,
siatka, zderzenia, wślizg po trawie, oddech zmęczonego zawodnika. Kamery: akcji (domyślna; z boku od trybuny głównej, 19–33 m od piłki,
kilku najbliższych zawodników w kadrze, jedzie za akcją z opóźnieniem; we wstępie na wylot tunelu), za zawodnikiem
(orbita, wraca za plecy biegnącego) i telewizyjna (z trybuny głównej, jedzie za piłką); pad przez Gamepad API (`src/gamepad.ts`), menu obsługiwane padem
(`src/menu.ts`). Tempo: biegi 0,9 pełnej prędkości. Klipy Mixamo meczu: chód, sprint, krok odstawny, bieg tyłem, strzał
w biegu i z miejsca, główka, wślizg, upadki, wstawanie, reakcje na uderzenie, wyrzut z autu, parady, wykop, cieszynki
(radość, pięść), złość, protest, wskazanie (sędzia).

Wariant `?sv` używa tego samego modelu (Man Player); profil `PLAYER_MODEL=cr` zostaje tylko do porównań w `build/`.

Kibice (`src/crowd.ts`; w meczu zawsze, w zwiedzaniu razem z flagami pod [K]): ok. 11,5 tys. postaci jako sprite'y
w jednym rysowaniu instancji. Atlas (`tools/fans/build.sh`, `tools/fans/build_fans.py`): 20 wariantów z 6 postaci
Mixamo w zwykłych ubraniach (sweter, dres, koszula, robocza kurtka z czapką), przemalowanych na biało, czerwono
i czarno (luminancja tekstury × kolor), 6 animacji trybun (stanie, oklaski, pięści w górze, radość, skakanie i szalik
nad głową — poza ustawiana proceduralnie, szalik między dłońmi) wyrenderowane w Blenderze z przodu i z tyłu; druga
warstwa to biało-czerwony szalik, który ma część kibiców. Dobór ubrań strefami: Galera w większości na biało, klatka
gości na czerwono z pojedynczymi czarnymi, reszta stadionu w zwykłych ubraniach.
Prostokąty obracane do kamery wokół pionu, przód albo tył zależnie od strony patrzenia, klatka animacji w shaderze z
czasu, fazy kibica i stanu trybuny (gospodarze, goście; reakcja rozchodzi się falą). Miejsca: krzesełka z modelu
stadionu (instancje w GLB) i stopnie bez krzesełek z wymiarów builderów (sektor górny trybuny głównej, łuk północny z
klatką gości, beton łuku południowego, dół południowej sekcji Galery); zapełnienie jak na derbach z 1997 roku (Galera
i klatka gości pełne). Reagują na wybiegnięcie (Galera unosi szaliki), rozpoczęcie, strzały i gole.

Doping (`src/crowdAudio.ts`, WebAudio; w meczu i w zwiedzaniu przy widocznych kibicach [K]): szum stadionu, „uuu” po strzale, ryk po golu, goście z klatki syntetycznym
chórem „Wi-dzew!”, gospodarze z Galery „Eł-Ka-Es!” z klaskaniem (formanty na piłach, renderowane offline). Wariant
`?sv` gra zamiast chóru nagrania kibiców ŁKS: wejście drużyn przy „W naszym mieście Łodzi”, potem przyśpiewki losowo
z przenikaniem. Nagrania (cudze) są tylko w szyfrogramie `public/assets/doping_sv.enc`; cięcie po krzywej nowości
widma (`tools/doping/granice.py`), Opus 48 kHz, paczka i szyfrowanie `tools/doping/build.sh`. Głośność i panorama od
położenia kamery względem Galery i klatki gości; w tunelu (tylko widok z oczu) tłum przytłumiony i z pogłosem,
otwiera się przy wyjściu na murawę.

Komentarz (`src/commentary.ts`, tylko wariant `?sv` / `make dev-run`): nazwisko zawodnika przy przejęciu piłki
i odbiorze, wycięte z odczytu składów przed meczem w transmisji Canal+ z 8.11.1997, oraz okrzyki komentatorów z tego
meczu: „uwaga”, „groźnie pod polem karnym” (akcja pod polem karnym, raz na atak), „strzelał!”, „uwaga i bramka!”,
„ogromne zamieszanie i nie ma bramki” (parada), „no i proszę” (chwyt bramkarza), „rzut rożny”, „żółta kartka”;
w tunelu „ŁKS, Widzew… po raz pierwszy w historii łódzkich derby spotyka się lider i wicelider” albo „zaczynają się
łódzkie derby”, po golu ŁKS „w tej chwili nowym liderem jest zespół Łódzkiego Klubu Sportowego”, po golu Widzewa
„tak jest!”.
Cicho, w paśmie telewizyjnym, nigdy dwie wypowiedzi naraz. Nagrania (cudze) tylko w szyfrogramie
`public/assets/komentarz_sv.enc`; cięcie po znacznikach słów z transkrypcji Whisper, `tools/komentarz/build.sh`.

Oprawa (`src/tifo.ts`): sektorówki na Galerze (ŁKS, „Rycerze Wiosny”, „Galera”) i w klatce gości (WIDZEW)
rozwijane od dołu przy wejściu drużyn, flagowisko biało-czerwono-białych chorągiewek na tyczkach, wieczorem
stroboskopy; race (rdzeń, poświata, dym z wiatrem) wzdłuż korony Galery i w klatce gości przy wejściu, losowo po golach,
pojedyncze rzucane między sektorami.

```bash
node tools/team_shots.mjs     # zrzuty drużyny w kolejnych fazach i czas GPU (dzień, noc)
node tools/weather_shots.mjs  # każda pogoda w dzień i w nocy z kilku ujęć i czas GPU
node tools/match_shots.mjs    # mecz z pierwszej osoby: tunel, marsz, rozpoczęcie, prowadzenie, sprint, strzał, przepchnięcie, wślizg, widok z góry, czas GPU
node tools/crowd_shots.mjs    # kibice z kilku miejsc i czas GPU
node tools/derby_shots.mjs [noc]  # oprawa przy wejściu, sędziowie, przerywnik z kartką, cieszynka i powtórka
node tools/match_trace.mjs 60 # mecz bez obrazu: posiadanie co 0,5 s i zdarzenia (podania, odbiory, parady, gole); SHOT=yaw,pitch,siła — strzał gracza
```

## 🛠️ Rekonstrukcja w Blenderze (CLI)

Wszystkie elementy stadionu generowane są w pełni parametrycznie przez skrypty w katalogu `tools/`:

```bash
# 1. Złożenie modelu, wypalenie AO (Cycles, ~2 min) i kompresja (meshopt + WebP)
npm run model:build
#    BAKE_AO=0 npm run model:build   — szybki build bez wypalania AO

# 2. Wyrenderowanie ujęć kinematograficznych
blender -b --python tools/render_stadium_cinematic.py
```

Wygenerowany model:
- `stadion_lks_pelny.blend` (scena źródłowa Blendera)
- `build/estadio_da_gruz.raw.glb` i `build/ao/` (surowy eksport i wypalone mapy AO, poza gitem)
- `public/assets/estadio_da_gruz.glb` (model skompresowany do Three.js, ok. 5 MB)

Tekstury źródłowe (wejście Blendera i `tools/generate_stadium_textures.py`) leżą w `assets/textures/`.

Pomocnicze:
- `npm run okolica:build`: otoczenie stadionu (`tools/build_okolica.py`) do `public/assets/okolica.glb`; dane OSM i ortofotomapę 2012 pobiera `python3 tools/fetch_okolica_data.py` (wynik w repozytorium).
- `python3 tools/extract_trees_from_ortho.py`: pozycje drzew z ortofotomapy (`tools/data/drzewa_ortofoto.json`).
- `npm run trees:build`: drzewa generowane przez [EZ-Tree](https://github.com/dgreenheck/ez-tree) (MIT; kora z Poly Haven i TextureCan, CC0) w headless Chrome (`tools/generate_trees.mjs`, odmiany w `tools/trees/generate.js`): brzoza, topola, jesion, dąb na pozycjach z ortofotomapy, instancje w `public/assets/drzewa.glb`. Pnie do kolizji są w modelu stadionu (`Drzewa_Pnie_Kolizje`, niewidoczne).
- `blender stadion_lks_pelny.blend --python tools/add_ortho_reference.py`: ortofotomapa jako podkład 1:1 do modelowania „po śladzie”.
- `blender -b --python tools/build_full_stadium.py -- --era 1998 --fbx build/unity/stadium.fbx`: eksport dla portu do Unity (`~/Projects/estadio-unity`, `tools/import-stadium.sh`): FBX w układzie Unity, bez AO i bez zapisu `.blend`. `--era 1998` (`tools/era.py`) buduje stadion z sezonu 1997/98 (bez blachy na łuku północnym, trybuny tymczasowej, T-Mobile, Atlas Areny; bieżnia żużlowa); domyślnie `--era 2012`, jak dotąd.

Do aplikacji trafiają wyłącznie spakowane w GLB — w `public/assets/textures/` potrzebny jest tylko `floodlight_glow.png` (poświata latarni ulicznych, `src/lighting.ts`).
