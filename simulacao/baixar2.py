import json, random, urllib.request, concurrent.futures as cf
BASE="https://raw.githubusercontent.com/PokeAPI/api-data/master/data/api/v2/"
def get(p):
    for i in range(3):
        try: return json.loads(urllib.request.urlopen(BASE+p,timeout=60).read())
        except Exception as e: err=e
    raise err
D=json.load(open("dados.json")); tem={p["id"] for p in D["pokemons"]}
random.seed(11); ids=[i for i in range(1,1011) if i not in tem]; random.shuffle(ids)
ordem=["scarlet-violet","sword-shield","ultra-sun-ultra-moon","sun-moon","omega-ruby-alpha-sapphire","x-y","black-2-white-2","black-white","heartgold-soulsilver","platinum","diamond-pearl","emerald","firered-leafgreen","ruby-sapphire","crystal","gold-silver","yellow","red-blue"]
def pokemon(i):
    try:
        j=get(f"pokemon/{i}/index.json"); st={s["stat"]["name"]:s["base_stat"] for s in j["stats"]}
        if sum(st.values())<440 or j["id"]!=i or not j["is_default"]: return None
        grupos={}
        for m in j["moves"]:
            for d in m["version_group_details"]:
                if d["move_learn_method"]["name"] in ("level-up","machine","tutor","egg"):
                    grupos.setdefault(d["version_group"]["name"],set()).add((m["move"]["name"],int(m["move"]["url"].rstrip("/").split("/")[-1])))
        esc=next((g for g in ordem if g in grupos and len(grupos[g])>=8),None) or max(grupos,key=lambda g:len(grupos[g]))
        return {"id":j["id"],"nome":j["name"],"tipos":[t["type"]["name"] for t in j["types"]],"hp":st["hp"],"atk":st["attack"],"def":st["defense"],"spa":st["special-attack"],"spd":st["special-defense"],"spe":st["speed"],
          "habilidades":[{"id":a["ability"]["name"],"nome":a["ability"]["name"],"oculta":a["is_hidden"]} for a in j["abilities"]],
          "aprende":[n for n,_ in sorted(grupos[esc])],"ids":{n:k for n,k in grupos[esc]},"grupo":esc}
    except Exception as e: return None
with cf.ThreadPoolExecutor(20) as ex: novos=[p for p in ex.map(pokemon,ids[:520]) if p]
random.shuffle(novos); novos=novos[:170]
print("novos",len(novos))
ids_mv={}
for p in novos: ids_mv.update(p.pop("ids"))
faltam=[n for n in ids_mv if n not in D["golpes"]]
KEEP=("id","name","names","accuracy","power","priority","type","damage_class","target","meta","stat_changes","effect_chance")
def move(n):
    try:
        j=get(f"move/{ids_mv[n]}/index.json"); d={k:j.get(k) for k in KEEP}
        d["names"]=[x for x in j.get("names",[]) if x["language"]["name"]=="en"]
        for k in ("type","damage_class","target"): d[k]={"name":j[k]["name"]} if j.get(k) else None
        d["stat_changes"]=[{"stat":{"name":s["stat"]["name"]},"change":s["change"]} for s in j.get("stat_changes",[])]
        meta=j.get("meta") or {}; d["meta"]={k:(meta[k]["name"] if isinstance(meta.get(k),dict) else meta.get(k)) for k in meta}
        for k in ("ailment","category"):
            if meta.get(k): d["meta"][k]={"name":meta[k]["name"]}
        return d
    except Exception: return None
with cf.ThreadPoolExecutor(24) as ex: mvs=[m for m in ex.map(move,faltam) if m]
for m in mvs: D["golpes"][m["name"]]=m
D["pokemons"]+=novos
json.dump(D,open("dados.json","w"),ensure_ascii=False)
print("total pokemon",len(D["pokemons"]),"golpes",len(D["golpes"]))
