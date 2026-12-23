# Arena 8: Stomil Olsztyn, stadion OSiR, 1998

Wspólne założenia: [README](README.md). Fakty i źródła: raport, sekcja „Stomil Olsztyn”. Builder: `tools/arenas/stomil.py`.

## Stan 1998, ustalony

Ortofotomapa z danych WMS 2009, LiDAR 2011 (arkusze `4817_88148`, `4817_88149`). Między 1998 a 2014 r. stadion prawie się nie
zmienił. Środek boiska: EPSG:2180 E 599447,5, N 657538,8.

- **Tylko dzień**: jupitery od 2015 r. Manifest bez masztów, `-night` daje scenę dzienną.
- **Układ**: kryta trybuna od zachodu, wał od północy przez wschód po południe, ośmiotorowa bieżnia. `azimuthDeg` = 21.
- **Wysokości**: wał 6,3 m (łuk północny 5,2 m, w grze wyrównany do 6,3 m), dach krytej 12,6 m z tyłu i 14,5 m z przodu,
  biurowiec 14,9 m.

## Uproszczenia i niepewne

- Przekrój widowni pod dachem (LiDAR widzi tylko dach), układ ławek i tablica to szacunki.
- Sektor kibiców na wale był w latach ekstraklasy zamknięty. W grze wał jest prawie pusty, ale jego środek zajmuje doping
  gospodarzy, żeby kamera tv miała na co patrzeć. To świadome odstępstwo.
