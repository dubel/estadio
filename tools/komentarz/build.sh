#!/usr/bin/env bash
# Komentarz do meczu z transmisji Canal+ derbów ŁKS – Widzew 8.11.1997 (cudze nagranie: publikowane wyłącznie
# zaszyfrowane, hasło jak ?sv). Nazwiska z odczytu składów przed meczem (klucz: L/W + numer na koszulce, jak w
# src/squads.json) i krótkie okrzyki z komentarza; granice słów z transkrypcji Whisper (faster-whisper medium,
# znaczniki słów). Wejście: nagranie meczu w KOMENTARZ_SRC. Opus 48 kb/s, paczka tools/players/pack.mjs →
# public/assets/komentarz_sv.enc.
set -euo pipefail
cd "$(dirname "$0")/../.."
SRC=${KOMENTARZ_SRC:-$(ls "$HOME"/Downloads/*Widzew-Łódź-2-3-8-11-1997*.mp4 | head -1)}
OUT=build/komentarz
rm -rf $OUT && mkdir -p $OUT/files
cut() {   # od, do, nazwa
  ffmpeg -hide_banner -loglevel error -y -ss "$1" -to "$2" -i "$SRC" -vn -ac 1 \
    -af "highpass=f=110,afade=t=in:d=0.03,areverse,afade=t=in:d=0.08,areverse,loudnorm=I=-18:TP=-2" \
    -c:a libopus -b:a 48k "$OUT/files/$3.webm"
}
# nazwiska (s, od–do; z małym zapasem na początku i końcu słowa)
while read -r key a b; do
  cut "$(python3 -c "print($a - 0.07)")" "$(python3 -c "print($b + 0.12)")" "$key"
done <<'NAMES'
W1 385.00 385.30
W2 386.14 386.58
W3 388.44 388.92
W5 389.86 390.38
W7 392.22 392.62
W9 394.90 395.48
W11 397.42 398.00
W13 399.82 400.38
W15 402.14 402.68
W16 405.00 405.46
W19 407.94 408.42
L1 426.17 426.71
L3 428.51 428.77
L4 431.05 431.93
L5 433.37 433.85
L6 436.07 436.67
L7 438.93 439.31
L8 441.13 442.09
L9 443.37 443.91
L10 445.85 446.49
L11 448.87 449.43
L15 450.57 451.03
NAMES
# okrzyki: rodzaj_numer, od, do („tekst”); wejscie_* — przy wyjściu drużyn („ŁKS, Widzew… lider i wicelider”,
# „zaczynają się łódzkie derby”), gollks_* / golwid_* — po golu („nowym liderem jest ŁKS”, „tak jest!”)
while read -r key a b; do cut "$a" "$b" "$key"; done <<'CALLS'
uwaga_0 2644.80 2645.55
uwaga_1 2209.00 2209.45
uwaga_2 956.30 956.85
groznie_0 1687.45 1688.68
groznie_1 779.95 781.55
groznie_2 3061.10 3062.50
strzal_0 1502.90 1503.78
gol_0 2644.80 2646.80
prosze_0 3058.90 3060.00
prosze_1 1650.90 1651.95
pudlo_0 2623.85 2625.65
pudlo_1 3099.05 3100.40
rozny_0 1255.50 1256.22
kartka_0 2998.95 3000.65
wejscie_0 594.70 605.40
wejscie_1 645.55 652.95
gollks_0 5108.75 5113.40
golwid_0 6327.50 6328.60
CALLS
python3 - <<'PY'
import json, os
d = "build/komentarz/files"
files = sorted(f[:-5] for f in os.listdir(d) if f.endswith(".webm"))
json.dump({"nazwiska": [f for f in files if "_" not in f], "okrzyki": [f for f in files if "_" in f]}, open(os.path.join(d, "komentarz.json"), "w"), indent=1, ensure_ascii=False)
print("[komentarz]", len(files), "nagrań")
PY
node tools/players/pack.mjs $OUT/files $OUT/komentarz.bin
SV_PASSWORD="$(cat zdjecia/demo/HASLO.txt)" node tools/encrypt_asset.mjs $OUT/komentarz.bin public/assets/komentarz_sv.enc
