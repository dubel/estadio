# Archival sources and method for reconstructing Polish football stadiums c. 1998

Scope: cross-cutting sources (aerial, photos, video, drawings, elevation) for Łódź, Warszawa, Poznań, Wronki, Grodzisk Wlkp., Katowice, Chorzów, Zabrze, Częstochowa, Płock, Olsztyn, Kraków, Szczecin. Many findings below come from **direct queries of GUGiK's own OGC services run on 2026-12-22** (primary data, not secondary write-ups). Stadium coordinates were geocoded from club addresses via Nominatim; index sheets are ~2 km wide, so per-stadium results are robust to small coordinate errors.

## 1. Aerial imagery: earliest free orthophoto / aerial coverage per city

### Takeaway
GUGiK's national archive (PZGiK) is far better than expected: free, downloadable GeoTIFF orthophotos exist from **1996 (Silesia: Katowice/Chorzów/Zabrze/Częstochowa, 0.65 m RGB)**, **1997 (Kraków, 0.75 m RGB)** and **2001 (Warszawa 0.75 m RGB; Poznań 1 m satellite)**; the rest start 2003–2005 (0.5 m B/W). On top of that, Łódź has a **1994 city orthophoto (0.5 m, colour)** on mapa.lodz.pl, and the PZGiK aerial-photo index shows **1996–1998 PHARE colour photos** over almost every stadium (thumbnails free, full-res scans paid). Google Earth is not the earliest source for any of these cities as far as could be verified.

### Cited Findings

**National archival orthophoto (GUGiK / PZGiK) – services**
- Orthophoto is free to download ("dostępna bezpłatnie do pobrania"); standard product >0.10 m/px, high-res ≤0.10 m; download via the "Pobierz dane" module, WCS, or the index WFS `https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WFS/Skorowidze`, whose per-year index layers cover 1957–2026 — [Geoportal: Ortofotomapa](https://www.geoportal.gov.pl/pl/dane/ortofotomapa)
- The index WFS exposes one feature type per year: `gugik:SkorowidzOrtofomapy1957` … `1995, 1996, 1997, 1998, 1999, 2000, 2001, … 2026`; each sheet carries `akt_data`, `piksel`, `kolor`, `zrodlo_danych` (analog/digital/satellite) and a direct `url_do_pobrania` GeoTIFF link on `opendata.geoportal.gov.pl` with `wlk_pliku_mb` — [WFS GetCapabilities](https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WFS/Skorowidze?SERVICE=WFS&REQUEST=GetCapabilities)
- Example: 1996 sheet over Katowice/Bukowa area, `M-34-63-A-c-1`, 0.65 m RGB from analog photos, 19 MB GeoTIFF (6757×7022 px, PUWG 1992), `https://opendata.geoportal.gov.pl/ortofotomapa/73879/73879_959726_M-34-63-A-c-1.tif` (downloaded and opened during this research) — [WFS 1996 query](https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WFS/Skorowidze?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=gugik:SkorowidzOrtofomapy1996&BBOX=50.2471,19.0014,50.2491,19.0034,urn:ogc:def:crs:EPSG::4326&COUNT=1)
- Time-enabled WMS: `…/PZGIK/ORTO/WMS/StandardResolutionTime` declares `Dimension time 1995-01-01/2026-11-01/P1M`; `…/HighResolutionTime` declares `2012-01-01/2026-11-01/P1M`. GetMap with `LAYERS=Raster&TIME=1996-01-01` returned real 1996 imagery (Ruch Chorzów stadium clearly visible incl. floodlight-mast shadows). `TIME` set to the sheet's `akt_data` (often `YYYY-01-01`) works reliably; some mid-year dates returned blank white tiles — [StandardResolutionTime capabilities](https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolutionTime?SERVICE=WMS&REQUEST=GetCapabilities); [HighResolutionTime capabilities](https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/HighResolutionTime?SERVICE=WMS&REQUEST=GetCapabilities)
- A QGIS plugin "Archiwalna ortofotomapa" exists for browsing these vintages — [QGIS plugins](https://plugins.qgis.org/plugins/archiwalna_ortofotomapa/)

**National archival orthophoto – per-stadium vintages 1995–2012 (query of the index WFS, ±~200 m around each stadium)** — source for every row: [ORTO index WFS](https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WFS/Skorowidze)

| Stadium (city) | Earliest vintages in PZGiK (date, px, colour, source) |
|---|---|
| ŁKS, Widzew (Łódź) | 2004 0.5 m B/W analog; 2009 0.5 m RGB; 2012-10-17 0.1 m RGB |
| Legia, Polonia, Dziesięciolecia (Warszawa) | **2001-05-13 0.75 m RGB analog**; 2007 0.5 m RGB; 2011-04-21 0.25 m RGB+CIR |
| Lech, Bułgarska (Poznań) | 2001 1 m RGB satellite scene; 2007 0.5 m RGB; 2011 0.25 m; 2012-10-18 0.1 m |
| Amica (Wronki) | 2005 0.5 m B/W; 2010-08-21 0.5 m RGB+CIR |
| Dyskobolia (Grodzisk Wlkp.) | 2004 0.5 m B/W; 2010-07-05 0.5 m RGB+CIR |
| GKS Bukowa (Katowice), Śląski | **1996 0.65 m RGB analog**; 2003 0.25 m B/W; 2009 0.25 m RGB digital; 2012-04-29 0.1 m |
| Ruch, Cicha (Chorzów) | **1996 0.65 m RGB**; 2003 0.25 m B/W; 2009 0.25 m RGB; 2012-05-18 0.1 m |
| Górnik (Zabrze) | **1996 0.65 m RGB**; 2003 0.25 m B/W; 2009 0.25 m RGB; 2012-05-18 0.1 m |
| Raków (Częstochowa) | **1996 0.65 m RGB**; 2003 0.25 m B/W; 2009 0.25 m RGB |
| Wisła/Petrochemia (Płock) | 2004 0.5 m B/W; 2009 0.5 m RGB; 2012-04-26 0.1 m |
| Stomil (Olsztyn) | 2004 0.5 m B/W; 2010 0.5 m RGB; 2012-05-09 0.1 m |
| Wisła, Cracovia (Kraków) | **1997 0.75 m RGB**; 2003 0.25 m B/W; 2009 0.25 m RGB |
| Pogoń (Szczecin) | 2003 1 m RGB satellite; 2007 0.5 m RGB; 2011 0.5 m; 2012-10-19 0.1 m |

- The 1996–97 colour orthophotos derive from the PHARE programme photo flights ("zdjęcia pharowskie", colour, ~1:26 000), described as the first homogeneous coverage of Poland; orthophotos from them have ~0.75 m pixels — [Florek-Paszkowski, Rachwał 1999 (AFKiT)](https://yadda.icm.edu.pl/baztech/element/bwmeta1.element.baztech-149bdee7-1c07-4f48-9c18-2b63607e2413/c/Florek-Paszkowski_Rachwal_ortofotomapa_9_1999.pdf); [Wężyk (AFKiT)](https://yadda.icm.edu.pl/baztech/element/bwmeta1.element.baztech-18c6a0f0-e791-4bb4-9991-f85d0d5868f8/c/Wezyk_okreslenie.pdf)

**PZGiK aerial photos (zdjęcia lotnicze) – raw frames, incl. 1990s**
- Index of photo projection centres per 5-year period (`gugik:SkorowidzZdjecLotniczych1986-1990`, `1991-1995`, `1996-2000`, `2001-2005`…); each record has `data_nalotu`, `kolor`, `numer_zgloszenia` (e.g. `PHARE`) and a **free thumbnail** URL (~360×330 px JPG) — [WFS Skorowidze_Srodki_Rzutow_Zdjec](https://mapy.geoportal.gov.pl/wss/service/PZGIK/ZDJ/WFS/Skorowidze_Srodki_Rzutow_Zdjec?SERVICE=WFS&REQUEST=GetCapabilities); service listed at [Geoportal: usługi pobierania WFS](https://www.geoportal.gov.pl/pl/usluga/uslugi-pobierania-wfs/)
- Photo centres within ~1 km of each stadium (query of the same WFS; the `charakterystyka_przestrzenna` value is shown as the index reports it):
  - Łódź ŁKS/Widzew: **1996-04-23 RGB PHARE** (4–6 frames); ŁKS also 1990 B/W.
  - Warszawa: 1986-05 B/W (1:3000, many frames), 1992/1993/1994 B/W, **1997-05-16/17 RGB** (incl. PHARE), 1999-05-19 B/W.
  - Poznań Bułgarska: 1994-04-24 and 1995-05-24 B/W, **1997-05-18 B/W**.
  - Katowice Bukowa / Śląski: 1986-04 B/W (1:3000, dozens of frames), 1993-04-22 B/W, **1998-05-11 RGB PHARE**.
  - Chorzów Cicha: 1987, 1991-01-08 B/W, **1998-05-10 RGB PHARE**.
  - Zabrze: 1986–87 B/W, **1996-05-19 RGB PHARE**, 2003-08-05 B/W.
  - Częstochowa Raków: only 1992-05-24 B/W (1:27 000–1:36 000) within 1 km.
  - Płock: 1986-12, 1992-08-23, **1993-09-20 B/W**.
  - Olsztyn: **1995-10-09 RGB PHARE**.
  - Kraków Wisła/Cracovia: **1998-05-09 RGB PHARE**, 2003-04-15 B/W.
  - Szczecin: **1997-04-27 RGB PHARE**.
  - Wronki, Grodzisk: no photo centre within ~1 km (see Gaps).
  — [WFS Skorowidze_Srodki_Rzutow_Zdjec](https://mapy.geoportal.gov.pl/wss/service/PZGIK/ZDJ/WFS/Skorowidze_Srodki_Rzutow_Zdjec)
- Aerial photos available from 1951; full-resolution photos are **paid** ("są dostępne odpłatnie za pośrednictwem portalu PZGIK"), price computed by PZGiK operators on a fee document (Dokument Obliczenia Opłaty), rates indexed yearly, unpaid orders closed after 60 days; order flow: account at `https://pzgik.geoportal.gov.pl/imap/` → "Fotogrametryczne zdjęcia lotnicze pionowe" → "zamów zdjęcia" → pick year, draw area, select frames; thumbnails free — [Geoportal: Fotogrametryczne zdjęcia lotnicze](https://www.geoportal.gov.pl/pl/dane/fotogrametryczne-zdjecia-lotnicze/)
- GUGiK is still adding scans of old glass-plate photos (e.g. 350 frames from 1960–69 incl. Kraków and Poznań, 2023), ordered "na wniosek" — [Geoportal news 2023-08-23](https://www.geoportal.gov.pl/en/news/new-scans-of-archival-aerial-photos-available-at-pzgik/)
- Commercial reseller "Geoportal Na Mapie" sells a PDF report listing available 1950–2005 photos for a plot (49 zł) — not needed, the WFS above gives the same list for free — [ongeo blog](https://blog.ongeo.pl/archiwalne-zdjecia-lotnicze)

**Municipal portals**
- **Łódź**: city orthophotos 1994 (aerial, 0.5 m), 2005 (satellite ~1 m), 2007 (0.2 m), 2009 (0.2 m), 2011 (0.1 m), 2013/2015 (0.05 m), 2017–2021 (0.05 m RGB+CIR); viewer `https://mapa.lodz.pl/ortofotomapy/` — [nowa.mapa.lodz.pl: Ortofotomapy Łodzi](https://nowa.mapa.lodz.pl/?p=6587)
- Łódź ArcGIS REST `https://mapa.lodz.pl/3/rest/services/OGC/ortofotomapy/MapServer` lists layer 15 = "Ortofotomapa 1994" (plus 2005…2026); `export?bbox=…&bboxSR=4326&layers=show:15&f=image` returned a colour 1994 image of the ŁKS complex (verified during research) — [mapa.lodz.pl REST](https://mapa.lodz.pl/3/rest/services/OGC/ortofotomapy/MapServer?f=json)
- **Warszawa**: WMS `https://wms.um.warszawa.pl/serwis` exposes `RASTER_FOTOPLAN_1935`, `RASTER_ORTOFOTO_1945`, then `RASTER_ORTOFOTO_2005/2008/2010/2013` and `RASTER_FOTOPLAN_2011…2021`; **no 1990s layer** — [Warszawa WMS GetCapabilities](https://wms.um.warszawa.pl/serwis?SERVICE=WMS&REQUEST=GetCapabilities); portal note: new map portal version scheduled 2 Sep 2026, old links may break — [mapa.um.warszawa.pl](https://mapa.um.warszawa.pl/en/)
- **Kraków**: a third-party mashup overlays 1945, 1965 and 1996 Kraków aerial views on Google Maps (not official) — [Google Maps Mania 2014](https://googlemapsmania.blogspot.com/2014/03/historical-aerial-photo-maps.html?hl=ru)
- **Poznań**: Poznań's SIP City Map project began in 1997 from aerial photos held by the city, but no public 1990s layer was found — [GEO 332 paper](https://yadda.icm.edu.pl/yadda/element/bwmeta1.element.baztech-2c8d5d8e-fe48-4797-bf46-70bd8014a39b/c/GEO-332-28-31.pdf); Geopoz WMS listed for OSM use — [OSM wiki WikiProject Poland/Poznań](https://wiki.openstreetmap.org/wiki/WikiProject_Poland/Pozna%C5%84)

**Google Earth**
- Google Earth Pro shows historical imagery dates in a timeline slider; coverage varies by location — [Google Earth historical imagery docs](https://developers.google.com/maps/documentation/earth/historical-imagery)
- Warsaw has special 1935 and 1945 historical layers — [Google Maps blog 2010](https://maps.googleblog.com/2010/02/spotlight-on-historical-imagery-warsaw.html)

### Inferences
- For the target year 1997–98, the best free overhead source per city is: Silesia 1996 (0.65 m), Kraków 1997 (0.75 m), Warszawa 2001 (0.75 m), Łódź **1994 city ortho** (0.5 m colour) + 2004 PZGiK. For Poznań, Wronki, Grodzisk, Płock, Olsztyn, Szczecin the earliest free ortho is 2001–2005 (Poznań 2001 is a 1 m satellite scene – weak). Where the stadium changed in 1998–2005, the gap must be bridged by the paid PHARE/1990s frames or photos/video.
- 0.65–0.75 m/px is coarser than the 0.27 m/px used for ŁKS, but still enough for stand footprints, pitch orientation, track/oval geometry and mast positions (±1 px ≈ 0.7 m). Masts and roofs cast long shadows in spring flights (e.g. Ruch 1996); with the flight date from the index (`data_nalotu`) one can compute sun elevation and derive mast/stand heights from shadow length – a useful extra over the ŁKS workflow.
- Full-res PHARE frames are stereo pairs (consecutive frame numbers in a strip, e.g. 5/0351–0352 over ŁKS); ordered as scans, they allow stereo measurement of stand heights in photogrammetry software, i.e. a true 1996–98 3D source. Worth paying for only for the 1–2 stadiums that will actually be built.
- For ŁKS itself, the existing 2012/2013 basis could be cross-checked against the 1994 Łódź orthophoto and the 1996-04-23 PHARE frames (closer to the 1997 match date).

### Gaps
- Exact current price per scanned aerial photo was not found on official pages (only "computed by operators"); must be checked by generating a fee document in pzgik.geoportal.gov.pl. Scan resolution (µm/dpi) of PZGiK scans also not stated.
- The `charakterystyka_przestrzenna` field in the photo index shows 1:5000 for PHARE frames, which conflicts with literature (~1:26 000); its meaning was not confirmed.
- Wronki and Grodzisk: no photo centre within ~1 km in 1986–2005; frames centred farther away may still cover them (PHARE frames cover several km) – needs a wider-radius query or a look in the Geoportal "Skorowidze → Zdjęcia lotnicze" layer.
- Kraków MSIP, Katowice, Częstochowa, Płock, Olsztyn, Szczecin municipal portals: no verified public 1990s orthophoto layer found; Poznań SIP likewise unverified.
- Google Earth Pro earliest imagery year per city could not be verified without the desktop app; no source confirming any 1990s Google imagery for these cities was found. Bing and Wikimapia have no historical imagery as far as found (not verified by source).

## 2. Period photographs

### Takeaway
Online photo archives exist but licensing is per-image and mostly "all rights reserved"; for this project they are reference material (proportions, colours, details) rather than texture sources, unless a CC-licensed Wikimedia Commons file or owner permission is available. StadiumDB historical pages are a good structured entry point.

### Cited Findings
- StadiumDB keeps dedicated "historical" pages for demolished stadiums, e.g. Widzew (until 2014) and ŁKS (until 2015) — [StadiumDB Widzew historical](https://stadiumdb.com/historical/pol/stadion_widzewa_lodz); [StadiumDB ŁKS](https://stadiumdb.com/stadiums/pol/stadion_lks_lodz)
- Old Widzew stadium (opened 1928/1930) demolished early 2015; ŁKS stadium taken over by the city in 2007 for modernisation and later demolished — summary of [StadiumDB](https://stadiumdb.com/historical/pol/stadion_widzewa_lodz) and [The Away Section: Stadia no longer with us – Stadion ŁKS](https://theawaysection.com/stadia-no-longer-with-us-stadion-lks/)
- Muzeum Architektury Wrocław has digitised ~5,000 objects (designs, photos) online since end-2019 — [wroclaw.pl](https://www.wroclaw.pl/muzeum-architektury-digitalizacja-udostepnianie-zbiorow-architektura-20-wieku)
- Wikimedia Commons: each file carries its own free licence (CC BY/BY-SA/PD) — [Commons:Licensing](https://commons.wikimedia.org/wiki/Commons:Licensing/pl)
- Under Polish copyright, legal reuse of a photo requires consent of the holder of economic rights — [PTTK guidance PDF](https://pttk.pl/wp-content/uploads/2024/01/Zasady_uzycia_cudzej_wlasnosci_intelektualnej.pdf)
- NAC: one NAC publication is CC BY-NC, and earlier "Dziedzictwo Cyfrowe" rules allowed licensees to charge for access "wyjątkowo" — no general NAC reuse policy found — [Centrum Cyfrowe PWIP report](https://centrumcyfrowe.pl/wp-content/uploads/2014/08/PWIP-strony.pdf)

### Inferences
- Practical photo search order: StadiumDB historical gallery → Wikimedia Commons category of the stadium → fotopolska.eu / polska-org.pl (search by street) → club fan sites/forums and SkyscraperCity stadium threads → NAC/szukajwarchiwach (mostly pre-1990, low yield for 1998) → local press archives.
- As in the ŁKS workflow, photos are best used for (a) perspective-rectified facade/stand textures only where licence allows, otherwise (b) as modelling reference painted over procedurally.

### Gaps
- fotopolska.eu terms page returned HTTP 403; polska-org.pl licence terms not found – assume all rights reserved by uploaders.
- Baza Fotografii Łódzkich / Cyfrowe Archiwum Łodzian, PAP Fotobank, Gazeta Wyborcza photo archive: no verifiable info on 1990s stadium coverage or licences found in this pass.
- SkyscraperCity Polish stadium-history threads not fetched (forum access); likely rich but unverified.

## 3. Video (1996–2000 league footage) and geometry from broadcast frames

### Takeaway
Full 1997–98 Ekstraklasa broadcasts are widely available on YouTube from VHS-archive channels (Paju, VHS Retro Sport), plus short clips (Dendi83, club fan channels) – this is likely the richest source for stand appearance in exactly 1997–98. Use is reference-only (unofficial uploads of TVP/Canal+ broadcasts). Geometry extraction: single-frame camera matching (fSpy) against known pitch dimensions works; automatic broadcast calibration from pitch lines is a solved research problem (SoccerNet); multi-view photogrammetry of stands from broadcast is marginal.

### Cited Findings (YouTube search results sampled 2026-12-22; title, length, channel)
- "ŁKS Łódź - Widzew Łódź 2:3 (8.11.1997 r.)" 2:01:31, channel Paju — [YouTube 6dXtx1PZZes](https://www.youtube.com/watch?v=6dXtx1PZZes)
- "ŁKS Łódź - Widzew Łódź 2-3, 08.11.1997, 15 kolejka" 2:01:44, VHS Retro Sport — [YouTube Wj9IAEhL6sc](https://www.youtube.com/watch?v=Wj9IAEhL6sc)
- "Widzew Łódź - ŁKS Łódź 0-1, 05.03.1997" 1:52:38, VHS Retro Sport (old Widzew stadium) — [YouTube MUcwXHJqoZI](https://www.youtube.com/watch?v=MUcwXHJqoZI)
- "Ruch Chorzów - Widzew Łódź 1:2 (30.05.1998 r.)" 2:02:56, Paju — [YouTube Cc9i_S18FqM](https://www.youtube.com/watch?v=Cc9i_S18FqM); "Ruch Chorzów - Wisła Kraków 1-0, 09.05.1998" 47:12, VHS Retro Sport — [YouTube yiAeUyab7Uo](https://www.youtube.com/watch?v=yiAeUyab7Uo)
- "Widzew Łódź - Polonia Warszawa 4-1, 13.09.1998" 1:53:51 and "Widzew Łódź - Lech Poznań 3-0, 30.10.1998" 2:08:56, VHS Retro Sport — [YouTube jNl2FZSLnkc](https://www.youtube.com/watch?v=jNl2FZSLnkc); [YouTube BmxSxtc0fz8](https://www.youtube.com/watch?v=BmxSxtc0fz8)
- Season compilations "Ekstraklasa - runda jesienna 1998/99" 5:57:54 and "runda wiosenna 1998/99" 8:03:30, Paju — [YouTube MXoNe4Jdo0s](https://www.youtube.com/watch?v=MXoNe4Jdo0s); [YouTube JACPdHm1DiA](https://www.youtube.com/watch?v=JACPdHm1DiA)
- Short 1998 highlights from many grounds (Wronki, Płock, Olsztyn opponents etc.) on channel Dendi83, e.g. "Amica Wronki - Raków Częstochowa 2:1 (14.03.1998)" — [YouTube 6sAUMhUH_4w](https://www.youtube.com/watch?v=6sAUMhUH_4w); "Petrochemia Płock - Ruch Chorzów 1:3 (14.03.1998)" — [YouTube ECZNQnup4cU](https://www.youtube.com/watch?v=ECZNQnup4cU)
- GKS Katowice fan channel "Taśmy GieKSy": seasons 1997/98 and 1998/99 compilation (30:23) — [YouTube jyYAS6ANw58](https://www.youtube.com/watch?v=jyYAS6ANw58)
- Puchar Polski final 1998 Amica Wronki – Aluminium Konin (2:43:43) — [YouTube bCqcNPePZXQ](https://www.youtube.com/watch?v=bCqcNPePZXQ)
- CANAL+ SPORT official channel runs "Ekstraklasyka" retrospectives incl. the 1990s Łódź derby (20:10) — [YouTube YmBIb_RnQdY](https://www.youtube.com/watch?v=YmBIb_RnQdY)
- Official Ekstraklasa highlights are licence-limited (30 s in Poland) – indicates broadcast rights are tightly held — [antyweb.pl](https://antyweb.pl/wyniki-i-terminarz-pko-ekstraklasy-w-asystencie-glosowym-google)
- fSpy: standalone camera-matching app; user aligns vanishing-point axes with image lines; official Blender importer `stuffmatic/fSpy-Blender` creates a calibrated camera — [fSpy-Blender GitHub](https://github.com/stuffmatic/fSpy-Blender); [Digital Production 2019](https://digitalproduction.com/2019/02/21/open-source-camera-matching-fspy/); common error source is principal point placement — [Blender Artists fSpy tutorial](https://blenderartists.org/t/complete-fspy-tutorial-all-options-explained/1394133)
- Broadcast soccer camera calibration from pitch lines/keypoints is benchmarked by SoccerNet (2022 first challenge; 2023 winner Sportlight, code public); difficulty: too few accurate point pairs and partial pitch visibility in broadcast frames — [SoccerNet 2022 results](https://arxiv.org/pdf/2210.02365); [Sportlight keypoint paper](https://arxiv.org/html/2410.07401v1); PnLCalib refines with detected field lines — [PnLCalib](https://arxiv.org/html/2404.08401v4); homography is a simplification of the camera model — [Magera et al. protocol](https://arxiv.org/html/2404.09807v1)

### Inferences
- Method that fits the existing Blender pipeline: pick frames from wide main-camera shots (main camera usually on the main-stand side, so it films the opposite stand and both ends), solve camera in fSpy using pitch lines (touchlines + penalty box give 2 vanishing directions; box 16.5 m/40.32 m and goal 7.32 m give scale), import to Blender, then fit stand blocks so their edges reproject onto the frame. Repeat for several frames/pans; consistency between frames gives height accuracy of roughly decimetres to ~1 m. VHS 576i resolution and interlacing limit precision; deinterlace and pick still frames from pans.
- Broadcasts rarely show the camera-side stand; that stand must come from photos/aerial. Replays and crowd shots from pitch level are useful for textures/colour (reference only).
- Full SfM photogrammetry (COLMAP/Meshroom) on broadcast video is low-yield: near-pure rotation (pan/tilt/zoom from one position) gives no parallax baseline. Feasible only with footage from different camera positions (e.g. handheld fan video walking around, or helicopter/aerial intro shots).

### Gaps
- TVP VOD / Ninateka / TVP archive (official) holdings of 1997–98 league matches not verified; licensing for anything beyond reference use not explored.
- No verified rights status for the Paju / VHS Retro Sport uploads.

## 4. Technical drawings and building archives

### Takeaway
No online source of 1950s–1990s Polish stadium drawings was found. Realistic channels are municipal building-permit archives (archiwum budowlane in Urząd Miasta/Starostwo), MOSiR/club owners, state archives (for 1950s–70s state projects), and occasionally published architecture journals. Expect slow, in-person, request-based access.

### Cited Findings
- Muzeum Architektury Wrocław holds a Construction Archive (former Wrocław Building Archive) with >150,000 designs of Wrocław buildings up to 1945 — not relevant to the listed cities/period; its reading room was due to close in August 2026 — [MA Construction Archive](https://ma.wroc.pl/en/construction-archive/about-archive/)
- Its online collection covers 20th-c. architects (e.g. Lachert, Szanajca) but search returned nothing about stadiums — [MA Department of Architecture](https://ma.wroc.pl/en/about-museum/collection/department-of-architecture-and-contemporary-art/)

### Inferences
- The ŁKS cross-section came from an architect; similar single drawings for other stadiums are most likely in (a) the "archiwum budowlane" of the city hall holding the permit file of the stadium and its later modernisations (permit files usually include sections/elevations), (b) MOSiR or club (Śląski: voivodeship), (c) for large 1950s projects (Stadion Dziesięciolecia, Śląski) in state archives / Archiwum Akt Nowych and in "Architektura" journal articles of the period. Modernisation projects from 2000s–2010s (e.g. demolition documentation, inventory surveys "inwentaryzacja") often contain measured drawings of the old stands.
- Paid PZGiK/PODGiK archival "mapa zasadnicza" sheets (1:500/1:1000) of the 1990s would show stand outlines with survey accuracy; obtainable from the local geodetic documentation centre (not verified in this research).

### Gaps
- No verified online catalogue entry for any stadium drawing in the target cities; access terms of municipal building archives (who may view files of public buildings) not researched.

## 5. Elevation data (LiDAR / NMT / NMPT)

### Takeaway
Free GUGiK LiDAR point clouds (LAZ) exist for every listed stadium with first scans in **2010–2015 (mostly 2011–2012, 12 pts/m² in cities, 4 pts/m² in Wronki/Grodzisk)**. They are useful only where the 1998 structure still stood at scan time: old Widzew (2011), Bukowa (2011), Ruch Cicha (2011), Raków (2012), Polonia (2012), Płock (2011, but check 2000s changes), Olsztyn (2011), Pogoń (2012), Wronki (2011), Grodzisk (2015, after modernisation). Useless for Legia, Dziesięciolecia, Lech, Wisła, Cracovia (already rebuilt), partial for Śląski (2011, during roof works) and Zabrze (2012, works starting).

### Cited Findings
- LiDAR point clouds LAS/LAZ are free and usable for any purpose ("dostępne bezpłatnie i możliwe do dowolnego wykorzystania"), 4 pts/m² up to 20 pts/m² in cities, optional RGB from photos; index WFS `https://mapy.geoportal.gov.pl/wss/service/PZGIK/DanePomiaroweLidarKRON86/WFS/Skorowidze` (scans 2010–2019) and `…/DanePomiaroweLidarEVRF2007/WFS/Skorowidze` (2018–2025); WMS for download links `…/PZGIK/DanePomiaroweNMT/WMS/SkorowidzeUkladKRON86` — [Geoportal: Dane pomiarowe LIDAR](https://www.geoportal.gov.pl/pl/dane/dane-pomiarowe-lidar)
- NMPT (DSM) grid 0.5 m in urban areas, 1 m elsewhere; NMT (DTM) ≤1 m and 5 m grids; WCS download up to 10 km² — [Geoportal: NMPT](https://www.geoportal.gov.pl/pl/dane/numeryczny-model-pokrycia-terenu-nmpt/); [Geoportal: NMT](https://www.geoportal.gov.pl/pl/dane/numeryczny-model-terenu-nmt/); [Geoportal DSM EN](https://geoportal.gov.pl/en/data/digital-surface-model-dsm)
- Per-stadium LiDAR scans (KRON86 index, feature types `gugik:SkorowidzDanychPomiarowychLIDAR2010…2019`), each with a direct LAZ link — [LiDAR KRON86 WFS](https://mapy.geoportal.gov.pl/wss/service/PZGIK/DanePomiaroweLidarKRON86/WFS/Skorowidze?SERVICE=WFS&REQUEST=GetCapabilities):
  - ŁKS: 2011, 2017 (12 p/m²), e.g. `https://opendata.geoportal.gov.pl/NumDaneWys/DanePomiaroweLAZ/4827/4827_151777_M-34-3-D-b-3-4-4-1.laz`
  - Widzew (old): **2011** (sheets M-34-4-C-a-3-3-1-2 and -1-4), 2017
  - Legia, Polonia, Dziesięciolecia: 2012, 2018
  - Lech: 2012
  - Wronki: 2011 (4 p/m²); Grodzisk: 2015 (4 p/m²)
  - Bukowa, Ruch, Śląski: **2011**; Zabrze: 2012
  - Raków: 2012; Płock: 2011, 2017; Olsztyn: 2011, 2018
  - Wisła, Cracovia: 2012, 2017; Pogoń: 2012

### Inferences
- 12 pts/m² gives ~0.3 m spacing: enough for stand roof heights, terrace slope profile (rake), mast heights, pitch/track level and embankments (many 1950s–60s bowls are earth embankments – the DTM captures them directly). Use classified LAZ: class 2 ground, class 6 buildings; roofs of stands show up as building class.
- Must check which stand changes happened between 1998 and the scan date (other researchers' stadium notes); the 2004/2009 orthophotos act as intermediate checks.
- For the ŁKS workflow this adds what was missing: measured heights (ŁKS 2011 scan predates its demolition and could validate the architect's cross-section).

### Gaps
- Exact demolition/modernisation dates per stadium are outside this note's scope (covered by stadium researchers); the "useful/useless" judgement above relies on general knowledge and must be cross-checked.
- ISOK programme acquisition years were not stated on the Geoportal LiDAR page; years above come from the index itself.

## 6. Minimum viable source kit per reconstruction and mapping to the ŁKS workflow

### Takeaway
A repeatable kit: (1) earliest free PZGiK ortho (WFS index → GeoTIFF) or city ortho for plan geometry, (2) 2010–12 LiDAR LAZ for heights where the structure survived, (3) 1997–98 VHS broadcast frames + fSpy for heights/details of demolished stands and for "state in 1998", (4) photos for textures/reference, (5) optional paid PHARE stereo frames when nothing else covers the 1998 state, (6) OSM history for surroundings, as already done for ŁKS.

### Cited Findings
- Orthophoto index WFS with direct GeoTIFF links and per-sheet date/px — [ORTO WFS](https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WFS/Skorowidze)
- Time-enabled WMS for quick look by date — [StandardResolutionTime](https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolutionTime?SERVICE=WMS&REQUEST=GetCapabilities)
- Aerial photo centres with free thumbnails and flight dates — [ZDJ WFS](https://mapy.geoportal.gov.pl/wss/service/PZGIK/ZDJ/WFS/Skorowidze_Srodki_Rzutow_Zdjec)
- LiDAR LAZ index with direct links — [LiDAR WFS](https://mapy.geoportal.gov.pl/wss/service/PZGIK/DanePomiaroweLidarKRON86/WFS/Skorowidze)
- Łódź 1994 ortho — [mapa.lodz.pl REST](https://mapa.lodz.pl/3/rest/services/OGC/ortofotomapy/MapServer?f=json); Warszawa 1935/1945/2005+ — [wms.um.warszawa.pl](https://wms.um.warszawa.pl/serwis?SERVICE=WMS&REQUEST=GetCapabilities)
- fSpy + Blender importer — [fSpy-Blender](https://github.com/stuffmatic/fSpy-Blender)

### Inferences
Mapping to ŁKS steps (ŁKS used: 2012/13 GUGiK ortho at ~0.27 m/px, one architect section, fan photos rectified, Street View 2011, OSM incl. history):

| ŁKS step | Replacement for a demolished/rebuilt late-90s stadium |
|---|---|
| 2012/13 ortho (plan, stand lengths, masts) | Earliest PZGiK sheet: 1996 (Silesia) / 1997 (Kraków) / 2001 (Warszawa) / 2004–05 (others); Łódź 1994 city ortho. Coarser (0.5–0.75 m) – fine for footprints; confirm with later 0.25 m (2003 B/W Silesia/Kraków) if unchanged |
| Architect cross-section (heights, rake) | LiDAR 2011–12 LAZ where stand survived; else fSpy on broadcast frames; else paid PHARE stereo pair; else building-archive drawing |
| Fan photos → textures | Same (Commons, fotopolska, polska-org, fan sites), plus 1997–98 broadcast stills for colours/advertising boards (reference) |
| Street View 2011 | Exists only where the stadium survived to 2011+ (Widzew, Bukowa, Ruch, Raków, Polonia, Olsztyn, Pogoń, Płock); otherwise broadcast + photos |
| OSM history | Same, filtered to 1998 using the 1996–2004 ortho |

Per-city kit summary:
- **Łódź Widzew (old)**: 1994 city ortho + 1996 PHARE thumbs + 2004 PZGiK + 2011 LiDAR + 1997 derby broadcasts (VHS Retro Sport). Strongest case after ŁKS.
- **Katowice Bukowa, Chorzów Ruch, Śląski, Zabrze, Częstochowa Raków**: 1996 RGB ortho (free GeoTIFF) + 2003 0.25 m + LiDAR 2011–12 (Śląski/Zabrze only partially valid) + broadcasts. Very strong for Bukowa, Ruch, Raków.
- **Kraków Wisła, Cracovia**: 1997 0.75 m ortho + 1998 PHARE frames; LiDAR useless (rebuilt) → heights from broadcasts/photos/drawings.
- **Warszawa Legia, Polonia, Dziesięciolecia**: 2001 0.75 m ortho + dense 1986–1999 photo coverage (paid) + Polonia LiDAR 2012; Legia/Dziesięciolecia heights from broadcasts/photos.
- **Poznań Lech**: 2001 satellite 1 m (weak) + 1994/95/97 B/W photo frames (paid) → buy frames or rely on broadcasts/photos; LiDAR useless.
- **Wronki, Grodzisk, Płock, Olsztyn, Szczecin**: 2003–2005 ortho (0.5 m B/W / 1 m sat) + LiDAR 2011–15 (valid only if unchanged since 1998) + 1990s photo frames (Olsztyn 1995 RGB, Szczecin 1997 RGB, Płock 1993 B/W) + broadcasts/highlights.

### Gaps
- Not verified: how much each stadium changed between 1998 and its earliest free ortho/LiDAR (handled by stadium-specific researchers).
- No cost estimate for a PHARE stereo pair order (price set per fee document).
