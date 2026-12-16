import urllib.request, json, concurrent.futures as cf, re, sys
BASE="https://raw.githubusercontent.com/PokeAPI/api-data/master/data/api/v2/"
def get(p, tent=3):
    for i in range(tent):
        try: return json.loads(urllib.request.urlopen(BASE+p,timeout=60).read())
        except Exception as e: err=e
    raise err
BOSS={"Articuno":144,"Azelf":482,"Chien-Pao":1002,"Cresselia":488,"Dialga":483,"Entei":244,"Giratina":487,"Hoopa":720,"Jirachi":385,"Latias":380,"Latios":381,"Lunala":792,"Magearna":801,"Manaphy":490,"Melmetal":809,"Mesprit":481,"Moltres":146,"Palkia":484,"Phione":489,"Raikou":243,"Reshiram":643,"Solgaleo":791,"Suicune":245,"Tapu Bulu":787,"Tapu Fini":788,"Tapu Koko":785,"Tapu Lele":786,"Uxie":480,"Victini":494,"Volcanion":721,"Xerneas":716,"Yveltal":717,"Zacian":888,"Zamazenta":889,"Zapdos":145,"Zekrom":644,"Zeraora":807}
POOL=[3,6,9,26,34,36,65,68,76,94,112,115,121,130,131,134,135,136,142,143,149,169,181,196,197,212,214,227,229,232,242,248,254,257,260,282,306,330,350,373,376,392,398,405,423,430,445,448,450,461,462,464,466,468,470,471,473,475,477,497,530,534,553,609,612,623,635,637,658,663,675,681,700,706,715,723,727,730,745,748,760,778,812,815,818,823,849,865,887,892,906,908,911,914,937,970,979,983,998,1000,968,959,981]
POOL=sorted(set(POOL))
def pokemon(i):
    j=get(f"pokemon/{i}/index.json")
    st={s["stat"]["name"]:s["base_stat"] for s in j["stats"]}
    grupos={}
    for m in j["moves"]:
        for d in m["version_group_details"]:
            if d["move_learn_method"]["name"] in ("level-up","machine","tutor","egg"):
                g=d["version_group"]["name"]; grupos.setdefault(g,set()).add((m["move"]["name"],int(m["move"]["url"].rstrip("/").split("/")[-1])))
    ordem=["scarlet-violet","sword-shield","ultra-sun-ultra-moon","sun-moon","omega-ruby-alpha-sapphire","x-y","black-2-white-2","black-white","heartgold-soulsilver","platinum","diamond-pearl","emerald","firered-leafgreen","ruby-sapphire","crystal","gold-silver","yellow","red-blue"]
    esc=next((g for g in ordem if g in grupos and len(grupos[g])>=8),None) or max(grupos,key=lambda g:len(grupos[g]))
    return {"id":j["id"],"nome":j["name"],"tipos":[t["type"]["name"] for t in j["types"]],
      "hp":st["hp"],"atk":st["attack"],"def":st["defense"],"spa":st["special-attack"],"spd":st["special-defense"],"spe":st["speed"],
      "habilidades":[{"id":a["ability"]["name"],"nome":a["ability"]["name"],"oculta":a["is_hidden"]} for a in j["abilities"]],
      "aprende":[n for n,_ in sorted(grupos[esc])],"ids":{n:i for n,i in grupos[esc]},"grupo":esc}
ids=list(BOSS.values())+POOL
def seguro(f):
    def g(x):
        try: return f(x)
        except Exception as e: print("pulou",x,e); return None
    return g
with cf.ThreadPoolExecutor(16) as ex: pks=[p for p in ex.map(seguro(pokemon),ids) if p]
nomes={v:k for k,v in BOSS.items()}
for p in pks:
    if p["id"] in nomes: p["boss"]=True; p["nome"]=nomes[p["id"]]
print("pokemon",len(pks))
ids_mv={}
for p in pks: ids_mv.update(p["ids"])
for p in pks: del p["ids"]
mv=sorted(ids_mv)
print("golpes",len(mv))
KEEP=("id","name","names","accuracy","power","priority","type","damage_class","target","meta","stat_changes","effect_chance")
def move(n):
    j=get(f"move/{ids_mv[n]}/index.json"); d={k:j.get(k) for k in KEEP}
    d["names"]=[x for x in j.get("names",[]) if x["language"]["name"]=="en"]
    for k in ("type","damage_class","target"): d[k]={"name":j[k]["name"]} if j.get(k) else None
    d["stat_changes"]=[{"stat":{"name":s["stat"]["name"]},"change":s["change"]} for s in j.get("stat_changes",[])]
    meta=j.get("meta") or {}
    d["meta"]={k:(meta[k]["name"] if isinstance(meta.get(k),dict) else meta.get(k)) for k in meta}
    for k in ("ailment","category"): 
        if meta.get(k): d["meta"][k]={"name":meta[k]["name"]}
    return d
with cf.ThreadPoolExecutor(24) as ex: mvs=[m for m in ex.map(seguro(move),mv) if m]
json.dump({"pokemons":pks,"golpes":{m["name"]:m for m in mvs}},open("dados.json","w"),ensure_ascii=False)
print("ok", sum(len(json.dumps(m)) for m in mvs)//1024,"KB de golpes")
