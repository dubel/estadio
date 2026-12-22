# Przekazanie: start etapu 0 (wspólna baza aren)

Notatka dla nowej sesji (2026-12-22). Zbiera ustalenia z sesji, w której powstał research i plany aren, żeby
nie trzeba było ich odtwarzać.

## Co jest gotowe

- **Research** (nieśledzony w git): `reports/Stadiony końca lat 90 jako areny.md` (ranking, karty stadionów,
  źródła, sprzeczności), notatki w `research_notes/Stadiony końca lat 90 jako areny/` (sześć plików `.md`)
  i `zalaczniki/`: skrypty zapytań GUGiK (`q2.py`, `ql.py`, `qz.py`), listy lat ortofotomap, LiDAR-u i zdjęć
  lotniczych, kafle ortofotomap Poznania, Wronek i Grodziska, klatki z nagrań Widzewa leżą w `zdjecia/areny/` (poza gitem: kadry z transmisji TVP i Canal+).
- **Plany** (nieśledzone w git): `docs/areny/README.md` (wspólne założenia), `widzew.md`, `lech.md`, `gks.md`,
  `legia.md`. Kolejność budowy: Widzew, Lech, GKS Katowice, Legia.
- Nic nie jest zacommitowane. Commit i push tylko na wyraźne polecenie użytkownika.

## Decyzje użytkownika

1. Areny poza ŁKS mają być **grywalne i rozpoznawalne**, nie wierne. ŁKS zostaje jedynym stadionem odtwarzanym
   dokładnie. Liczą się: grywalne boisko, układ trybun, elementy charakterystyczne, barwy. Reklamy i bandy
   na razie nieważne.
2. **Widzew bez przełączników stanu**, w wersji łatwiejszej: wiosna 1998, trybuna A bez dachu. Ustalone
   na nagraniach: brak dachu 9.05 i 20.05.1998, dach jest 13.09.1998.
3. **Klimat kibolski** ma być wyróżnikiem gry: flagi na płocie, kocioł, klatka gości (w arenach poza ŁKS siedzą
   w niej kibice ŁKS), race, oprawa. Dlatego oprawa ma działać na strefach z danych areny, nie na Galerze.

## Zakres etapu 0

Pełny opis: `docs/areny/README.md`, rozdział „Architektura”, i `docs/areny/widzew.md`, „Etap 0”.

**Buildery (to repo):**
1. `tools/arena_kit.py`: prymitywy wydzielone z builderów ŁKS (obrys widowni jako polilinia, wał ze stopniami
   wzdłuż obrysu, krzesełka i ławki z funkcją koloru, ogrodzenie czoła, maszt z wymiennym typem głowicy,
   zegar i tablica, murawa z liniami bez bieżni). Źródła do wydzielenia: `tools/build_horseshoe_bowl.py`
   (`stadium_path`, `build_bowl`, `build_pitch_and_track`, `build_pitch_lines`, `build_scoreboard`),
   `tools/build_seats.py` (`place_seats`), `tools/build_floodlight_mast.py` (`build_floodlight_mast`).
2. Manifest `arena_lks.json` zapisywany obok FBX przez `build_full_stadium.py -- --fbx …`, z obecnych stałych
   ŁKS: punkty kontrolne boiska, `azimuth_deg`, maszty, kamera tv, strefy widowni z rolami, strefy oprawy
   (`kociol`, `klatka_gosci`, `plot`, `korona`, `gniazdo`), zegar. Format opisany w README planów.
3. Szkielet `tools/build_arena.py -- --arena <id> --fbx …` i pusty `tools/arenas/`. Sam Widzew to już etap 1
   i dalej, nie etap 0.

**Unity (`~/Projects/estadio-unity`):**
1. Flaga playera `-arena lks|widzew|lech|gks|legia` (domyślnie `lks`) w `Config`.
2. Odczyt manifestu zamiast stałych ŁKS w trzech miejscach: `Runtime/Crowd/Crowd.cs` (stałe i `Spots()`),
   `Editor/Setup.cs` (`Jupiters()`, tablica `heads`), `Runtime/Cameras/CameraRig.cs` (`TvHeights`).
3. `tools/import-stadium.sh` kopiuje `arena_<id>.json` obok FBX; import aren do `Assets/Estadio/Art/Arenas/<id>/`.
4. `Setup` umie zbudować scenę na arenę (`Match_<id>`, `MatchNight_<id>`); ŁKS zostaje pod obecnymi nazwami.

## Kryteria odbioru

- **Web bez zmian:** domyślny wynik `build_full_stadium.py` (GLB dla weba) bajtowo taki sam jak przed zmianą.
  Zrobić sumy kontrolne przed pierwszą edycją. Reguła z `AGENTS.md` w estadio-unity: wolno dodawać narzędzia
  i flagi builderów bez zmiany domyślnego wyniku dla weba.
- **FBX dla Unity bez zmian** (`--era 1998 --fbx`), poza nowym plikiem manifestu.
- **Unity dla `-arena lks` identyczne jak dziś:** te same pozycje kibiców (test porównujący `Spots()` przed
  refaktorem z odczytem z manifestu), te same maszty, zrzuty `tools/unity.sh shot` z MSAA identyczne
  (`magick compare -metric AE` = 0), `StadiumControlPointsTests` zielone, czas klatki bez regresji.
- Pętla pracy Unity bez edytora: `AGENTS.md` i `docs/PITFALLS.md` w estadio-unity. Otwarty edytor na projekcie
  blokuje tryb wsadowy.

## Uwagi

- Repo estadio-unity może być w trakcie zmian z innej sesji (numery linii w `Setup.cs` się przesuwały). Przed
  edycją sprawdzić `git status` i `docs/ROADMAP.md` („Następny krok”); w razie kolizji zapytać użytkownika.
- Plan migracji i decyzje ADR: `docs/UNITY_MIGRACJA.md` (ADR-12 tłum i oprawa, ADR-14 stan 1998). Areny są
  rozszerzeniem poza ten plan; dopisać je do `ROADMAP.md` w estadio-unity dopiero za zgodą użytkownika.
- Sesja startuje na Claude Opus 5.6 (wydany 21.12.2026, cena jak 5.5). Według dokumentacji lepiej buduje sceny 3D
  kodem; tu przyda się bardziej od etapu 2 aren niż w etapie 0, który jest refaktorem.

## Praca równoległa z innymi sesjami

Na tych repozytoriach mogą równolegle pracować inne sesje Claude albo agenci. Zasoby, na których dochodzi
do kolizji, i co robić:

| Zasób | Kolizja | Zasada |
|---|---|---|
| Projekt Unity (`~/Projects/estadio-unity`) | dwa procesy Unity na tym samym projekcie: blokada `Temp/UnityLockfile`, wspólny `Library/`, otwarty edytor blokuje tryb wsadowy | przed każdym `tools/unity.sh` sprawdzić `pgrep -af '[Uu]nity'` i `Temp/UnityLockfile`; gdy działa cudzy proces, poczekać albo zapytać użytkownika; nigdy nie zabijać cudzych procesów |
| `tools/unity.sh setup` i `bake` | nadpisują sceny, ustawienia URP i lightmapy, na których pracuje inna sesja | uruchamiać tylko, gdy żadna inna sesja nie pracuje nad scenami ani światłem; w razie wątpliwości zapytać |
| `Build/`, `Build-win/`, `.shots/`, `Logs/` | wspólne wyjścia: nadpisany player, cudze zrzuty i logi | własne nazwy zrzutów (np. z prefiksem `arena0_`) i pełne ścieżki `-logFile`; build tylko wtedy, gdy nikt inny nie uruchamia playera |
| Player gry | `pkill -f estadio` zabija też własną powłokę i cudze instancje | zabijać tylko własne procesy, po PID-zie (`AGENTS.md` w estadio-unity) |
| `tools/import-stadium.sh` | nadpisuje `Assets/Estadio/Art/Stadium/` i uruchamia import | jak `setup`: tylko po sprawdzeniu, że nikt inny nie importuje ani nie buduje |
| Blender | wsadowe eksporty piszą do wspólnych `build/` i katalogów tymczasowych | eksporty etapu 0 do osobnego katalogu (np. `build/arena0/`), sumy kontrolne z własnych plików |
| Git (oba repozytoria) | edycje tych samych plików, konflikt indeksu przy jednoczesnym commicie, zmiana gałęzi pod drugą sesją | przed edycją `git status` i `git log -3`; nie przełączać gałęzi, nie robić `stash`, `reset` ani `checkout` cudzych zmian; commit tylko na polecenie użytkownika i tylko własnych plików |
| Serwer deweloperski weba (`make run`, port 3000) | zajęty port, cudzy proces | nie zabijać; jeśli potrzebny, użyć innego portu |
| GPU (Radeon 860M) | bench i zrzuty mierzone razem z cudzym obciążeniem dają fałszywe czasy | przed `bench` sprawdzić, czy nie działa inny Unity, Blender ani przeglądarka z grą; wynik z obciążeniem odrzucić |

Do sprawdzenia, jakie sesje działają, służy lista sesji w aplikacji (`list_sessions`). Gdy inna sesja trzyma
zasób, zapytać użytkownika, zamiast czekać w pętli.

## Limit użycia

Gdy plan użycia zbliża się do limitu (`get_usage`: limit 5-godzinny powyżej ok. 85%), dokończyć bieżący krok
do stanu spójnego, zapisać postęp w `docs/areny/etap0_postep.md` (co zrobione, co zweryfikowane, następny krok)
i zaplanować wznowienie jednorazowym `CronCreate` na kilka minut po czasie odnowienia limitu. Wznowienie zaczyna
od przeczytania `etap0_postep.md`. Twardego odcięcia w środku tury nie da się obsłużyć z wnętrza sesji: wtedy
użytkownik wznawia ją ręcznie, a punktem startu jest ten sam plik postępu.
