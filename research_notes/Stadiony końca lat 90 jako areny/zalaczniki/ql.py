import urllib.request, urllib.parse, re, concurrent.futures as cf
exec(open('q2.py').read().split("YEARS")[0].split("import urllib.request, urllib.parse, re, sys, concurrent.futures as cf")[1])
U="https://mapy.geoportal.gov.pl/wss/service/PZGIK/DanePomiaroweLidarKRON86/WFS/Skorowidze"
def q(name,lat,lon,y):
    d=0.0007
    p={"SERVICE":"WFS","VERSION":"2.0.0","REQUEST":"GetFeature","TYPENAMES":f"gugik:SkorowidzDanychPomiarowychLIDAR{y}",
       "BBOX":f"{lat-d},{lon-d},{lat+d},{lon+d},urn:ogc:def:crs:EPSG::4326","COUNT":"10"}
    try: t=urllib.request.urlopen(urllib.request.Request(U+"?"+urllib.parse.urlencode(p),headers={"User-Agent":"Mozilla/5.0"}),timeout=120).read().decode()
    except Exception as e: return name,y,[f"ERR {e}"]
    out=[]
    for m in re.finditer(r"<gugik:SkorowidzDanychPomiarowychLIDAR\d+ .*?</gugik:SkorowidzDanychPomiarowychLIDAR\d+>",t,re.S):
        f=m.group(0)
        flds=dict((k,v) for k,v in re.findall(r"<gugik:([a-z_]+)>([^<]*)",f) if k!='posList')
        out.append(" ".join(f"{k}={flds.get(k,'')}" for k in ("akt_data","char_przestrz","bl_srd_wys","uklad_xy","zrodlo_danych","format","url_do_pobrania") if k in flds) or str(flds)[:300])
    return name,y,sorted(set(out))
jobs=[(n,a,b,y) for n,(a,b) in S.items() for y in range(2010,2020)]
res={}
with cf.ThreadPoolExecutor(12) as ex:
    for n,y,o in ex.map(lambda a:q(*a),jobs):
        if o: res.setdefault(n,[]).append((y,o))
for n in S:
    print("##",n)
    for y,o in sorted(res.get(n,[])):
        for x in o: print(" ",y,x[:260])
