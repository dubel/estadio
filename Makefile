# Lokalne uruchamianie (http://localhost:3000)
#   make run       publiczny wariant (jak dubel.dev/estadio); prywatny przez ?sv i hasło
#   make dev-run   pełny pakiet (otoczenie ze Street View, nagrania dopingu) bez ?sv i bez pytania o hasło:
#                  hasło z zdjecia/demo/HASLO.txt (poza gitem) podaje serwer deweloperski tylko dla localhost
.PHONY: run dev-run build

run:
	npx vite

dev-run:
	@test -f zdjecia/demo/HASLO.txt || { echo "brak zdjecia/demo/HASLO.txt (hasło prywatnego wariantu)"; exit 1; }
	VITE_SV_DEV=1 npx vite --host 127.0.0.1

build:
	npm run build
