import urllib.request, urllib.parse, re, concurrent.futures as cf, collections
exec(open('q2.py').read().split("YEARS")[0].split("import urllib.request, urllib.parse, re, sys, concurrent.futures as cf")[1])
U="https://mapy.geoportal.gov.pl/wss/service/PZGIK/ZDJ/WFS/Skorowidze_Srodki_Rzutow_Zdjec"
def q(name,lat,lon,per):
    d=0.008
    p={"SERVICE":"WFS","VERSION":"2.0.0","REQUEST":"GetFeature","TYPENAMES":f"gugik:SkorowidzZdjecLotniczych{per}",
       "BBOX":f"{lat-d*0.65},{lon-d},{lat+d*0.65},{lon+d},urn:ogc:def:crs:EPSG::4326","COUNT":"300"}
    try: t=urllib.request.urlopen(urllib.request.Request(U+"?"+urllib.parse.urlencode(p),headers={"User-Agent":"Mozilla/5.0"}),timeout=120).read().decode()
    except Exception as e: return name,per,{f"ERR {e}":1}
    c=collections.Counter()
    for f in re.findall(r"<wfs:member>.*?</wfs:member>",t,re.S):
        g=dict(re.findall(r"<gugik:([a-z_]+)>([^<]*)",f))
        c[f"{g.get('data_nalotu','')} 1:{g.get('charakterystyka_przestrzenna','')} {g.get('kolor','')} {g.get('numer_zgloszenia','')}"]+=1
    return name,per,c
pers=["1986-1990","1991-1995","1996-2000","2001-2005"]
jobs=[(n,a,b,p) for n,(a,b) in S.items() for p in pers]
res={}
with cf.ThreadPoolExecutor(10) as ex:
    for n,p,c in ex.map(lambda a:q(*a),jobs): res[(n,p)]=c
for n in S:
    print("##",n)
    for p in pers:
        c=res[(n,p)]
        if c: print("  ",p,"; ".join(f"{k} x{v}" for k,v in sorted(c.items())))
