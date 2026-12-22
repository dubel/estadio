import urllib.request, urllib.parse, re, sys, concurrent.futures as cf
S = {
 "LKS Lodz": (51.7589,19.4252), "Widzew Lodz": (51.7650,19.5110),
 "Legia Warszawa": (52.2206,21.0406), "Polonia Warszawa": (52.2558,21.0019), "Dziesieciolecia": (52.2395,21.0458),
 "Lech Poznan": (52.3962,16.8624), "Wronki": (52.7143,16.3737), "Grodzisk": (52.2324,16.3826),
 "Bukowa Katowice": (50.2784,19.0036), "Ruch Chorzow": (50.2832,18.9422), "Slaski": (50.2652,19.0257),
 "Gornik Zabrze": (50.2949,18.7683), "Rakow Czestochowa": (50.7764,19.1580), "Wisla Plock": (52.5612,19.6846),
 "Stomil Olsztyn": (53.7727,20.5079), "Wisla Krakow": (50.0637,19.9128), "Cracovia": (50.0585,19.9203), "Pogon Szczecin": (53.4323,14.5236),
}
YEARS = list(range(1995,2013))
U = "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WFS/Skorowidze"
def q(name, lat, lon, y):
    d=0.002
    p = {"SERVICE":"WFS","VERSION":"2.0.0","REQUEST":"GetFeature","TYPENAMES":f"gugik:SkorowidzOrtofomapy{y}",
         "BBOX":f"{lat-d},{lon-d},{lat+d},{lon+d},urn:ogc:def:crs:EPSG::4326","COUNT":"20"}
    try:
        t = urllib.request.urlopen(urllib.request.Request(U+"?"+urllib.parse.urlencode(p), headers={"User-Agent":"Mozilla/5.0"}), timeout=90).read().decode()
    except Exception as e:
        return (name,y,[f"ERR {e}"])
    out=[]
    for m in re.finditer(r"<gugik:SkorowidzOrtofomapy\d+ .*?</gugik:SkorowidzOrtofomapy\d+>", t, re.S):
        f=m.group(0)
        g=lambda k: (re.search(rf"<gugik:{k}[^>]*>(?:<gml:timePosition>)?([^<]*)",f) or [None,""])[1]
        out.append(f"{g('akt_data')} px={g('piksel')} {g('kolor')} {g('zrodlo_danych')}")
    return (name,y,sorted(set(out)))
jobs=[(n,la,lo,y) for n,(la,lo) in S.items() for y in YEARS]
res={}
with cf.ThreadPoolExecutor(12) as ex:
    for n,y,o in ex.map(lambda a:q(*a), jobs):
        if o: res.setdefault(n,[]).append((y,o))
for n in S:
    print("##",n)
    for y,o in sorted(res.get(n,[])):
        print(" ",y,"; ".join(o))
