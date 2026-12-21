# Plan migracji Estadio da Gruz do Unity

Plan roboczy portu gry „Derby Łodzi 8.11.1997” (mecz ŁKS – Widzew) z three.js do Unity. Port obejmuje tylko
mecz; spacer po stadionie zostaje w wersji webowej.
Opracowany na podstawie obecnego kodu (`src/*.ts`, ok. 9,3 tys. linii), narzędzi w `tools/` oraz wniosków
z `~/Documents/GitHub/gamedev-kb` (`lessons/unity-workflow.md`, `perf-igpu.md`, `assets-import.md`) i z portu
yacht → yacht-unity (`~/Projects/yacht-unity/docs/PITFALLS.md`, `docs/migration/*`).

Dokument jest punktem startowym nowej sesji. Po założeniu repo Unity przenosimy z niego `docs/ROADMAP.md`
(fazy, „Następny krok”) i dopisujemy własne `docs/PITFALLS.md`.

---

## 0. Streszczenie decyzji

| Obszar | Decyzja | Dlaczego |
|---|---|---|
| Silnik | Unity 6000.6.3f1, URP (Forward+), Vulkan; player Linux x86_64 i Windows | ten sam stos co mir i yacht-unity; HDRP odrzucone w KB (860M) |
| Repo | nowe `~/Projects/estadio-unity`, namespace `Estadio`; web zostaje w `estadiodagruz` | wersja webowa dalej jest publicznym demo pod dubel.dev/estadio |
| Źródło geometrii | dalej buildery Blendera w `estadiodagruz/tools`, nowy eksport FBX dla Unity | jedno źródło prawdy, bez przepisywania 15 builderów |
| Postacie | FBX Humanoid (Blender) z klipami Mixamo, odtwarzane przez `PlayableGraph` (port semantyki `AnimationMixer`), IK ręczne w `LateUpdate` | parytet z `team.ts`, prosta powtórka; pułapki glTFast z animacją (KB) |
| Symulacja | czysty C# w układzie współrzędnych z TS, stały krok 120 Hz, ziarnisty RNG | testy zgodności z TS liczba w liczbę, determinizm zrzutów |
| Kamery | Cinemachine 3 (action, tv, follow) + własna kamera z oczu | blending, szyny, tłumienie za darmo |
| Światło | wypalone GI stadionu (Progressive GPU, Shadowmask), słońce i jupitery realtime z cieniem tylko dla dynamicznych | największy realny zysk jakości vs web |
| UI | UI Toolkit (runtime), nawigacja padem z Input System | menu, pauza, HUD, radar |
| Input | Input System only (`activeInputHandler = 1`), jedna klasa `EstadioInput` (wzorzec `MirInput`), jedna instancja na urządzenie przypisane do drużyny | KB, ADR-16 |
| Pętla agenta | `tools/unity.sh` (setup, build, build-win, tests, method, shot, bench, run, trace) z flagami playera i JSON-em stanu | KB, sprawdzone w yacht-unity |
| Audio | synteza z WebAudio przeliczona do `AudioClip` przy starcie + Audio Mixer; prywatne nagrania jako Vorbis w zaszyfrowanym bundlu | Unity nie dekoduje Opus/webm z pamięci |
| Zakres | **tylko gra** (mecz); swobodnego spaceru po stadionie w Unity na razie nie ma | spacer zostaje w wersji webowej |
| Stan stadionu | **rok 1998** (sezon derbów 1997/98), nie 2012: bez blachy falistej na łuku północnym, bez trybuny tymczasowej pod łukiem południowym, bez reklam T-Mobile i T-Mobile Ekstraklasa | ADR-14 |
| Opcje | rozbudowane menu opcji: grafika, obraz, audio, sterowanie, gra | ADR-15 |
| Mecz i strony | jeden mecz (te same derby 8.11.1997); ekran wyboru strony jak w FIFA: każde urządzenie (klawiatura, każdy pad) wybiera ŁKS albo Widzew; bez wyboru gra AI z AI | ADR-16 |

Produktem Unity jest wyłącznie mecz. Tryb wycieczki (spacer, dron, punkty widokowe, rozgrzewka drużyny) zostaje
w wersji webowej; ewentualny powrót w Unity to osobna decyzja po zakończeniu planu.

---

## 1. Cele i nie-cele

### Cele

1. Pełny parytet trybu meczu z obecną wersją (lista kontrolna w rozdziale 12).
2. Wyraźnie lepsza jakość obrazu przy ≥ 60 FPS na Radeonie 860M (2880×1920, skala renderu adaptacyjna):
   - wypalone GI i AO stadionu zamiast IBL bez przesłonięć i AO z Cycles tylko na dużych bryłach;
   - cienie statyczne z shadowmaski (ostre i darmowe), realtime tylko piłkarze, piłka, flagi;
   - prawdziwe światła punktowe z rac (Forward+), cząsteczki dymu z oświetleniem;
   - lepsze przejścia animacji (Humanoid, 1D blend lokomocji z dopasowaniem prędkości, foot IK);
   - MSAA 4× albo STP/TAA zależnie od pomiaru; bloom, tonemapping, scattering jupiterów jak w `src/postfx.ts`.
3. Wydajność natywna: brak narzutu WebGL/ANGLE, skinning GPU, profiler Unity, `FrameTimingManager`.
4. Pętla pracy agenta bez edytora: zrzuty, stan w JSON, testy EditMode, bench, symulacja meczów bez okna.
5. Zachowany balans gry: stałe z `src/match.ts` przeniesione 1:1, potwierdzone testami statystycznymi.
6. Stadion i otoczenie w stanie z 1998 r. (ADR-14).
7. Pełne menu opcji z presetami i zapisem ustawień (ADR-15).
8. Wybór strony dla każdego urządzenia: 0 graczy (AI vs AI), 1 gracz po dowolnej stronie, 2 graczy lokalnie
   przeciw sobie (ADR-16).

### Nie-cele (na ten port)

- Build WebGL z Unity (web zostaje three.js).
- Swobodny spacer po stadionie i cały tryb wycieczki (spacer, dron, punkty widokowe, rozgrzewka, tryby L/V/K/P/O/G).
- Multiplayer sieciowy, tryb kariery, inne mecze i stadiony, wybór składów i taktyk, licencje FIFA/PES.
- Kooperacja dwóch graczy po tej samej stronie (na razie; patrz ADR-16).
- HDRP, ray tracing, konsole.
- Wydanie komercyjne. Dystrybucja: prywatny build, ewentualnie itch.io bez materiałów z `zdjecia/`.

### Co tracimy (świadomie)

- Link „otwórz i graj” — zostaje wersja webowa.
- HMR z Vite. Zamiast tego pętla `unity.sh setup/build/shot` (ok. 35–45 s na krok wg yacht-unity).
- Harness trailera na puppeteerze — w Unity własny tryb przechwytywania klatek (faza 10).

---

## 2. Ograniczenia bezpieczeństwa i repozytorium (przenieść do `AGENTS.md` nowego repo)

- `zdjecia/` z `estadiodagruz` nigdy nie trafia do nowego repo ani do builda publicznego.
- Materiały osób trzecich (doping, komentarz Canal+, otoczenie ze Street View) tylko zaszyfrowane
  (`*_sv.enc`, PBKDF2-SHA256 + AES-256-GCM, jak `tools/encrypt_asset.mjs`). W Unity leżą w
  `Assets/StreamingAssets/sv/`, odszyfrowywane w pamięci, nigdy zapisywane jawnie na dysk.
- Hasło: tylko `zdjecia/demo/HASLO.txt`, czytane w dev przez zmienną środowiskową
  (`ESTADIO_SV_PASSWORD="$(cat ../estadiodagruz/zdjecia/demo/HASLO.txt)"`), nigdy wypisywane, nigdy w buildzie.
  Odpowiednik `make dev-run`: `tools/unity.sh run -sv` przekazuje hasło playerowi przez env, nie przez argv
  (argv widać w `ps`).
- Model CR (gra) nie wraca: `pilkarze_sv.enc` został usunięty i tak ma zostać.
- Commit i push robi agent tylko na wyraźne polecenie użytkownika („Commit i push”). Pushujemy tylko `master`.
- `logo_sedzizow.jpg` i podobne pliki robocze nieśledzone.

---

## 3. Struktura nowego repo

```
estadio-unity/
  AGENTS.md                      zasady (rozdz. 2), pętla pracy, odsyłacze do KB; CLAUDE.md -> AGENTS.md
  README.md                      sterowanie, uruchomienie, różnice vs web
  docs/ROADMAP.md                fazy z tego planu, status, „Następny krok”
  docs/PITFALLS.md               pułapki (start: kopia sekcji z yacht-unity, które nas dotyczą)
  docs/CREDITS.md                Mixamo, tekstury (ambientCG itd.), czcionki, źródła historyczne
  Packages/manifest.json
  ProjectSettings/               generowane przez Setup.cs, commitowane
  Assets/Estadio/
    Runtime/
      Estadio.Runtime.asmdef
      Core/        Config.cs (flagi playera), Coords.cs, Rng.cs, GameClock.cs, Json.cs
      Sim/         Estadio.Sim.asmdef (bez referencji do UnityEngine poza Mathematics)
                   BallSim.cs, MatchSim.cs, Phases.cs, Rules.cs, Offside.cs, Fouls.cs, SetPieces.cs,
                   Keeper.cs, TeamShape.cs, Brains.cs, UserControl.cs, Passing.cs, Shooting.cs,
                   Headers.cs, Dribble.cs, Tape.cs, Tuning.cs, Events.cs
      View/        PlayerView.cs, PlayerAnimator.cs (PlayableGraph), PlayerIk.cs, Kits.cs, BallView.cs,
                   Officials.cs, AimArrow.cs, WalkOff.cs
      Cameras/     CameraDirector.cs, FpCamera.cs, ActionRig.cs, TvRig.cs, ReplayCams.cs, Cutscenes.cs
      World/       Lighting.cs, Weather.cs, Pitch.cs, CornerFlags.cs, Nets.cs, Trees.cs
      Crowd/       Crowd.cs (instancing), CrowdStates.cs, Tifo.cs, Flares.cs, FanFlags.cs
      Audio/       AudioHub.cs, Synth/*.cs, Ambience.cs, CrowdAudio.cs, Sfx.cs, Commentary.cs
      UI/          MatchHud.cs, Radar.cs, Menu.cs, Pause.cs, Hints.cs (+ UXML/USS)
      Private/     SvBundle.cs (LKS1), SvCrypto.cs (AES-GCM), SvLoader.cs
      Tools/       StateDump.cs, ShotMode.cs, Bench.cs, Trace.cs, Scenario.cs, Capture.cs
      Settings/    GameSettings.cs (model, zapis JSON), SettingsApply.cs (URP, Volume, Screen, audio), Presets.cs
      Session/     SideSelect.cs (wybór strony), Slots.cs (urządzenie -> drużyna), MatchSetup.cs (pora, pogoda)
    Editor/
      Estadio.Editor.asmdef
      Setup.cs                   Setup.All: ustawienia, URP asset, Volume, materiały, sceny, build settings
      StadiumImport.cs           AssetPostprocessor: materiały po nazwie, flagi static, lightmap UV, LOD
      PlayersImport.cs           Humanoid, avatar, klipy (loop, in-place), obcięcie root motion
      LightingBake.cs            wypalanie scenariuszy (dzień, noc) z CLI
      Build.cs                   Linux, Windows
    Shaders/   Pitch.shader, Crowd.shader, Flag.shader, Net.shader, Flare.shader, Kit.shader,
               FloodlightScatter.shader (+ ScriptableRendererFeature)
    Art/       Stadium/*.fbx, Players/*.fbx, Textures/, Materials/ (generowane)
    Data/      squads.json, pilkarze.json, kibice.json, tuning.json (opcjonalnie)
    Scenes/    Menu.unity, Match.unity, Bench.unity (generowane)
  Assets/StreamingAssets/sv/     *_sv.enc (tylko szyfrogramy)
  Tests/  (w Assets/Estadio/Tests)
    EditMode/  BallParityTests, PassingTests, OffsideTests, KickoffTests, BalanceTests, TapeTests
    PlayMode/  ScenarioTests (kilka, wolniejsze)
    Fixtures/  JSON z TS (tools/parity)
  tools/
    unity.sh                     kopia z yacht-unity dostosowana do Estadio
    import-stadium.sh            Blender (z ../estadiodagruz) -> FBX -> Assets/Estadio/Art/Stadium
    import-players.sh            Blender -> FBX Humanoid + klipy
    parity/                      skrypty node/tsx eksportujące dane zgodności z kodu TS
    sv-pack.sh                   paczki prywatne dla Unity (Vorbis), szyfrowanie
```

Assembly definitions: `Estadio.Sim` nie zależy od `Estadio.Runtime` (odwrotnie tak). Dzięki temu cała logika
meczu testuje się w EditMode bez sceny, a symulacja 90 minut AI vs AI trwa sekundy.

Pakiety (`manifest.json`): `com.unity.render-pipelines.universal`, `com.unity.inputsystem`,
`com.unity.cinemachine` (3.x), `com.unity.mathematics`, `com.unity.burst` (tłum, jeśli potrzebny),
`com.unity.collections`, `com.unity.test-framework`, `com.unity.nuget.newtonsoft-json` (JsonUtility nie czyta
zagnieżdżonych tablic, a `squads.json` to pary `[nazwisko, numer]`), `com.unity.cloud.gltfast` tylko do
otoczenia z wariantu prywatnego (ładowanie GLB z pamięci) i `com.unity.meshopt.decompress`, jeśli zostanie meshopt.
Bez Animation Rigging na start (patrz ADR-4).

---

## 4. Pętla pracy agenta

Kopia `tools/unity.sh` z yacht-unity (lessons/unity-workflow.md), polecenia:

| Polecenie | Działanie |
|---|---|
| `setup` | `Estadio.Setup.All` (batchmode) |
| `build` / `build-win` | player Linux (Vulkan) / Windows |
| `tests` | EditMode (`-runTests -testPlatform EditMode -testResults f.xml`, bez `-quit`) |
| `method X` | dowolna metoda edytora (`-executeMethod Estadio.X`) |
| `shot` | player z `-shot plik.png -state plik.json`, zamrożony czas |
| `bench` | player z pomiarem CPU/GPU (`FrameTimingManager`, `enableFrameTimingStats`) |
| `run` | player w oknie (z `-sv` dla wariantu prywatnego) |
| `trace` | symulacja meczu bez renderu, log zdarzeń JSON (odpowiednik `tools/match_trace.mjs`) |
| `bake` | wypalenie światła (scenariusze dzień/noc) |

Flagi playera (jedna klasa `Config`):

- `-cam action|tv|follow|fp` i `-camh 1..3` (wysokość action/tv), `-campose x,y,z,yaw,pitch` (kamera wolna);
- `-t sekundy` — zamrożony czas gry; `-frames N` — ile klatek symulować przed zrzutem;
- `-phase tunnel|walkout|lineup|kickoff|play|...` i `-clock mm:ss`, `-score 1:0`;
- `-scenario nazwa` — gotowe sytuacje (rozdz. 11): `pass_press`, `kickoff_lks`, `backpass`, `rush`, `freekick_edge`,
  `corner_left`, `dribble_turn`, `header_cross`, `penalty`;
- `-seed N` — RNG symulacji;
- `-weather fair|hot|fog|storm` i `-night`;
- `-keys "Space@1.2;KeyD@1.5-2.0"` (zegar gry), `-pad "0.3:ls=0,1;1.0:a"` (wirtualny pad);
- `-shot plik.png -state plik.json`, `-capture katalog -fps 60` (klatki do trailera);
- `-sv` (wariant prywatny, hasło z env), `-mute`, `-radar`, `-hints`.

JSON stanu (`-state`): faza, zegar, wynik, piłka (pozycja, prędkość, właściciel), sterowany zawodnik, wszyscy
zawodnicy (pozycja, yaw, akcja, klip, intencja AI), aktywna kamera, pogoda/pora, skala renderu, czasy CPU/GPU.
Agent czyta liczby zamiast zgadywać ze zrzutu.

Pułapki pętli z KB: `pkill -f` na wzorcu z argv zabija własną powłokę; proces playera nazywa się
„Unity Main Thre”; licencyjne „N errors” w logu builda nie są błędami; `Application.Quit()` w `finally`;
bench bez drugiej instancji gry w tle.

---

## 5. Decyzje architektoniczne (ADR)

### ADR-1. Układ współrzędnych

Three: prawoskrętny, y w górę, x na wschód stadionu, −z na północ, środek boiska (0,0,0), linie bramkowe z = ±52,5,
boczne x = ±34. Unity: lewoskrętny.

Decyzja:
- **Symulacja (`Estadio.Sim`) liczy w układzie TS** (`float3` z tymi samymi liczbami, yaw w tej samej konwencji).
  Stałe z `match.ts` przenosimy bez przeliczania, dane zgodności porównujemy wprost.
- Jedno miejsce konwersji: `Coords.ToWorld(float3 p) => new Vector3(p.x, p.y, -p.z)` i
  `Coords.YawToWorld(yaw)` (znak i przesunięcie ustalamy testem: zawodnik z yaw TS patrzący na bramkę północną
  ma patrzeć w +z Unity). Odwrotność dla wejścia (kierunek gałki z kamery do układu sim).
- Stadion z FBX ląduje tak, żeby `ToWorld` pasował: test w fazie 0 sprawdza punkty kontrolne (narożniki boiska,
  punkty karne, słupki z `ball.ts`: x = ±3,66, z = ±52,5) na siatce kolizji/markerach.

### ADR-2. Pipeline renderu

URP Forward+, Vulkan wymuszony w `PlayerSettings` (Linux domyślnie wybrał OpenGLCore w yacht-unity).
Ustawienia z KB dla 860M:
- **Depth priming Forced**, GPU Resident Drawer **wyłączony** (na RADV wolniejszy);
- SRP Batcher tak, static batching tak dla stadionu (uwaga: zmienia przestrzeń obiektu — shadery liczące w
  object space nie mogą być static);
- skala renderu adaptacyjna (algorytm z `src/quality.ts`, testy z `tools/test_quality.mjs` przeniesione do EditMode),
  start 0,7 na ekranie HiDPI jak web;
- AA: do wyboru po pomiarze w fazie 0: MSAA 4× (cienkie linie boiska, siatki, maszty) vs STP (upscaler Unity 6)
  przy skali < 1. Preferencja: MSAA, jeśli mieści się w budżecie, bo boisko z liniami źle znosi TAA w ruchu;
- post: bloom URP, tonemapping zgodny z webem (porównanie zrzutów; Neutral albo ACES, albo własna krzywa w
  feature), ziarno, winieta; scattering jupiterów jako własny `ScriptableRendererFeature` z `RecordRenderGraph`
  (port całki analitycznej z `src/postfx.ts`, czyta głębię);
- `Screen.dpi` = 0 na Waylandzie — nie liczyć na DPI.

### ADR-3. Światło, pora dnia, pogoda

Obecnie: `src/lighting.ts` — słońce z cieniem 4096², cztery maszty jako spoty z cieniem 2048², mapy cieni liczone raz;
HDRI/three Sky; presety w `src/weather.ts` (pochmurno, upał, mgła, burza × dzień/noc).

Decyzja:
- Stadion, trybuny, otoczenie: **static, Contribute GI**, lightmap UV generowane przy imporcie.
- Tryb Mixed: **Shadowmask** (Distance Shadowmask na Ultra). Cienie stadionu wypalone, realtime tylko dla
  dynamicznych w promieniu ~60 m od kamery.
- **Dwa scenariusze światła**: dzień (słońce) i noc (4 maszty jupiterów, 30–40 reflektorów każdy zgrupowany
  w 1 spot na maszt na potrzeby realtime cieni piłkarzy, a pełny zestaw do wypalenia). Mechanizm: Adaptive Probe
  Volumes z Lighting Scenarios (blend dzień↔noc dla zachodu słońca w orbicie z trailera) + osobne zestawy
  lightmap przełączane skryptem. Spike w fazie 0 rozstrzyga: APV per-pixel na statycznej geometrii (prostsze,
  płynny blend) vs lightmapy + APV tylko dla dynamicznych (taniej na GPU).
- Pogoda: profile `Volume` + parametry mgły + intensywność/kolor słońca + niebo (Procedural Skybox albo własny
  shader nieba; HDRI pochmurne z `public/assets/env`). Pora dnia ciągła tylko w trybie orbity/trailera.
- Bez wypalania w trakcie gry. `LightingBake.cs` z CLI (`unity.sh bake`), wynik commitowany.
- Pułapki KB: `DynamicGI.UpdateEnvironment()` w playerze nie odświeża `ambientProbe` ani odbić; sonda odbić z
  własnego nieba ma teksturę dopiero klatkę po `RenderProbe`; `RenderSettings.fogColor` jako `.gamma`;
  `Material.SetColor` w liniowym traktuje kolor jako sRGB.

### ADR-4. Animacja postaci

Obecnie (`src/team.ts`): `AnimationMixer` z akcjami per klip, `crossFadeTo`, `timeScale` dobrany do prędkości
(`pilkarze.json: speeds`), proceduralne IK (`legIk`, `headReach`, `touch`, `lowStance`, `aimArm`, `kickIk`),
powtórka zapisuje `[klip, czas, waga]` per zawodnik co 1/30 s.

Rozważone:
1. Animator Controller z blend trees + `OnAnimatorIK` — wygodny, ale powtórka i ręczne sterowanie czasem
   klipów trudne, a debug stanów z CLI uciążliwy.
2. Legacy `Animation` z glTFast (yacht-unity) — działa, ale bez Humanoid retargetu i z pułapkami (pierwszy klip
   autoplay, brak stanów na ukrytym obiekcie).
3. **`PlayableGraph` z `AnimationMixerPlayable` na Animatorze z awatarem Humanoid.**

Decyzja: **opcja 3**.
- `PlayerAnimator` odwzorowuje API z TS: `Play(clip, fade, timeScale, loop/clamp)`, `Resume()`, `crossFade` z
  poprzedniej akcji **także gdy ta jest zatrzymana lub clamped** (lekcja z tej sesji: niewygaszony klip clamped
  dawał zapadanie się i T-pose), `SetEffectiveWeight(1)`.
- Lokomocja jako 1D blend liczony przez nas (wagi Walk/JogForward/MediumRun/Sprint wg prędkości, StrafeL/R i
  JogBack wg kierunku względem tułowia), `speed` playable dobrane z `speeds`. To realny zysk vs web (mniej
  ślizgania stóp przy zmianie tempa).
- Klipy in-place (root motion wyłączony przy imporcie, jak dziś), ruch z symulacji.
- IK ręczne w `LateUpdate` po ewaluacji grafu: port 1:1 `legIk` (analityczne dwuczłonowe, `reachK` z wygaszaniem,
  clamp 0,97), `headReach`, `touch` (tylko gdy palec ≤ 0,35 m od piłki), `lowStance` (biodra −0,24·w, oba stopy
  IK, pochylenie kręgosłupa −0,4, ręce w bok-dół), `kickIk` tylko przy punkcie kontaktu klipu.
  Pułapka: kości z Humanoida mają inne osie lokalne niż w three — liczyć w przestrzeni świata, nie w lokalnej.
- Powtórka: `Tape` zapisuje per zawodnik pozycję, yaw, widoczność i listę `(clipIndex, time, weight)` jak TS;
  odtwarzanie ustawia wagi i czasy playables i robi `graph.Evaluate(0)` — bez zależności od maszyny stanów.
- Opcjonalnie później: Animation Rigging (`TwoBoneIKConstraint`), jeśli ręczne IK okaże się kłopotliwe.

### ADR-5. Postacie i stroje

Obecnie: `tools/players/build_from_glb.py` (model „man”, koszulka `T_shirt`, spodenki, getry, włosy), tekstury
strojów z `kit_textures.py` (ŁKS, Widzew, sędzia), numery z `squads.json`, `pilkarze.glb` 5,6 MB.

Decyzja:
- Ten sam builder z nowym wyjściem **FBX** (`--fbx`), szkielet Mixamo, klipy z `build/mixamo` jako osobne FBX
  albo w jednym pliku (decyzja po teście importu; Humanoid wymaga FBX przez Blender — KB/assets-import.md).
- Materiał stroju: jeden na drużynę + `MaterialPropertyBlock` z indeksem numeru i nazwiska w atlasie
  (`Kit.shader` z URP Lit); 22 + 4 sędziów = kilka drawów na drużynę przy SRP Batcherze.
- LOD: LOD0 obecny model, LOD1 ~50%, LOD2 ~20% (Blender Decimate w builderze). Kamera action/tv widzi
  zawodnika na 20–60 m — LOD1 wystarczy w większości klatek.
- Skinning GPU (`Player Settings → GPU Skinning: GPU (Batched)`), cienie realtime tylko z LOD1.
- Cień kontaktowy: web ma miękkie plamy pod zawodnikami. W Unity realtime shadow ze słońca/spotów + ewentualnie
  plama dla jupiterów (4 cienie od masztów jak w meczach nocnych to cecha, nie błąd — zachować).

### ADR-6. Symulacja meczu

Obecnie `src/match.ts` (2714 linii) to jedna klasa: fazy, AI, reguły, stałe fragmenty, bramkarz, kartki,
spalone, powtórka, komentarz, HUD, radar.

Decyzja:
- Rozbicie na moduły w `Estadio.Sim` (mapa w rozdz. 7), czysty C#, bez `MonoBehaviour`.
- Krok stały **1/120 s** w akumulatorze (`MatchSim.Step(dt)`), render interpoluje pozycje. Web liczy na zmiennym
  dt — testy zgodności robimy na tym samym stałym kroku w obu (skrypt TS uruchamia `Match` z dt = 1/120).
- RNG: jeden `Rng` (xorshift/PCG) z ziarnem; każde `Math.random()` z TS → `rng.Next()`. Kolejność losowań nie
  musi być identyczna z TS (TS używa `Math.random` także w three), więc zgodność balansu sprawdzamy
  statystycznie, a zgodność deterministycznych funkcji (fizyka piłki, wybór podania, spalony) dokładnie.
- Zdarzenia (`Events`): gol, strzał, podanie, odbiór, faul, kartka, aut, róg, wolny, spalony, zmiana sterowanego,
  okrzyk komentarza. Widok, audio, HUD i trace subskrybują zdarzenia — sim nie zna widoku.
- Sterowanie przez sloty (ADR-16): dowolna drużyna może mieć gracza albo żadna.
- Stałe balansu w `Tuning.cs` (statyczne `const`/`readonly`), z komentarzem źródła (`match.ts:linia`).
  Bez ScriptableObject na start — wartości są ustalone, nie konfigurowane.

### ADR-7. Piłka i kolizje

- Piłka: port `src/ball.ts` 1:1 (grawitacja, opór, Magnus, odbicia od murawy, słupki r = 0,06 m, poprzeczka
  2,44 m, siatka wyhamowuje: dach 1 m, tył do 2 m) w `BallSim`, bez PhysX. Trajektorie skryptowe rozgrzewki też.
- Zawodnicy: kinematyka jak dziś (steer, prędkości), bez Rigidbody.
- Bez kolizji ze stadionem w meczu (jak dziś: zawodnicy na boisku, tunel ze skryptowanego toru). `src/collision.ts`
  (spacer) nie jest portowany.

### ADR-8. Kamery

- `action` (domyślna): Cinemachine z celem = punkt między piłką a sterowanym, wysokości 19/25/33 m
  (`ACTION_HEIGHTS`), ujęcie z wylotu tunelu, gdy fokus x < −38.
- `tv`: kamera na szynie wzdłuż trybuny głównej (`CinemachineSplineDolly`), wysokości jak web.
- `follow`: orbitalna za zawodnikiem („Pro”).
- `fp`: własny skrypt — kamera w kości głowy (wygładzona), głowa ukryta (`ShadowsOnly` na rendererze głowy albo
  shader z maską), mysz/prawa gałka, tułów za spojrzeniem.
- Powtórka i przerywniki (tunel, wyjście, ustawienie, kartka, gol): zestaw `CinemachineCamera` z priorytetami,
  przełączane z `CameraDirector` po zdarzeniach. `isSideCam()` = action lub tv (zmienia mapowanie gałki).

### ADR-9. Audio

- Synteza z `ambience.ts`, `sfx.ts`, `crowdAudio.ts` (deszcz, grzmot z opóźnieniem 343 m/s, gwizdek, kopnięcie,
  kroki, słupek, siatka, chór „Eł-Ka-Es”, „Wi-dzew”, szum, „uuu”, ryk po golu) przeliczana przy starcie do
  `AudioClip` (`AudioClip.Create` + `SetData`) tymi samymi algorytmami. `OnAudioFilterRead` tylko tam, gdzie
  dźwięk jest ciągły i modulowany (szum tłumu zależny od akcji), jak w yacht-unity.
- Przestrzeń: `AudioSource` 3D na piłce, zawodnikach (kroki, oddech), sektorach trybun; Audio Mixer z grupami
  (tłum, efekty, komentarz, pogoda) i snapshotami (tunel z pogłosem i stłumieniem, pauza, powtórka).
- Komentarz: grupa z high-pass 160 Hz i low-pass 6500 Hz („pasmo telewizyjne”), reguły z `src/commentary.ts`:
  nigdy dwie wypowiedzi naraz, nazwisko ≥ 1,6 s od poprzedniego, to samo nazwisko ≥ 6 s.
- Prywatne nagrania: obecne bundle mają Opus w webm (`tools/doping/build.sh`, `tools/komentarz/build.sh`), a Unity
  nie zdekoduje ich z pamięci. Dla Unity nowe paczki z **Vorbis (.ogg) dekodowanym NVorbis** (czysty C#, MIT) albo
  PCM16 (większe). Rekomendacja: NVorbis. Cięcia (znaczniki czasu z `build.sh`) bez zmian.

### ADR-10. Wariant prywatny

- `SvBundle`: format LKS1 (`"LKS1" | u32 LE długość nagłówka | JSON {ścieżka: [offset, size]} | dane`).
- `SvCrypto`: PBKDF2-SHA256 (`Rfc2898DeriveBytes` z `HashAlgorithmName.SHA256`) + AES-256-GCM.
  **Ryzyko**: `System.Security.Cryptography.AesGcm` może nie być dostępny w profilu .NET Unity/Mono.
  Spike w fazie 0; plan B: GCM złożony z AES-ECB (CTR) + GHASH (~150 linii, test na wektorach NIST i na
  plikach z `encrypt_asset.mjs`), plan C: BouncyCastle.
- Otoczenie ze Street View (`okolica_sv.enc`): GLB w pamięci → glTFast `LoadGltfBinary(bytes)`. glTFast nie czyta
  WebP — przepakować teksturami JPG/PNG albo KTX2 (`com.unity.cloud.ktx`). Ładowane po starcie, poza ścieżką
  krytyczną.

### ADR-11. UI

UI Toolkit runtime: tablica wyników z zegarem, komunikaty (gol, aut, przerwa), pasek siły strzału, kondycja,
podpowiedzi (domyślnie wyłączone, zapamiętywane w `PlayerPrefs`), radar (domyślnie z ustawienia, `H`), menu
główne, pauza z przyciskami (kamera, wysokość, radar, podpowiedzi, wyciszenie). Czcionki jak web: Space Grotesk
i JetBrains Mono (licencje OFL do CREDITS), atlas z polskimi znakami. Radar: `VisualElement` z
`generateVisualContent` (Painter2D): półprzezroczyste linie boiska, ŁKS czerwone, Widzew żółte, piłka biała.

### ADR-12. Tłum i oprawa

- Kibice: ~12 tys. sprite'ów z atlasu (`tools/fans`) w jednym draw — `Graphics.RenderMeshPrimitives` +
  `StructuredBuffer` (pułapka KB: własny przebieg `ShadowCaster`, jeśli mają rzucać cień; nie muszą).
  Animacja w shaderze: klatka z czasu, fazy kibica i stanu trybuny, propagacja zmiany stanu z opóźnieniem.
- Rozszerzenie po parytecie (opcjonalne, zysk jakości): bliskie rzędy jako siatki 3D z VAT (vertex animation
  texture) wypalonymi z klipów Mixamo, dalej sprite'y.
- Tifo (`src/tifo.ts`): sektorówki, flagowisko na tyczkach, stroboskopy, race na koronie Galery i w klatce gości.
  Race: `ParticleSystem` (rdzeń > 1 pod bloom, dym z oświetleniem), **realne `Light` punktowe** dla najbliższych
  ~8–16 rac (Forward+), reszta jako emisja. Wiatr wspólny z pogodą.
- Flagi kibiców (`src/fans.ts`) i chorągiewki (`src/cornerFlags.ts`): vertex shader z jednego uniformu czasu,
  bez cieni.

### ADR-13. Murawa

Port `src/pitch.ts` do `Pitch.shader` (HLSL, URP Lit include, nie Shader Graph — przenoszenie GLSL jest
mechaniczne): paleta, struktura źdźbeł z luminancji Grass001 w dwóch skalach, plamy, pasy koszenia zależne od
kierunku patrzenia, wydeptane pole bramkowe i punkty karne z błotem, mokra murawa w deszczu. Linie boiska w
shaderze albo jako osobna siatka (ostrość przy MSAA). Cienie wypalone + realtime piłkarzy.

### ADR-14. Stadion w stanie z 1998 r.

Model webowy pokazuje stan z lat 2010–2012 (`docs/zrodla.md`, pkt „Okres”: decyzja z 17.10.2026 — stąd trawa zamiast
bieżni i plastikowe krzesełka). Mecz to derby z 8.11.1997, więc w Unity stadion ma wyglądać jak w sezonie 1997/98.

Decyzja:
- Źródło prawdy zostaje w builderach `estadiodagruz/tools`. Dochodzi flaga **`--era 2012|1998`** (domyślnie 2012,
  web bez zmian), przekazywana z `tools/import-stadium.sh` w Unity jako `1998`. Elementy zależne od okresu są
  w builderach warunkowane jedną stałą `ERA`, a nie kasowane, więc obie wersje budują się z tego samego kodu.
- Na pewno usuwamy (polecenie użytkownika):
  1. ogrodzenie z blachy trapezowej/falistej na łuku północnym: `build_north_sheet_fence` w
     `tools/build_horseshoe_bowl.py` (obiekty `Ogrodzenie_Blacha_Polnoc`, `Ogrodzenie_Blacha_Slupki`, materiał
     `Mat_Blacha_Falista` z `build_grandstand.py`); na tym odcinku łuku wraca zwykłe niskie ogrodzenie
     (`LOW_FENCE_H`), które blacha dziś zastępuje;
  2. trybunę tymczasową za bramką południową: `Trybuna_Tymczasowa_Pomosty`, `_Rusztowanie`, `_Slupy`, `_Dach`,
     `Krzeselka_Trybuna_Tymczasowa` (stałe `TEMP_*`, `build_horseshoe_bowl.py` ok. l. 316 i 860–922);
     piłkochwyt przed nią (`BALL_NET_*`) — **do weryfikacji** na nagraniu (domyślnie usuwamy razem z trybuną);
  3. reklamy T-Mobile i T-Mobile Ekstraklasa: sloty `tmobile` i `ekstraklasa` w listach band
     (`build_horseshoe_bowl.py` ok. l. 347–355, atlas `ads_crown.png`) i tablica sponsorska ZINA / T-Mobile
     Ekstraklasa przy ławkach rezerwowych (`lawka_tablica_sponsorska.png`, `generate_stadium_textures.py` ok. l. 330).
     W ich miejsce reklamy z epoki: lista marek z kadrów transmisji Canal+ z 8.11.1997 (materiał prywatny, tylko
     jako wzór; plansze odtwarzamy sami, bez wycinania z nagrania), do czasu ustalenia — neutralne plansze ŁKS
     (`lkslodz`, `1908`) i inne istniejące sloty bez marek z XXI w.
- Audyt anachronizmów (przegląd kadrów z transmisji i zdjęć z lat 90., wynik w nowym `docs/stan_1998.md`
  w `estadiodagruz`; pozycje „do weryfikacji” rozstrzyga użytkownik):
  - Atlas Arena (otwarta 2009) w otoczeniu stadionu (`build_full_stadium.py`, krok 5) — **usuwamy**, teren po niej
    z ortofotomapy archiwalnej (Geoportal WMS z datą, skill `lodz-3d-otoczenie`);
  - bieżnia: w 1998 r. żużlowa, czynna, nie zarośnięta — builder ma już wariant „czerwono-grafitowy żużel”
    (`build_horseshoe_bowl.py` ok. l. 92), przełączyć go na `ERA == 1998`;
  - plastikowe krzesełka (Galera, sektor dolny, łuk południowy) — do weryfikacji, prawdopodobnie część montowana
    później (wtedy goły beton / ławki);
  - tablica wyników z zegarem na łuku południowym, bandy na słupach na koronie, ławki rezerwowych z pleksi, budka
    sędziego technicznego, graffiti i murale (`generate_mural_texture`, `generate_block_graffiti_atlas`), baner MOSiR
    i tablica z planem sektorów — do weryfikacji;
  - otoczenie z OSM odfiltrowane do 2012 r. (`build_okolica.py`) — przefiltrować do 1998 r. (daty budowy z OSM,
    archiwalne ortofotomapy), drzewa z ortofotomapy 2013 — mniejsze lub z archiwalnej;
  - wariant prywatny ze Street View (2011+) pokazuje stan późniejszy — zostaje jako opcja, z adnotacją w opcjach
    („otoczenie: 1998 / zdjęciowe 2011”).
- Zrzuty porównawcze z fazy 1 robimy na webie zbudowanym z `--era 1998` (lokalnie, bez publikacji), żeby porównanie
  dotyczyło renderu, nie zawartości.

### ADR-15. Menu opcji

Web ma tylko kilka ustawień w pauzie (kamera, odległość, radar, podpowiedzi, wyciszenie). W Unity pełne menu opcji
w menu głównym i w pauzie, z zakładkami. Zmiany stosowane na żywo z podglądem (za menu działa scena meczu albo
ujęcie stadionu), bez restartu, poza trybem okna i GPU, gdzie Unity tego wymaga.

Model: `GameSettings` (zwykła klasa, serializacja Newtonsoft do `Application.persistentDataPath/settings.json`,
pole `version` z migracją), `SettingsApply` przekłada je na URP asset, `Volume`, `QualitySettings`, `Screen`,
mixer audio i `EstadioInput`. Presety ustawiają pola grafiki; zmiana pojedynczego pola przełącza preset na „Własne”.
Pierwsze uruchomienie: krótki bench (5 s, ujęcie z kamery action) wybiera preset startowy. Flagi playera:
`-settings plik.json`, `-quality low|medium|high|ultra` (dla benchu i testów).

Zakładki i opcje:

| Zakładka | Opcje |
|---|---|
| Obraz | tryb (okno / pełny ekran bez ramki / wyłączny), rozdzielczość, monitor, VSync, limit FPS (30/60/120/bez), jasność (gamma), pole widzenia kamery z oczu |
| Grafika | preset (Niska / Średnia / Wysoka / Ultra / Własne); skala renderu (auto adaptacyjna z `src/quality.ts` albo stała 50–100%); upscaler (brak / STP / FSR 1); antyaliasing (brak / MSAA 2× / 4× / 8× / TAA); jakość cieni (rozdzielczość, kaskady 1–4, dystans realtime); cienie kontaktowe piłkarzy; jakość tekstur (mip limit); filtrowanie anizotropowe; LOD bias (drobnica stadionu, piłkarze); gęstość tłumu (25 / 50 / 100%) i animacja tłumu; oprawa (race, liczba świateł z rac 0–16, dym, stroboskopy); efekty pogody (gęstość deszczu, błyskawice); post: bloom, rozproszenie jupiterów, ziarno, winieta, aberracja (domyślnie wył.), motion blur (domyślnie wył.); SSAO (jeśli spike pokaże zysk na tle wypalonego AO); jakość murawy (detal źdźbeł); otoczenie (publiczne / zdjęciowe 2011 w wariancie prywatnym / wyłączone) |
| Kamera | domyślna kamera (action / tv / follow / fp), wysokość action i tv (3 stopnie), drgania kamery, powtórki (zawsze / tylko gole / wył.) |
| Audio | głośność: ogólna, tłum, efekty, komentarz (prywatny), pogoda; komentarz wł./wył.; dźwięk w tle po utracie fokusu |
| Sterowanie | mapowanie klawiszy i pada (Input System rebinding, zapis w ustawieniach), czułość myszy i prawej gałki, odwrócenie osi Y, martwa strefa gałek, wibracje pada (Input System haptics: strzał, odbiór, gol) |
| Gra | długość połowy (dziś stała w `match.ts` — kilka wartości do wyboru, zegar meczu skalowany jak w webie), podpowiedzi sterowania (domyślnie wył.), radar (wł./wył., przezroczystość, rozmiar), nazwisko i kondycja nad zawodnikiem, strzałka celowania, przełączanie zawodnika (auto jak w FIFA / ręczne) |

Presety (orientacyjnie, kalibrowane w fazie 8 na 860M i RTX 4060):

| | Niska | Średnia | Wysoka | Ultra |
|---|---|---|---|---|
| Skala renderu | auto od 0,5 | auto od 0,6 | auto od 0,75 | 1,0 |
| AA | brak | MSAA 2× | MSAA 4× | MSAA 4× / 8× |
| Cienie realtime | 1 kaskada, 40 m | 1 kaskada, 60 m | 2 kaskady, 80 m | 4 kaskady, 120 m |
| Tłum | 25% | 50% | 100% | 100% + bliskie rzędy 3D (jeśli VAT) |
| Światła z rac | 0 | 4 | 8 | 16 |
| Post | bloom | bloom, rozproszenie | wszystko | wszystko |

Docelowo „Średnia” = 60 FPS na 860M, „Ultra” = 120+ FPS na RTX 4060 w 1440p.

### ADR-16. Wybór strony, sloty graczy, AI vs AI

Web: gracz zawsze steruje ŁKS (start jako nr 10, Marek Saganowski), logika ma to zaszyte w wielu miejscach
(`prepareKickoff` przełącza na `home.players[9]`, auto-podanie po 3 s „gdy rozpoczyna ŁKS”, chwyt bramkarza
przełącza sterowanie, strażnik bramkarza-użytkownika, `switchTo`, komentarz, HUD, radar z obwódką sterowanego).

Decyzja:
- Jeden mecz: te same derby 8.11.1997 (pora i pogoda do wyboru jak dziś).
- Ekran wyboru strony jak w FIFA: każde podłączone urządzenie (klawiatura z myszą, każdy pad) to ikona na środku;
  w lewo — ŁKS, w prawo — Widzew, A / Enter potwierdza, B / Esc cofa. Pady wykrywane na żywo (`InputSystem.onDeviceChange`).
- Dozwolone układy: **0 graczy (AI vs AI)**, **1 gracz** po dowolnej stronie, **2 graczy przeciw sobie**
  (klawiatura + pad albo dwa pady). Dwa urządzenia po tej samej stronie — zablokowane w tym planie (nie-cel).
- Sim: zamiast jednego „użytkownika” lista `Slot { team, deviceId, controlled }` w `MatchSim`. Wszystkie miejsca
  z TS, które pytają „czy to użytkownik / czy ŁKS”, dostają slot drużyny: rozpoczęcie (przełączenie na zawodnika
  przy piłce i auto-podanie po 3 s dla drużyny ze slotem), chwyt i wznowienie bramkarza, wyjście bramkarza,
  przełączanie, stałe fragmenty wykonywane przez gracza (wykonawca przyklejony za piłką), strzałka celowania,
  pressing drużyny (←/→ z urządzenia tej drużyny). Drużyna bez slotu gra w całości AI, jak dziś Widzew.
- Zawodnik startowy: ŁKS — nr 10 (jak web); Widzew — napastnik wg `squads.json` (decyzja w rozdz. 15).
- `EstadioInput` (wzorzec `MirInput`): jedna klasa, jedna instancja na slot, sparowana z urządzeniem przez
  `InputUser.PerformPairingWithDevice`; mysz należy do slotu klawiatury. Pauza i pominięcie przerywnika z każdego
  urządzenia.
- Kamera:
  - 1 gracz — jak dziś (domyślnie action; tunel z oczu jego zawodnika, także zawodnika Widzewa);
  - 2 graczy — wspólna kamera action/tv (fp i follow wyłączone), środek kadru między piłką a oboma sterowanymi;
    znaczniki nad sterowanymi w barwach drużyn, na radarze obwódki obu;
  - AI vs AI — tryb widza: kamera tv/action za piłką, przerywniki i powtórki jak w meczu, HUD bez paska siły
    i kondycji sterowanego; dowolny przycisk otwiera pauzę (z niej powrót do wyboru strony).
- Strony boiska i zmiana stron w przerwie dotyczą drużyn, nie graczy; mapowanie gałki zawsze względem kamery.
- AI vs AI jest też narzędziem: ten sam tryb uruchamia `unity.sh trace` i test balansu (rozdz. 11).

---

## 6. Pipeline assetów

### Stadion i otoczenie

1. W `estadiodagruz/tools/build_full_stadium.py` (i `build_okolica.py`, drzewa) dodać tryb eksportu FBX:
   `blender -b --python tools/build_full_stadium.py -- --fbx build/unity/stadium.fbx`. Zostawić eksport GLB dla weba.
   FBX: `apply_scale_options='FBX_SCALE_ALL'`, `axis_forward`/`axis_up` dobrane w fazie 0 testem punktów kontrolnych,
   bez wypalonego AO (Unity wypala własne).
2. Podział na obiekty według stref i materiałów (jak dziś „jeden draw na materiał na strefę”), z nazwami, po których
   `StadiumImport` ustawia: static flags, `ContributeGI`, `ReceiveGI = Lightmaps` (duże bryły) / `LightProbes` (drobnica),
   skalę w lightmapie, LODGroup dla drobnicy (krzesełka, barierki, kratownice masztów).
3. Materiały: mapa nazwa materiału Blendera → materiał URP utworzony w `Setup.cs` z tekstur
   (`generate_stadium_textures.py`, `public/assets/textures`, 26 MB). Listę nazw wziąć z
   `npx gltf-transform inspect build/estadio_da_gruz.raw.glb`.
4. Drzewa (`tools/generate_trees.mjs`, ez-tree): eksport gotowych siatek skryptem tsx (pułapka KB: z → −z i odwrócona
   kolejność wierzchołków trójkąta) albo zamiana na SpeedTree/własne LOD — decyzja w fazie 1.
5. Otoczenie publiczne (`okolica.glb`, z OSM) — FBX jak stadion. Prywatne — ADR-10.

### Postacie

1. `tools/players/build.sh` → nowe wyjście FBX: model + szkielet + stroje (warianty materiałów), klipy Mixamo
   (`build/mixamo`): Walk, JogForward, JogBack, MediumRun, Sprint, StrafeL, StrafeR, Dribble, SoccerIdle,
   OffensiveIdle, BreathingIdle, SoccerPass, ShotRun, ShotPower, Header, SlideTackle, FallTackle, Trip, ThrowIn,
   GkIdle, GkCatch, GkCatchLow, GkDiveLeft, GkDiveRight, GkDropKick, JuggleRightKick, ArmStretching,
   NeckStretching, JumpingJacks.
2. `PlayersImport`: Humanoid z jednego awatara, klipy loop/clamp jak w TS, root motion wyłączony, „Bake Into Pose”
   dla Y i obrotu. Znaczniki kontaktu (czas uderzenia w `SoccerPass`, `ShotRun`, `ShotPower`, `GkDropKick`) jako
   stałe w `Tuning` (jak dziś w TS), nie jako AnimationEvent.
3. Numery i nazwiska: atlas generowany w `kit_textures.py` z `squads.json` (prawdziwe numery z Canal+).
4. Sędziowie: ten sam model, strój „sedzia”, naszywka.

### Dane

`squads.json`, `pilkarze.json` (prędkości klipów), `kibice.json` (atlas kibiców) kopiowane przez
`import-players.sh`/`import-stadium.sh` do `Assets/Estadio/Data`. Źródło prawdy zostaje w `estadiodagruz`.

### Rozmiar repo

FBX stadionu może mieć dziesiątki MB. Jeśli plik > 50 MB — Git LFS dla `Assets/Estadio/Art/**/*.fbx`.
Lightmapy (EXR) też potencjalnie duże; liczyć po pierwszym wypaleniu.

---

## 7. Mapa modułów TS → C#

| TS (linie) | Odpowiedzialność | C# |
|---|---|---|
| `match.ts` (2714) | fazy, zegar, przerwa, koniec | `Sim/MatchSim.cs`, `Sim/Phases.cs` |
| | reguły: aut, róg, od bramki, wolny, karny, spalony (migawka przy podaniu) | `Sim/Rules.cs`, `Sim/Offside.cs`, `Sim/SetPieces.cs` |
| | faule i kartki (wślizg, popchnięcie od tyłu, DOGSO, prawdopodobieństwa), zejście z boiska | `Sim/Fouls.cs`, `View/WalkOff.cs` |
| | AI: noTouch, down, tackle, guard, think; pressing (`press[]`), ustawienie (`shifted`), wbiegnięcia w pole (`boxRun`), dośrodkowania (`aiCross`), główki (`aiHeaders`) | `Sim/Brains.cs`, `Sim/TeamShape.cs`, `Sim/Headers.cs` |
| | sterowanie: prowadzenie, zwody, osłona, podania (`userPass` z oceną linii), strzały, wślizg, przełączanie (`switchTo`, `switchNearest`) | `Sim/UserControl.cs`, `Sim/Dribble.cs`, `Sim/Passing.cs`, `Sim/Shooting.cs` |
| | bramkarz: obrony, chwyt (`keeperCatch`), wznowienie (`keeperDistribute`), wyjście (`keeperSmother`), przyjęcie nogą podania od partnera | `Sim/Keeper.cs` |
| | rozpoczęcie (`kickoffWait`, auto-podanie po 3 s, drużyna po straconym golu) | `Sim/Phases.cs` |
| | powtórka (`tape` 30 Hz, 9 s) | `Sim/Tape.cs` + `Cameras/ReplayCams.cs` |
| | komentarz (hooki), radar (dane), HUD (dane), strzałka celowania | zdarzenia → `Audio/Commentary.cs`, `UI/*`, `View/AimArrow.cs` |
| `team.ts` (1408) | model, stroje, mikser, IK, drużyna, ustawienia, sędziowie (rozgrzewka z wycieczki — nie portujemy) | `View/PlayerView.cs`, `View/PlayerAnimator.cs`, `View/PlayerIk.cs`, `View/Kits.cs`, `View/Officials.cs` |
| `fp.ts` (494) | kamery, intencje wejścia (shield, rush, knock), mapowanie gałek | `Cameras/*`, `Core/EstadioInput.cs` |
| `gamepad.ts` (45) | pad | Input System (`EstadioInput`) |
| `ball.ts` (229) | fizyka piłki, bramki, siatka | `Sim/BallSim.cs`, `View/BallView.cs` |
| `main.ts` (976) | spinanie, menu meczu, klawisze, pauza (część wycieczki — nie portujemy) | `GameRoot.cs`, `UI/Menu.cs`, `Session/*`, `Settings/*` |
| `matchHud.ts` (180) | HUD, radar, podpowiedzi | `UI/MatchHud.cs`, `UI/Radar.cs` |
| `menu.ts` (51) | nawigacja padem | UI Toolkit focus + `EstadioInput` |
| `commentary.ts` (81) | komentarz | `Audio/Commentary.cs` |
| `crowdAudio.ts` (396), `ambience.ts` (202), `sfx.ts` (316) | dźwięk | `Audio/*` |
| `crowd.ts` (269) | kibice | `Crowd/Crowd.cs` + `Crowd.shader` |
| `tifo.ts` (371) | oprawa | `Crowd/Tifo.cs`, `Crowd/Flares.cs` |
| `fans.ts` (92), `cornerFlags.ts` (62) | flagi | `Crowd/FanFlags.cs`, `World/CornerFlags.cs`, `Flag.shader` |
| `lighting.ts` (447), `weather.ts` (219) | pora dnia, pogoda | `World/Lighting.cs`, `World/Weather.cs`, Volume profiles |
| `postfx.ts` (231) | post, scattering | URP Volume + `FloodlightScatter` feature |
| `pitch.ts` (230) | murawa | `Pitch.shader`, `World/Pitch.cs` |
| `quality.ts` (87) | adaptacyjna skala | `Core/Quality.cs` (+ testy z `test_quality.mjs`) |
| `collision.ts` (85) | kolizje spaceru | nie portujemy |
| `private.ts` (97) | wariant ?sv | `Private/*` |
| `gpuTimer.ts` (46) | pomiar GPU | `FrameTimingManager` |

---

## 8. Fazy, kamienie milowe i kryteria akceptacji

Szacunki w sesjach agenta (sesja ≈ kilka godzin pracy z pętlą kompilacji). Kolejność jest ważna: faza 0 zawiera
decyzje go/no-go.

### Faza 0 — szkielet i spike'i (1–2 sesje)

1. Repo `estadio-unity`, `AGENTS.md`, `docs/*`, `.gitignore` (Library, Logs, Build*, UserSettings, `*.csproj`).
2. `Setup.cs`: Input System only, Vulkan, URP asset przez `SerializedObject` (depth texture, opaque texture, depth
   priming Forced, MSAA, shadow distance/cascades), Forward+, scena `Match.unity`.
3. `tools/unity.sh` (setup, build, shot, bench, tests, method).
4. Eksport FBX stadionu z buildera, import, punkty kontrolne układu (ADR-1) — test EditMode.
5. Spike wydajności na 860M, kamera action na środku boiska i tv:
   stadion (bez wypalania) + 26 skinned placeholderów (model piłkarza z dowolnym klipem) + 12 tys. sprite'ów tłumu
   + słońce z cieniem. Pomiar CPU/GPU przy skalach 1,0 / 0,85 / 0,7, MSAA 4× vs STP.
6. Spike światła: wypalenie dzień + noc (Progressive GPU), APV ze scenariuszami; czas wypalenia, rozmiar danych,
   koszt GPU.
7. Spike `SvCrypto` (AES-GCM w Mono) na prawdziwym `komentarz_sv.enc`.

**Kryteria akceptacji / go-no-go:**
- ≥ 60 FPS (p95 < 16,7 ms) na 860M przy skali ≥ 0,7 dla 2880×1920 w kamerze action ze wszystkimi elementami spike'u;
- build Linux < 2 min, `shot` deterministyczny (dwa zrzuty z tym samym `-t` identyczne bajtowo albo różnica ≤ szum ziarna);
- punkty kontrolne boiska zgodne z TS ≤ 1 cm;
- odszyfrowanie bundla działa (choćby planem B).
Jeśli wydajność wyjdzie gorsza niż web na tej samej scenie — stop i analiza przed dalszym portem.

### Faza 1 — stadion 1998, światło, pogoda (3–4 sesje)

- Flaga `--era 1998` w builderach `estadiodagruz` (ADR-14): pozycje pewne (blacha na łuku północnym, trybuna
  tymczasowa, T-Mobile, Atlas Arena, żużlowa bieżnia), potem audyt `docs/stan_1998.md` i pozycje rozstrzygnięte
  przez użytkownika; nowe plansze reklamowe z epoki w `generate_stadium_textures.py`.
- `StadiumImport` z materiałami, static flags, LOD; otoczenie publiczne, drzewa, chorągiewki, siatki bramek.
- `Pitch.shader` (parytet wyglądu z webem, porównanie zrzutów z tego samego ujęcia).
- Wypalenie dzień/noc, pogoda (4 presety × dzień/noc), niebo, mgła, deszcz (cząstki), błyskawice.
- Post: bloom, tonemapping, scattering jupiterów nocą.
- Adaptacyjna skala renderu + testy.
**Akceptacja:** web zbudowany lokalnie z `--era 1998` (bez publikacji) wygląda jak przed zmianą poza usuniętymi
elementami (zrzuty przed/po); zestaw zrzutów porównawczych web 1998 vs Unity (te same pozy kamery: `tools/shot.mjs` vs `-campose`):
panorama z południa, boisko z trybuną główną, aleja Unii, vis-à-vis z zegarem, bramka z siatką — 5 ujęć × dzień/noc;
Unity nie gorzej w ocenie użytkownika i ≥ 60 FPS w benchu.

### Faza 2 — piłkarze i animacja (2–3 sesje)

- Eksport FBX Humanoid, klipy, `PlayersImport`, stroje z numerami (MPB + atlas), LOD.
- `PlayerAnimator` (PlayableGraph, crossFade, wygaszanie clamped, lokomocja 1D), `PlayerIk` (legIk, headReach, touch,
  lowStance, aimArm, kickIk).
- Sędziowie, piłka (widok).
**Akceptacja:** scenariusz „ustawienie w rzędzie” (22 + sędziowie) — zrzut; klip lokomocji od marszu do sprintu bez
ślizgu (pomiar: prędkość stopy podparcia < 0,15 m/s w fazie podparcia); brak T-pose i zapadania po wślizgu/upadku
(test: Fall → wstanie → bieg, zrzuty co 0,2 s); IK stopy działa tylko ≤ 0,35 m od piłki.

### Faza 3 — rdzeń symulacji i sterowanie (3–4 sesje)

- `BallSim` z testami zgodności z TS (rozdz. 11).
- `EstadioInput` (mapowanie FIFA 1:1, rozdz. 10), ruch zawodnika, prowadzenie, zwody, osłona, podania (ocena linii),
  strzały z siłą, lob, wślizg, odbiór, przełączanie, nisko na nogach (LT), knock (prawa gałka w kamerach bocznych).
- Pętla 120 Hz + interpolacja widoku.
- Sloty graczy od początku (ADR-16): `MatchSim` przyjmuje listę slotów, nie „jednego użytkownika”; testy uruchamiają
  scenariusze dla slotu ŁKS, slotu Widzewa i bez slotów. Dorabianie tego w fazie 9 oznaczałoby przepisanie
  rozpoczęć, bramkarza i stałych fragmentów.
**Akceptacja:** testy EditMode: `pass_press` 10/10 (rywal 1,6 m, partner 9–14 m), `dribble_turn` piłka ≤ 1,2 m od stopy
i nigdy nie tracona przy sprincie ze zwrotem, ochrona po strzale/podaniu (0,45 s, 2,6 m), trajektorie piłki zgodne
z TS ≤ 1 cm po 3 s.

### Faza 4 — mecz (3–4 sesje)

- Fazy (tunel, wyjście, ustawienie, pozycje, rozpoczęcie, gra, martwa piłka, gol, kartka, powtórka, przerwa, koniec).
- Rozpoczęcie: drużyna rozpoczynająca trzyma pozycje, druga we własnej połowie poza 9,8 m, auto-podanie po 3 s,
  po golu rozpoczyna drużyna, która straciła gola — także po `skip()` (Enter/A).
- AI: mózgi, pressing (strzałki ←/→), ustawienie z przesunięciem w ataku, wbiegnięcia, dośrodkowania, główki,
  strzały z dystansu z błędem.
- Reguły: auty, rogi, od bramki, wolne (wykonawca od razu przy piłce, mur 9,15 m, stabilne przydziały `fkOrder`),
  karne, spalony, faule, kartki z przerywnikiem, czerwona → zejście do tunelu (-43,6; 0; 0) 1,9 m/s.
- Bramkarz: obrony, chwyt z przełączeniem sterowania, wznowienie ręką/nogą z przełączeniem na adresata, wyjście
  na Y/R (claim 0,55 / faul 0,2 / pudło), podanie nogą od partnera przyjmowane nogą.
- Powtórka (taśma 30 Hz, 9 s, start 6,5 s przed golem).
**Akceptacja:** testy scenariuszy (`kickoff_lks`, `kickoff_after_goal`, `backpass`, `rush`, `freekick_edge`, `corner_left`,
`header_cross`, `penalty`); test balansu: 50 meczów AI vs AI bez renderu (przyspieszone) — średnie i rozrzut goli,
strzałów, fauli, kartek, spalonych, rogów w przedziałach z `tools/match_trace.mjs` uruchomionego na webie
(rozdz. 11). Mecz 90 min grywalny od tunelu do końca.

### Faza 5 — kamery, HUD, przerywniki (2 sesje)

- Cinemachine: action (domyślna), tv, follow, fp; wysokości (Z); ujęcie z tunelu.
- Przerywniki: tunel, wyjście, ustawienie, gol, kartka, powtórka z kilku kamer.
- UI Toolkit: tablica, komunikaty, pasek siły, kondycja, podpowiedzi (domyślnie off), radar (H), strzałka celowania
  (tylko gdy sterowany ma piłkę albo wolna w zasięgu, albo przy stałym fragmencie użytkownika), menu, pauza (pad).
**Akceptacja:** zrzuty każdej kamery i każdego przerywnika, przejścia bez skoków (test: maks. przesunięcie kamery
między klatkami poza cięciami < próg), nawigacja menu wyłącznie padem.

### Faza 6 — trybuny i oprawa (2 sesje)

- Tłum (instancing, stany trybun, reakcje na gole i akcje), flagi kibiców, sektorówki, flagowisko, stroboskopy,
  race z dymem i światłami.
**Akceptacja:** bench nocny z pełną oprawą ≥ 60 FPS; zrzut Galery z racowiskiem; reakcja tłumu na gola w JSON stanu.

### Faza 7 — audio i komentarz (2 sesje)

- Ambience, pogoda (deszcz, grzmot z opóźnieniem), sfx, tłum (doping publiczny syntetyczny), mixer i snapshoty.
- Wariant prywatny: doping ŁKS, komentarz (nazwiska, okrzyki, wejście drużyn, „gol dla ŁKS”/„gol dla Widzewa”),
  otoczenie Street View.
- Flaga `-dumpaudio` (KB) do weryfikacji miksu bez słuchania.
**Akceptacja:** zrzut audio 60 s meczu z `-dumpaudio`: brak nakładania wypowiedzi komentarza, limity częstotliwości
nazwisk spełnione (test na logu zdarzeń), poziomy grup w zadanych przedziałach.

### Faza 8 — jakość i wydajność (1–2 sesje)

- Kalibracja presetów z ADR-15 (Niska / Średnia / Wysoka / Ultra) pomiarami: MSAA, cienie, tłum, LOD bias, światła z rac.
- Profilowanie 860M (termika: bench 10 min, nie 30 s) i RTX 4060 (Windows build).
- Rozgrzewka shaderów (`ShaderVariantCollection` zebrana z przejścia przez wszystkie fazy meczu) — zero zacięć przy
  pierwszym golu, pierwszej racy, pierwszej kartce.
**Akceptacja:** p95 klatki ≤ 16,7 ms na 860M w 10-minutowym benchu meczu nocnego w deszczu; brak klatek > 50 ms
po rozgrzewce.

### Faza 9 — menu, opcje, wybór strony (2 sesje)

- Menu główne → przygotowanie meczu (pora, pogoda, długość połowy) → wybór strony → mecz (ADR-16).
- Menu opcji z presetami, zapisem i podglądem na żywo (ADR-15); `-settings plik.json` i `-quality` w playerze.
- Dwóch graczy lokalnie (klawiatura + pad albo dwa pady), AI vs AI z kamerą widza.
**Akceptacja:** zrzut każdej zakładki opcji; każda opcja grafiki zmienia wynik `-state` (np. skala renderu, liczba
kibiców, MSAA) bez restartu; test EditMode na zapis/odczyt ustawień i migrację wersji pliku; scenariusze
`side_widzew` (gracz Widzewa: rozpoczęcie, auto-podanie, przełączanie, bramkarz), `two_players`, `ai_vs_ai`
(pełny mecz bez wejścia, kamera śledzi piłkę, pauza z dowolnego urządzenia).

### Faza 10 — trailer i wydanie (1–2 sesje)

- `-capture katalog -fps 60` (`Time.captureFramerate`, zrzut klatek, zdarzenia do logu) zastępuje harness
  puppeteerowy; skrypt ujęć jako JSON (`-script`); kompozycja i muzyka zostają w Pythonie
  (`zdjecia/trailer/`, prywatne).
- Buildy Linux/Windows, `README`, `CREDITS`.

**Razem: ok. 22–29 sesji** (bez wycieczki, z dostosowaniem stadionu do 1998 r., opcjami i wyborem strony). Port yacht-unity był szacowany na 10–14 dni przy podobnej skali kodu; tu więcej
pracy w animacji, AI i parytecie balansu, mniej w fizyce i shaderach (brak oceanu).

---

## 9. Budżet wydajności (860M, 2880×1920, skala ~0,7, 60 FPS)

| Pozycja | Budżet GPU | Uwagi |
|---|---|---|
| Stadion i otoczenie (opaque, wypalone) | 4,5 ms | trójkąty dominują (KB) — LOD drobnicy, culling, depth priming |
| Piłkarze 26 × skinned | 2,0 ms | LOD1 od ~25 m, skinning GPU |
| Cienie realtime | 1,5 ms | 1–2 kaskady, tylko dynamiczne, dystans 60 m |
| Murawa | 1,0 ms | jeden duży draw, shader z detalem |
| Tłum 12 tys. | 1,5 ms | jeden draw, alpha test zamiast blend |
| Przezroczyste (race, dym, deszcz, siatki) | 1,5 ms | ograniczona liczba cząsteczek, połowiczna rozdzielczość dymu jeśli trzeba |
| Post (bloom, scattering, tonemap) | 1,0 ms | KB: ~0,8–1 ms |
| Zapas | 3,6 ms | termika |

CPU: symulacja 120 Hz < 1 ms, animacja 26 grafów < 1,5 ms, UI < 0,5 ms. Zero alokacji na klatkę (pułapka KB:
domknięcia w `FindIndex`, `List` i lambdy w `Sort`).

---

## 10. Sterowanie (parytet 1:1 z obecnym, FIFA)

Tabela przepisana z `README.md` (sekcja „Mecz”), stan na commit `94763aa`. Przyciski pada: układ standardowy
z `src/gamepad.ts` (0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 View, 9 Menu, 12–15 krzyżak).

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

Szczegóły kontekstowe (bramkarz, stałe fragmenty, kamera z oczu vs z zewnątrz) w `src/fp.ts` i `src/match.ts`. `EstadioInput`
zwraca intencje (`move`, `sprint`, `look`, `pass`, `lob`/`cross`, `through`, `throughLob`, modyfikator `hard` (RB),
`shoot` z `power`, `finesse`, `slide`, `shove`, `header`, `shield`, `rush`, `knock`, `switch`, `pressStep`, `cam`,
`camHeight`, `pause`, `skip`); sim nie wie o urządzeniach. Przy dwóch graczach każdy ma własną instancję
`EstadioInput` z tym samym mapowaniem (klawiatura z myszą albo pad); mapowanie zmienialne w opcjach (ADR-15).

---

## 11. Strategia testów i zgodności z wersją webową

### Dane zgodności z TS (`tools/parity/`)

Skrypty `tsx` importujące moduły z `../estadiodagruz/src` (jak `tools/dev/parity` w yacht-unity; funkcje
nieeksportowane — kopia pliku z dopisanym eksportem) generują JSON-y do `Tests/Fixtures`:

1. `ball.json` — 30 trajektorii (strzały z rotacją, lob, odbicia od słupka, poprzeczki, siatki), pozycja co 1/120 s
   przez 4 s. Test: odchyłka ≤ 1 cm.
2. `pass_target.json` — 200 losowych układów (podający, partnerzy, rywale, kierunek gałki) → wybrany adresat i
   prędkość podania. Test: ten sam adresat w 100%, prędkość ≤ 1e-4.
3. `offside.json` — migawki układów → decyzja. Test: 100%.
4. `shape.json` — `shifted()` i pozycje przy wolnym (`freekickSpot`, `fkOrder`) dla zadanych pozycji piłki.
5. `header.json`, `shot_error.json` — deterministyczne części (bez losowania) obliczeń główek i strzałów z dystansu.
6. `quality.json` — przebiegi z `test_quality.mjs`.

Uwaga z KB: three losuje UUID obiektów z `Math.random`, więc skrypty zgodności podmieniają `Math.random` na
ziarnisty generator przed importem three, a JSON z liczbami float32 przenosić jako base64 bajtów.

### Testy scenariuszy (EditMode na `MatchSim`)

`pass_press`, `kickoff_lks`, `kickoff_after_goal` (+ `skip()`), `backpass`, `rush` (rozkład wyników na 200 prób),
`dribble_turn`, `freekick_edge` (wszyscy wspierający dobiegają do pozycji w ≤ 4 s), `corner_left`,
`header_cross`, `penalty` (faul w polu karnym → karny), `red_card_walkoff`, `card_rates` (częstości kartek
na 1000 fauli w zadanych przedziałach).

### Test balansu (statystyczny)

`tools/match_trace.mjs` na webie: 20 meczów AI vs AI (bez renderu, przyspieszony zegar) → rozkłady: gole, strzały,
celne, podania (udane), odbiory, faule, kartki, rogi, auty, spalone, posiadanie. Ten sam zestaw z `unity.sh trace`
(50 meczów). Akceptacja: średnie w ±15%, brak zdarzeń niemożliwych (gol z > 40 m częściej niż w webie, kartka bez
faulu, rozpoczęcie przez złą drużynę).

### Zrzuty porównawcze

Para skryptów: `tools/shot.mjs` (web, puppeteer) i `unity.sh shot` z tymi samymi `campose`, `t`, pogodą. Folder
`docs/img/compare/` z parami — ocena wizualna użytkownika, nie piksel w piksel.

---

## 12. Lista kontrolna parytetu (stan obecnej wersji webowej)

Mecz:
- [ ] tunel z marszem, tumultem i komentarzem „wejście” (prywatny), wyjście drużyn, ustawienie w rzędzie, rozbiegnięcie
- [ ] rozpoczęcie: drużyna rozpoczynająca, druga poza kołem, auto-podanie po 3 s, po golu drużyna, która straciła gola
- [ ] zegar, połowy, przerwa, koniec; zmiana stron
- [ ] kamery: action (domyślna, 3 wysokości, ujęcie z tunelu), tv (3 wysokości), follow, fp
- [ ] prowadzenie bez utraty (piłka przy stopie, `owner = null` dopiero > 4 m), zwody (StrafeL/R), cofnięcie piłki
- [ ] osłona (LT/Alt, nisko na nogach), knock prawą gałką w kamerach bocznych
- [ ] podania: krótkie szybkie z oceną linii, prostopadłe, długie, dośrodkowania; przyciąganie odbiorcy tylko na ostatnich 2 m
- [ ] strzały z siłą, lob, błąd rośnie z odległością, bonus bramkarza przy dalekich
- [ ] główki (dośrodkowania, bonus w polu karnym), bramkarz gorzej broni główki z < 16 m
- [ ] odbiory (mniejsza skuteczność przy kopiącym, osłona), wślizgi, AI faul 4% przy nieudanym odbiorze
- [ ] faule i kartki (prawdopodobieństwa z rozdz. 13), DOGSO w polu z próbą gry piłką → żółta, czerwona → zejście do tunelu
- [ ] auty, rogi, od bramki, wolne (wykonawca przy piłce, mur 9,15 m, wspierający na pozycjach, wykonawca „przyklejony” 0,85 m za piłką i obracany celowaniem), karne
- [ ] spalony (migawka przy podaniu)
- [ ] bramkarz: obrony, chwyt z przełączeniem sterowania, wznowienie z przełączeniem na adresata, wyjście Y/R, podanie od partnera przyjmowane nogą
- [ ] pressing drużyny (←/→), ustawienie przesunięte w ataku, wbiegnięcia w pole, rajd skrzydłem z dośrodkowaniem
- [ ] powtórka gola, przerywnik kartki
- [ ] strzałka celowania (tylko z piłką / w zasięgu / stały fragment użytkownika)
- [ ] HUD, pasek siły, kondycja, komunikaty, podpowiedzi (domyślnie off, zapamiętywane), radar (H, zapamiętywany)
- [ ] pauza z ustawieniami, menu z obsługą padem

Świat i oprawa:
- [ ] stadion pełny widziany z meczu (trybuny, tunel, maszty, zegar, kaliska, wejścia), otoczenie publiczne i prywatne, drzewa — w wersji 1998
- [ ] murawa (pasy zależne od kierunku, wydeptanie, mokra), linie, siatki, chorągiewki
- [ ] pora dnia, 4 pogody × dzień/noc, deszcz, błyskawice, jupitery z rozproszeniem
- [ ] kibice 12 tys., stany trybun, szaliki, flagi kibiców, sektorówki, flagowisko, stroboskopy, race (Galera, klatka gości, rzucane)

Audio:
- [ ] ambience i pogoda, sfx meczu, tłum publiczny (syntetyczny), doping i komentarz prywatne, wyciszenie

Nowe względem weba (nie parytet, tylko Unity):
- [ ] stadion i otoczenie w stanie z 1998 r. (ADR-14)
- [ ] menu opcji z presetami i zapisem (ADR-15)
- [ ] wybór strony per urządzenie, 2 graczy lokalnie, AI vs AI (ADR-16)

Narzędzia:
- [ ] zrzuty, stan JSON, bench, trace, scenariusze, przechwytywanie klatek

---

## 13. Lekcje z tej sesji, które muszą przetrwać port

Stałe i reguły zweryfikowane grą (przenieść do `Tuning.cs` z odwołaniem do linii `match.ts`; przed portem
wygrepować aktualne wartości, bo mogły się zmienić):

Animacja i IK:
- crossFade z poprzedniej akcji zawsze, także zatrzymanej lub clamped; inaczej zapadanie i T-pose po upadku/robince;
- IK stopy przy piłce tylko, gdy palec ≤ 0,35 m od piłki; `legIk` z wygaszaniem `reachK` poza zasięgiem, clamp 0,97
  („klaunowe buty” — noga ciągnięta do piłki 1 m dalej); `kickIk` tylko w okolicy punktu kontaktu klipu;
- `act` czyszczone, gdy zawodnik nie jest sterowany (`!steering`) — inaczej zawodnik zamarza po `moveTo`.

Prowadzenie i podania:
- bliska kontrola poniżej 2,6 m/s: punkt stopy `0,3 + sp·0,05`, lerp `k = 1 − exp(−dt·11)`; `ahead = 0,34 + sp·0,085`;
  zasięg `1,15 + 0,06·sp`; poza zasięgiem piłka wraca do stopy, nie przepada; zwody trzymają piłkę 0,32 m;
- ochrona po kopnięciu: `kickFrom {at, team, t: 0,45}`, rywale nie przejmują w promieniu 2,6 m od miejsca kopnięcia;
- ocena podania: `s = dot − d·0,004 − kara za linię (< 1,4 m)`; podanie po ziemi timeScale 2,0; prędkość dojścia
  `6 + min(d, 25)·0,12`, mocne 11;
- zasięg przejęcia wolnej piłki: odbiorca 1,15 / 0,95, wolna 0,9 / REACH, ×1,2 w promieniu 28 m od bramki rywala;
  przy przejęciu piłka toczy się do stopy;
- przyciąganie do odbiorcy tylko na ostatnich 2 m (k = 2,5), przy cos > 0,7.

Odbiory i faule:
- skuteczność odbioru ×0,12, gdy ofiara kopie (`SoccerPass`, `ShotRun`, `ShotPower`, `GkDropKick`);
  osłona `(vel < 1,5 ? 0,1 : 0,35)·(z przodu ? 1,5 : 1)`;
- wślizg AI w kopiącego: czysty 0,12;
- „od tyłu”: `dot > 0,72`; kartki: wślizg 0,06 (przed 15. min) / 0,2, popchnięcie od tyłu 0,15 / 0,05, odbiór 0,06;
  DOGSO w polu karnym z próbą gry piłką → żółta (poza tym DOGSO czerwona, wślizg od tyłu w 90% czerwona, druga
  żółta → czerwona — README); faul w polu karnym → karny; AI faul przy nieudanym odbiorze 4%.

Strzały, główki, bramkarz:
- strzał z dystansu: `err += 0,035·far`, wyżej; bramkarz `+0,35·long`;
- główka: AI celuje w róg dalszy od bramkarza, `headerShot` obniża szansę obrony o 0,35 w obrębie 16 m;
  `aiHeaders` bonus w polu 0,55, zasięg 1,15;
- wyjście bramkarza: claim 0,55, faul 0,2, reszta pudło;
- `switchTo(p, force)` — `force` pozwala przełączyć na bramkarza przy przejęciu; strażnik bramkarza-użytkownika
  odpuszcza tylko, gdy `owner !== u`.

Stałe fragmenty i fazy:
- wykonawca ustawiany od razu przy piłce (`resetTaker`), stabilne przydziały `fkOrder`, mur 9,15 m;
- ustawienie w ataku: napastnicy +20, pomocnicy +12/15 (skrzydła), boczni obrońcy 9 + pr·2, środkowi 4, + pr·2;
- rozpoczęcie: `skip()` wymusza gospodarzy tylko przed pierwszym rozpoczęciem meczu (błąd z tej sesji: po golu
  Enter/A oddawał rozpoczęcie ŁKS);
- czerwona kartka: zejście do (−43,6; 0; 0) 1,9 m/s, potem ukrycie.

Komentarz: nazwisko przy przejęciu i odbiorze, „uwaga”/„groźnie” raz na akcję, „strzelał”, „pudło”, „proszę”,
„róg”, „kartka”, „gol” (wymuszony), „gol dla ŁKS/Widzewa” 2,3 s po golu, „wejście” w tunelu.

Pętla pracy:
- czas gry w headless jest wolny — w Unity zawsze `-t`/`captureDeltaTime`, nigdy czas rzeczywisty w testach;
- `pkill -f` zabija własną powłokę; nie wpisywać poleceń w kartę terminala innej sesji.

---

## 14. Ryzyka

| Ryzyko | Wpływ | Mitigacja |
|---|---|---|
| Wydajność Unity na 860M gorsza od weba przy tej samej scenie | blokuje sens portu | faza 0 go/no-go, depth priming, bez GPU Resident Drawer, LOD, pomiar od pierwszego dnia |
| Humanoid retarget psuje klipy Mixamo (stopy, ręce) | jakość animacji | test w fazie 2 na wszystkich klipach; w razie problemów Generic rig z tym samym szkieletem (bez retargetu) |
| IK na kościach Humanoida (inne osie lokalne) | błędne pozy | liczenie w przestrzeni świata, testy z zrzutami, pułapka „kości w lustrze” z yacht-unity |
| Balans „rozjeżdża się” po porcie | gra gorsza niż web | stałe 1:1, testy zgodności deterministycznych funkcji, test statystyczny 50 meczów |
| AES-GCM niedostępny w Mono | brak wariantu prywatnego | spike w fazie 0, własny GCM albo BouncyCastle |
| Opus/webm w bundlach | brak dźwięku prywatnego | nowe paczki Vorbis + NVorbis |
| Wypalanie światła długie / ciężkie dane | wolna iteracja | wypalanie rzadko, z CLI; scenariusze tylko 2; rozdzielczość lightmap per strefa |
| FBX z buildera traci materiały/UV | ręczna praca | mapowanie materiałów po nazwie w `StadiumImport`, test na liście z `gltf-transform inspect` |
| Rozmiar repo (FBX, lightmapy) | wolny git | Git LFS dla dużych binariów |
| Audyt stanu 1998 bez dobrych źródeł (krzesełka, bandy, tablica, otoczenie) | anachronizmy albo zgadywanie | kadry z transmisji Canal+ 8.11.1997 i zdjęcia z lat 90.; pozycje niepewne zostają jak w 2012 do decyzji użytkownika; wszystko za flagą `--era` |
| 2 graczy i AI vs AI wymagają zmian w logice zaszytej „gracz = ŁKS” | błędy w rozpoczęciach, bramkarzu, stałych fragmentach | sloty od fazy 3, scenariusze testowe dla obu stron i bez graczy |
| Wiele opcji grafiki = wiele kombinacji wariantów shaderów | zacięcia, rozmiar builda | opcje jako parametry (uniformy, `QualitySettings`) zamiast słów kluczowych tam, gdzie się da; `ShaderVariantCollection` dla presetów |
| Dwie wersje do utrzymania | rozjazd funkcji | web zamrożony funkcjonalnie po starcie fazy 4 (tylko poprawki), nowe funkcje tylko w Unity |

---

## 15. Decyzje do potwierdzenia na starcie nowej sesji (domyślne w nawiasach)

1. Nazwa repo i namespace (`estadio-unity`, `Estadio`).
2. Zakres: tylko mecz, bez spaceru — **ustalone**.
3. Repo publiczne na GitHubie jak web? (prywatne do fazy 4, potem decyzja).
4. Web po porcie: zamrożony funkcjonalnie (tak), dalej publikowany pod dubel.dev/estadio (tak).
5. Windows build od fazy 0 czy dopiero 8 (od fazy 0 — tani test na RTX 4060).
6. Tłum 3D z VAT po parytecie (później, opcjonalnie).
7. Stan 1998: pozycje z audytu oznaczone „do weryfikacji” (ADR-14) rozstrzyga użytkownik po przeglądzie kadrów
   z transmisji (domyślnie: zostawiamy jak w 2012, dopóki nagranie nie pokaże inaczej; nie dotyczy pozycji
   pewnych: blacha, trybuna tymczasowa, T-Mobile, Atlas Arena, bieżnia).
8. Wersja webowa też w stanie 1998? (nie; flaga `--era` w builderach pozwala to zrobić później jednym buildem).
9. Domyślny zawodnik startowy Widzewa przy wyborze tej strony (napastnik z nr 9 albo 10 wg `squads.json`).
10. Kooperacja dwóch graczy po jednej stronie (nie w tym planie; ekran wyboru jej nie pozwala).

---

## 16. Następny krok

**Stan (2026-12-21):** repo `~/Projects/estadio-unity` założone, faza 0 pkt 1–4 gotowe (szkielet, `unity.sh`,
eksport FBX z `--era 1998`, test punktów kontrolnych). Bieżący status i następny krok: `docs/ROADMAP.md` tamtego repo.

Pierwotny plan startu:

Faza 0, punkt 1–4: założyć `~/Projects/estadio-unity`, skopiować i dostosować `tools/unity.sh` oraz szkielet
`Setup.cs` z yacht-unity, dodać eksport FBX do `tools/build_full_stadium.py` w `estadiodagruz`, zaimportować stadion
i napisać test punktów kontrolnych układu współrzędnych. Od razu z flagą `--era 1998` w builderach (ADR-14),
żeby stadion w Unity od pierwszego importu był w stanie z 1998 r. Potem spike wydajności (punkt 5) i decyzja go/no-go.
