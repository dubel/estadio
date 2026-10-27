# Kibice — rozważania (stan na 27.10.2026)

Notatka robocza do powrotu do decyzji. Nic z poniższego planu nie jest jeszcze zaimplementowane.

## Stan obecny

- Tryb „Kibice” (przycisk w HUD, klawisz `[K]`, `src/fans.ts`): 10 flag kibiców na siatce Galery, wyciętych z transmisji ŁKS – Cracovia z 5.03.2012 (https://youtu.be/ewl-wUSjFuw, kadry w `zdjecia/mecz_lks_cracovia_2012/`, atlas `fan_flags.jpg` z `FAN_FLAGS` w `tools/generate_stadium_textures.py`). Falowanie w vertex shaderze, bez cieni.
- Szczegóły źródeł: `docs/zrodla.md`, punkty 14–15.

## Cel

Postacie kibiców na Galerze, które podnoszą szaliki, machają nimi, skaczą, robią „The Poznan” i falę.

## Proponowane podejście techniczne

- **Postać**: low-poly ok. 400–700 trójkątów, generowana skryptem `bpy` (spójnie z resztą pipeline'u), ze szkieletem i klipami animacji kluczowanymi w skrypcie. Gotowe paczki (np. Quaternius CC0) nie mają ruchów z szalikiem, więc i tak trzeba by animować samodzielnie.
- **Animacja przez VAT (vertex animation texture)**: pozycje wierzchołków każdej klatki każdego klipu wypalone do tekstury (float16); shader odczytuje klatkę. Brak skinningu na CPU. Szalik jest częścią siatki — końce przypięte do dłoni, więc machanie, napięty szalik nad głową i skoki to zwykłe klipy. Szalik nie ma fizyki tkaniny.
- **Tłum**: jeden `InstancedMesh` (1–2 draw calle na całą Galerę). Pozycje z krzesełek Galery (już są w modelu jako instancje; kibice stoją na krzesełkach). Atrybuty per instancja: kolor kurtki i czapki, wzór szalika, skala wzrostu, przesunięcie fazy, numer klipu — żeby tłum nie ruszał się jak jeden robot.
- **Choreografia**: „dyrygent” (uniformy per sekcja Galery) wydaje polecenia: szaliki w górę / machanie / skakanie / Poznań; każdy kibic reaguje z losowym opóźnieniem. Fala meksykańska na tym samym mechanizmie (opóźnienie zależne od położenia wzdłuż Galery).
- **The Poznan**: obrót tyłem do boiska, ręce na barkach sąsiadów, skoki. Rozstaw krzesełek w rzędzie (ok. 0,5 m) pasuje do rozstawu ramion, więc dłonie trafiają na barki bez dopasowywania per para.
- **Zapełnienie**: wg nagrania — środkowe sekcje Galery gęsto, brzegi luźniej; ok. 3–5 tys. osób.
- **Wydajność**: 3–5 tys. × ok. 600 trójkątów ≈ 2–3 mln trójkątów. Tłum bez rzucania cieni (mapy cieni są statyczne). Pomiar `npm run perf`. W razie potrzeby impostory (billboardy) dla dalekich postaci i mniejsza liczba na urządzeniach mobilnych.
- **Szaliki**: atlas ok. 16 wzorów odrysowanych (czcionka + kształty, jak bandy w `ads_pitch.png`) na podstawie https://encyklopedialks.pl/kibice/szaliki/. Zdjęć z encyklopedii nie publikujemy — służą jako wzór.

## Etapy

1. Postać + 4 klipy (stanie/klaskanie, szalik w górze, machanie nad głową, skoki), Galera zapełniona wg nagrania, różnorodność ubrań, pomiar wydajności.
2. „The Poznan”, fala, choreografia sekcjami, klawisz wywołujący przyśpiewkę.
3. Machane flagi na kijach (shader jak `cornerFlags.ts` / `fans.ts`), maszty z flagami na koronie Galery (ok. 8 białych masztów na nagraniu), dmuchana puszka VEGAS w narożniku SE, kibice na trybunie głównej i w sektorze gości (Cracovia — niebieskie barwy).

## Ryzyka

- Z bliska postacie będą stylizowane; fotorealizm przy tej liczbie postaci jest poza zasięgiem w przeglądarce.
- Szalik sztywny (część animacji, bez symulacji tkaniny) — przy machaniu powinno to wystarczyć.
- Rozmiar tekstury VAT rośnie z liczbą wierzchołków × klatek; trzeba trzymać klipy krótkie (pętle 1–2 s) i postać lekką.

## Decyzje do podjęcia

1. **Styl postaci**: low-poly czytelny z daleka (rekomendacja) czy bardziej realistyczny kosztem liczby kibiców?
2. **Zakres startu**: sam etap 1 czy od razu etapy 1 + 2 (z „The Poznan”)?

## Inne wnioski z nagrania (poza kibicami)

- Dwie białe tablice reklamowe na koronie przy masztach wschodnich, zwrócone ku boisku.
- Bandy prawdopodobnie zawijają się w narożniku SE w stronę bramki (lkslodz.pl / 1908); w modelu obie linie są proste.
- W marcu murawa była żółta (zima) — możliwy przełącznik pory roku.

## Dźwięk: nagrania dopingu (do wycięcia pętli)

Znalezione na YouTube 27.10.2026 (nie CC). Pobrane pliki trzymać lokalnie (jak `zdjecia/`), na stronę tylko krótkie wycięte pętle — decyzja do potwierdzenia. Przed użyciem odsłuchać każdy fragment: derbowe nagrania mogą zawierać wulgarne lub obraźliwe teksty — bierzemy tylko czysty doping.

Galera, epoka modelu (2011–2012):
- ŁKS – Widzew 1:1, Galera doping (07.04.2012), 9:58 — najlepszy kandydat: https://youtu.be/Gzc2MSGGulE
- ŁKS – Wisła Kraków (23.10.2011), 12:02: https://youtu.be/TB_K23nvcZ0
- ŁKS – Jagiellonia 1:1 (26.11.2011), 2:28: https://youtu.be/cT1d5UbPwTo
- Radość po golu, derby 2011, 2:16 (wybuch radości): https://youtu.be/3hILbx4AgV8
- PP: ŁKS – Ruch Chorzów (21.09.2011), 19:49: https://youtu.be/X2NpztVbm8s

Galera później (sama, przed rozbiórką):
- ŁKS – MKS Kluczbork, doping Galery, 6:45: https://youtu.be/HaTfLpadFXQ
- ŁKS – Flota Świnoujście, doping, 9:42: https://youtu.be/IVYUSmh6H40
- Fanatycy z Galery, 1:23: https://youtu.be/HCm0Lf8PsTU
- Galera Warriors (27.10.2013), 1:48: https://youtu.be/1CgeGyx6lHs
- Ostatnie chwile Galery, 0:21: https://youtu.be/DKt4F2IP3h0

Konkretne przyśpiewki:
- „Tylko wariaci są coś warci” — ŁKS Koziny, 3:38: https://youtu.be/mnyrJPH0sbM
- „Miłości jedyna ma…”, 0:57: https://youtu.be/3AJY3DjDlSM
- „Gdy idę korytarzem…”, 0:51: https://youtu.be/K-3VqsTJMGc
- „Kto nie skacze, ten z Galery” (śpiewa Widzew na derbach — wzór rytmu skakania, nie doping ŁKS), 0:47: https://youtu.be/SvUf3feRtHE
- The Bootels – „Rodowici – ŁKS” (piosenka studyjna, nie trybuny): https://youtu.be/e3E1QI36V64

Sektor gości ŁKS na wyjazdach 2011/12 (czysty doping ŁKS bez gospodarzy): Śląsk – ŁKS https://youtu.be/UX-BBNr7kBI, Lechia – ŁKS https://youtu.be/NzkSwjJEjxY, Bełchatów – ŁKS https://youtu.be/M1EcWexhYIQ

Plan: pobrać same ścieżki audio, wyciąć pętle (szum tłumu, szaliki, skakanie, radość po golu), podpiąć pod „dyrygenta” choreografii, z płynnymi przejściami.
