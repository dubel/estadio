#!/usr/bin/env bash
# Doping ŁKS z nagrań kibiców (cudze nagrania: publikowane wyłącznie zaszyfrowane, hasło jak ?sv).
# Wejście: dwa mp3 w DOPING_SRC (domyślnie ~/Downloads). Granice przyśpiewek wyznaczone z krzywej nowości widma
# (zmiana barwy i rytmu, tools/doping/granice.py); wejście drużyn: początek krótszego nagrania („W naszym mieście
# Łodzi”). Kawałki Opus 48 kb/s, paczka tools/players/pack.mjs → public/assets/doping_sv.enc.
set -euo pipefail
cd "$(dirname "$0")/../.."
SRC=${DOPING_SRC:-$HOME/Downloads}
SHORT="$SRC/ŁKS Łódź - Ruch Chorzów DOPING.mp3"
LONG="$SRC/ŁKS ŁÓDŹ - Pogoń Grodzisk Maz. (DOPING).mp3"
OUT=build/doping
rm -rf $OUT && mkdir -p $OUT/files
cut() {   # plik, od, do, nazwa
  local d; d=$(python3 -c "print($3 - $2)")
  ffmpeg -hide_banner -loglevel error -y -ss "$2" -t "$d" -i "$1" \
    -af "afade=t=in:d=0.4,afade=t=out:st=$(python3 -c "print(max(0, $d - 1.5))"):d=1.5,loudnorm=I=-18:TP=-2" \
    -c:a libopus -b:a 48k "$OUT/files/$4.webm"
}
cut "$SHORT" 0 56.25 wejscie
# przyśpiewki: kawałki między granicami (s)
i=0
for r in "56.25 82.5" "82.5 124.25" "124.25 149" "149 207.75" "207.75 251.25" "251.25 303"; do
  set -- $r; cut "$SHORT" $1 $2 "a$i"; i=$((i+1))
done
i=0
for r in "46 107.5" "140.5 174" "299.25 386.75" "433.5 461.25" "461.25 543.5" "597.25 625" "717.5 798.5" "878.5 960" "1054.25 1110" "1207.25 1237.5"; do
  set -- $r; cut "$LONG" $1 $2 "b$i"; i=$((i+1))
done
python3 - <<'PY'
import json, os, subprocess
d = "build/doping/files"
items = sorted(f for f in os.listdir(d) if f.endswith(".webm"))
dur = {f: float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", os.path.join(d, f)])) for f in items}
json.dump({"wejscie": "wejscie.webm", "petla": [f for f in items if f != "wejscie.webm"], "dlugosc": dur}, open(os.path.join(d, "doping.json"), "w"), indent=1)
print("[doping]", len(items), "kawałków,", round(sum(dur.values()) / 60, 1), "min")
PY
node tools/players/pack.mjs $OUT/files $OUT/doping.bin
SV_PASSWORD="$(cat zdjecia/demo/HASLO.txt)" node tools/encrypt_asset.mjs $OUT/doping.bin public/assets/doping_sv.enc
