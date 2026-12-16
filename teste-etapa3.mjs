// Etapa 3: os 91 golpes que não tinham suporte (mecânicas em motor.js, efeitos em conversor.js). node teste-etapa3.mjs
import assert from "node:assert/strict";
import { copiaPokemon, resolverRodada, ativoDe, enviar, iniciarBatalha, _etapa3 } from "./motor.js";
import { converterGolpe } from "./conversor.js";
const ok = t => console.log("ok - " + t);
const DOC = {}; // golpes convertidos pelo conversor real
const api = (id, o = {}) => ({name: id, names: [{language: {name: "en"}, name: id.split("-").map(w => w[0].toUpperCase() + w.slice(1)).join(" ")}], type: {name: (o.type || "normal")}, damage_class: {name: o.cat || "physical"},
  power: o.cat === "status" ? null : (o.power === undefined ? 60 : o.power), accuracy: o.acc === undefined ? 100 : o.acc, priority: o.prio || 0, target: {name: o.target || "selected-pokemon"},
  meta: {ailment: {name: "none"}, category: {name: o.cat === "status" ? "unique" : "damage"}, stat_chance: 0, min_hits: null, max_hits: null, drain: 0, healing: 0, crit_rate: 0, flinch_chance: 0, ailment_chance: 0}, stat_changes: []});
const g = (id, o) => DOC[id] || (DOC[id] = converterGolpe(api(id, o)));
const ST = {cat: "status", target: "user"}, STA = {cat: "status"};
const mapaDe = () => Object.fromEntries(Object.values(DOC).map(d => [d.nome, d]));
const pk = (nome, tipos, hab, ids, o = {}) => { for (const id of ids) assert.ok(DOC[id]?.suportado, id + " precisa estar suportado"); return copiaPokemon({id: nome, nome, tipos, hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 80, nivel: 50, megas: [],
  habilidade: hab ? {id: hab, nome: hab} : null, mv: ids.map(i => ({nome: DOC[i].nome, tipo: DOC[i].tipo, cat: DOC[i].cat, poder: DOC[i].poder, precisao: DOC[i].precisao})), ...o}, mapaDe()); };
const sala = (a, b, extra = {}) => { const s = {fase: "batalha", rodada: 1, log: [], vencedor: null, escolhas: {"1": null, "2": null}, campo: {}, ...extra,
  j: {"1": {equipe: [a, pk("res1", ["Normal"], null, ["tackle"])], ativo: 0}, "2": {equipe: [b, pk("res2", ["Normal"], null, ["tackle"])], ativo: 0}}}; iniciarBatalha(s, s.log); return s; };
const A = s => ativoDe(s.j["1"]), B = s => ativoDe(s.j["2"]);
const mv = (P, id) => P.mv.findIndex(m => m.id === id);
const go = (s, g1, g2) => { s.escolhas = {"1": g1 === "troca" ? {tipo: "troca", idx: 1} : {tipo: "golpe", idx: mv(A(s), g1)}, "2": g2 === "troca" ? {tipo: "troca", idx: 1} : {tipo: "golpe", idx: mv(B(s), g2)}}; return resolverRodada(s); };
const log = s => s.log.join("\n");
const media = (n, f) => { let t = 0; for (let i = 0; i < n; i++) t += f(); return t / n; };
g("tackle", {power: 40}); g("splash", {...ST, power: null}); g("strong", {power: 120}); Object.assign(DOC.splash, {suportado: true, motivo: null}); // Splash: golpe de status sem efeito, só para "passar a vez"
const sai = (P, f = 0) => P.hp - P.hpAtual;

// ================= poder variável =================
{
  const {poderVariavel: pv, poderPeso, poderRazaoPeso, poderHpBaixo, tipoPoderOculto} = _etapa3;
  assert.deepEqual([5, 99, 100, 249, 250, 499, 500, 999, 1000, 1999, 2000, 9000].map(w => poderPeso({peso: w})), [20, 20, 40, 40, 60, 60, 80, 80, 100, 100, 120, 120]); assert.equal(poderPeso({}), 60);
  assert.deepEqual([[100, 100], [200, 100], [300, 100], [400, 100], [500, 100]].map(([a, d]) => poderRazaoPeso({peso: a}, {peso: d})), [40, 60, 80, 100, 120]);
  const hp = f => poderHpBaixo({hp: 100, hpAtual: f}); assert.deepEqual([100, 70, 40, 25, 10, 3, 1].map(hp), [20, 20, 40, 80, 150, 200, 200]);
  assert.equal(tipoPoderOculto({ivs: {hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31}}), "Dark"); assert.equal(tipoPoderOculto({ivs: {hp: 30, atk: 30, def: 30, spa: 30, spd: 30, spe: 30}}), "Fighting");
  const s = sala(pk("Veloz", ["Normal"], null, ["tackle"], {spe: 200}), pk("Lento", ["Normal"], null, ["tackle"], {spe: 50}));
  g("gyro-ball", {power: null}); g("electro-ball", {power: null});
  assert.ok(pv("velInversa", s, "2", B(s), A(s)) > pv("velInversa", s, "1", A(s), B(s)), "Gyro Ball: o mais lento bate mais forte"); assert.ok(pv("velRazao", s, "1", A(s), B(s)) >= 80 && pv("velRazao", s, "2", B(s), A(s)) === 40, "Electro Ball: o mais rápido bate mais forte");
  const M = pv("amizade", s, "1", A(s), B(s)); assert.equal(M, 102);
  // dano real: Return (102) contra Tackle (40)
  g("return", {power: null});
  const dano = id => media(200, () => { const t = sala(pk("A", ["Normal"], null, [id, "tackle"], {spe: 200}), pk("B", ["Normal"], null, ["splash"], {hp: 9999})); go(t, id, "splash"); return sai(B(t)); });
  const r = dano("return") / dano("tackle"); assert.ok(r > 2.3 && r < 2.8, "Return ≈ 2,55× Tackle: " + r.toFixed(2));
  ok("poder variável: Return, peso (Low Kick/Grass Knot/Heavy Slam/Heat Crash), HP (Reversal/Flail), velocidade (Gyro/Electro Ball), Hidden Power");
}
// ================= golpes de dano com mecânica própria =================
for (const id of ["terrain-pulse", "triple-axel", "beat-up", "rollout", "ice-ball", "uproar", "bide", "pursuit", "stomping-tantrum", "echoed-voice", "fury-cutter", "last-respects", "hidden-power", "tera-blast", "psywave", "snore", "throat-chop"]) g(id, {power: id === "beat-up" || id === "bide" || id === "psywave" ? null : 60, cat: id === "psywave" ? "special" : "physical", prio: id === "bide" ? 1 : 0});
{
  const s = sala(pk("T", ["Normal"], null, ["terrain-pulse", "splash"]), pk("F", ["Normal"], null, ["splash"], {hp: 9999}));
  s.campo.terreno = {t: "eletrico", n: 5}; go(s, "terrain-pulse", "splash"); assert.ok(/Terrain Pulse/.test(log(s)) && B(s).hpAtual < B(s).hp);
  const t = sala(pk("T", ["Normal"], null, ["terrain-pulse"], {spe: 200}), pk("F", ["Ground"], null, ["splash"], {hp: 9999})); t.campo.terreno = {t: "eletrico", n: 5}; go(t, "terrain-pulse", "splash"); assert.ok(/não afeta/.test(log(t)), "no terreno Elétrico vira Electric: não afeta Ground");
  ok("Terrain Pulse: o tipo acompanha o terreno");
}
{
  const s = sala(pk("T", ["Normal"], null, ["triple-axel"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); go(s, "triple-axel", "splash"); assert.match(log(s), /\(3 golpes\)/);
  const t = sala(pk("B", ["Normal"], null, ["beat-up"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); t.j["1"].equipe[1].cond = "sono"; go(t, "beat-up", "splash"); assert.match(log(t), /\(1 golpe\)/, "só quem está em condições bate");
  t.j["1"].equipe[1].cond = null; go(t, "beat-up", "splash"); assert.match(log(t), /\(2 golpes\)/);
  ok("Triple Axel dá 3 golpes escalonados; Beat Up dá um golpe por Pokémon em condições");
}
{
  const s = sala(pk("R", ["Normal"], null, ["rollout", "splash"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); const P = A(s), d = [];
  for (let i = 0; i < 6; i++) { const antes = B(s).hpAtual; s.escolhas = {"1": {tipo: "golpe", idx: i === 0 ? 0 : 1}, "2": {tipo: "golpe", idx: 0}}; resolverRodada(s); d.push(antes - B(s).hpAtual); if (i < 4) assert.ok(P.vol.rolo, "preso ao Rollout na rodada " + i); }
  assert.ok(d[4] > d[0] * 6, `o poder dobra a cada acerto: ${d.join(",")}`); assert.ok(!P.vol.rolo, "depois de 5 golpes acaba");
  ok("Rollout: 5 turnos seguidos com o poder dobrando");
}
{
  const s = sala(pk("U", ["Normal"], null, ["uproar", "splash"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); B(s).cond = "sono"; B(s).sonoRest = 3;
  go(s, "uproar", "splash"); assert.equal(B(s).cond, null, "o barulho acorda"); assert.ok(A(s).vol.alarido);
  go(s, "splash", "splash"); assert.ok(/usou Uproar/.test(s.log.slice(-6).join("\n")), "continua sozinho");
  go(s, "splash", "splash"); assert.ok(!A(s).vol.alarido, "acaba depois de 3 turnos"); ok("Uproar: 3 turnos, acorda todo mundo");
}
{
  const s = sala(pk("Bd", ["Normal"], null, ["bide", "splash"], {hp: 400, spe: 20}), pk("F", ["Normal"], null, ["tackle"], {atk: 200, spe: 200})); const P = A(s);
  go(s, "bide", "tackle"); const h1 = P.hpAtual, d1 = sai(P); assert.ok(d1 > 0 && P.vol.bide.acc === d1, "guardou o dano");
  go(s, "splash", "tackle"); const acc = P.vol.bide.acc; assert.ok(acc > d1);
  const hpF = B(s).hpAtual; go(s, "splash", "tackle"); assert.ok(!P.vol.bide); assert.ok(hpF - B(s).hpAtual >= acc * 2 - 1, `devolveu o dobro de ${acc}`); ok("Bide: guarda o dano por 2 turnos e devolve o dobro");
}
{
  g("poof", {power: 60, acc: 0}); // golpe que nunca acerta
  const s = sala(pk("S", ["Normal"], null, ["stomping-tantrum", "poof"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999}));
  const base = media(100, () => { const t = sala(pk("S", ["Normal"], null, ["stomping-tantrum"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); go(t, "stomping-tantrum", "splash"); return sai(B(t)); });
  const dobro = media(100, () => { const t = sala(pk("S", ["Normal"], null, ["stomping-tantrum", "poof"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); go(t, "poof", "splash"); const h = B(t).hpAtual; go(t, "stomping-tantrum", "splash"); return h - B(t).hpAtual; });
  assert.ok(dobro / base > 1.8 && dobro / base < 2.2, "Stomping Tantrum dobra depois de falhar: " + (dobro / base).toFixed(2)); ok("Stomping Tantrum: dobra se o golpe anterior falhou");
}
{
  g("laser-focus", ST);
  const s = sala(pk("L", ["Normal"], null, ["laser-focus", "tackle"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); go(s, "laser-focus", "splash"); assert.ok(A(s).vol.laser);
  go(s, "tackle", "splash"); assert.match(log(s), /crítico/); assert.ok(!A(s).vol.laser, "o foco acaba depois do golpe"); ok("Laser Focus: o próximo golpe é crítico garantido");
}
{
  const dano = troca => media(150, () => { const t = sala(pk("P", ["Normal"], null, ["pursuit", "splash"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); go(t, "pursuit", troca ? "troca" : "splash"); return sai(B(t)) || (t.j["2"].equipe[0].hp - t.j["2"].equipe[0].hpAtual); });
  const r = dano(true) / dano(false); assert.ok(r > 1.8 && r < 2.2, "Pursuit dobra contra quem troca: " + r.toFixed(2)); ok("Pursuit: dobra contra quem está saindo");
}
{
  const s = sala(pk("E", ["Normal"], null, ["echoed-voice"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})), d = [];
  for (let i = 0; i < 3; i++) { const h = B(s).hpAtual; go(s, "echoed-voice", "splash"); d.push(h - B(s).hpAtual); } assert.ok(d[2] > d[0] * 2, "Echoed Voice cresce a cada rodada: " + d.join(","));
  const f = sala(pk("C", ["Bug"], null, ["fury-cutter"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})), e = [];
  for (let i = 0; i < 3; i++) { const h = B(f).hpAtual; go(f, "fury-cutter", "splash"); e.push(h - B(f).hpAtual); } assert.ok(e[2] > e[0] * 2, "Fury Cutter dobra: " + e.join(","));
  const l = sala(pk("L", ["Normal"], null, ["last-respects"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})), a0 = media(80, () => { const t = sala(pk("L", ["Normal"], null, ["last-respects"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); go(t, "last-respects", "splash"); return sai(B(t)); });
  const a1 = media(80, () => { const t = sala(pk("L", ["Normal"], null, ["last-respects"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); t.j["1"].equipe[1].hpAtual = 0; go(t, "last-respects", "splash"); return sai(B(t)); });
  assert.ok(a1 / a0 > 1.8, "Last Respects: +50 por aliado caído"); ok("Echoed Voice, Fury Cutter e Last Respects crescem como no jogo");
}
{
  const s = sala(pk("H", ["Normal"], null, ["hidden-power"], {ivs: {hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31}, spe: 200}), pk("F", ["Psychic"], null, ["splash"], {hp: 9999})); go(s, "hidden-power", "splash"); assert.match(log(s), /Super efetivo/, "Hidden Power Dark contra Psychic");
  const t = sala(pk("P", ["Normal"], null, ["psywave"], {spe: 200, nivel: 50}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); const v = []; for (let i = 0; i < 40; i++) { const h = B(t).hpAtual; go(t, "psywave", "splash"); v.push(h - B(t).hpAtual); }
  assert.ok(Math.min(...v) >= 25 && Math.max(...v) <= 75 && new Set(v).size > 5, "Psywave varia de 50% a 150% do nível"); ok("Hidden Power usa o tipo dos IVs; Psywave varia com o nível");
  const u = sala(pk("T", ["Normal"], null, ["tera-blast"], {atk: 200, spa: 50, spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); go(u, "tera-blast", "splash"); assert.ok(B(u).hpAtual < B(u).hp); ok("Tera Blast: golpe Normal que usa o maior ataque");
}
{
    const s = sala(pk("Sn", ["Normal"], null, ["snore", "tackle"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); go(s, "snore", "splash"); assert.match(log(s), /mas falhou/);
  A(s).cond = "sono"; A(s).sonoRest = 3; const h = B(s).hpAtual; go(s, "snore", "splash"); assert.ok(B(s).hpAtual < h, "Snore funciona dormindo"); ok("Snore só funciona dormindo");
  g("sleep-talk", ST);
  const t = sala(pk("Z", ["Normal"], null, ["sleep-talk", "tackle"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); go(t, "sleep-talk", "splash"); assert.match(log(t), /mas falhou/);
  A(t).cond = "sono"; A(t).sonoRest = 3; go(t, "sleep-talk", "splash"); assert.ok(/falou dormindo e usou Tackle/.test(log(t)) && B(t).hpAtual < B(t).hp); ok("Sleep Talk: dormindo, usa outro golpe");
}
{
  const s = sala(pk("C", ["Normal"], null, ["throat-chop"], {spe: 200}), pk("F", ["Normal"], null, ["tackle"], {hp: 9999})); g("hyper-voice", {power: 90, cat: "special"});
  go(s, "throat-chop", "tackle"); assert.ok(B(s).vol.silencio > 0); ok("Throat Chop silencia o alvo");
}

// ================= itens =================
const item = (id, nome) => ({id, nome: nome || id});
for (const id of ["thief", "covet", "pluck", "incinerate", "fling", "natural-gift"]) g(id, {power: id === "fling" || id === "natural-gift" ? null : 60});
for (const id of ["trick", "recycle", "corrosive-gas"]) g(id, id === "recycle" ? ST : STA);
{
  const s = sala(pk("Lad", ["Dark"], null, ["thief"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999, item: item("leftovers", "Leftovers")}));
  go(s, "thief", "splash"); assert.equal(A(s).item?.id, "leftovers"); assert.equal(B(s).item, null); ok("Thief rouba o item do alvo");
  const t = sala(pk("T", ["Normal"], null, ["trick"], {spe: 200, item: item("choice-scarf", "Choice Scarf")}), pk("F", ["Normal"], null, ["splash"], {hp: 9999, item: item("leftovers", "Leftovers")}));
  go(t, "trick", "splash"); assert.equal(A(t).item.id, "leftovers"); assert.equal(B(t).item.id, "choice-scarf"); ok("Trick troca os itens");
  const u = sala(pk("T", ["Normal"], null, ["trick"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); go(u, "trick", "splash"); assert.match(log(u), /falhou/); ok("Trick falha sem itens");
  const w = sala(pk("P", ["Flying"], null, ["pluck"], {spe: 200, hp: 300}), pk("F", ["Normal"], null, ["splash"], {hp: 9999, item: item("sitrus-berry", "Sitrus Berry")})); A(w).hpAtual = 100;
  go(w, "pluck", "splash"); assert.equal(B(w).item, null); assert.ok(A(w).hpAtual > 100, "comeu a baga e se curou"); ok("Pluck/Bug Bite: come a baga do alvo");
  const x = sala(pk("I", ["Fire"], null, ["incinerate"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999, item: item("oran-berry", "Oran Berry")})); go(x, "incinerate", "splash"); assert.equal(B(x).item, null); ok("Incinerate queima a baga do alvo");
  const y = sala(pk("C", ["Poison"], null, ["corrosive-gas"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999, item: item("leftovers", "Leftovers")})); go(y, "corrosive-gas", "splash"); assert.equal(B(y).item, null); ok("Corrosive Gas derrete o item");
  const z = sala(pk("R", ["Normal"], null, ["recycle", "splash"], {spe: 200, item: item("sitrus-berry", "Sitrus Berry"), hp: 300}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); A(z).hpAtual = 100; go(z, "splash", "splash"); assert.equal(A(z).item, null);
  go(z, "recycle", "splash"); assert.equal(A(z).item?.id, "sitrus-berry"); ok("Recycle devolve o item usado");
  const f1 = sala(pk("Fl", ["Normal"], null, ["fling"], {spe: 200, item: item("iron-ball", "Iron Ball")}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); const dI = media(50, () => { const t2 = sala(pk("Fl", ["Normal"], null, ["fling"], {spe: 200, item: item("iron-ball", "Iron Ball")}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); go(t2, "fling", "splash"); return sai(B(t2)); });
  const dB = media(50, () => { const t2 = sala(pk("Fl", ["Normal"], null, ["fling"], {spe: 200, item: item("oran-berry", "Oran Berry")}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); go(t2, "fling", "splash"); return sai(B(t2)); });
  assert.ok(dI / dB > 10, "Iron Ball (130) arremessa muito mais forte que uma baga (10): " + (dI / dB).toFixed(1)); go(f1, "fling", "splash"); assert.equal(A(f1).item, null);
  const orb = sala(pk("Fl", ["Normal"], null, ["fling"], {spe: 200, item: item("flame-orb", "Flame Orb")}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); go(orb, "fling", "splash"); assert.equal(B(orb).cond, "queimadura"); ok("Fling: poder pelo item, gasta o item e passa o efeito (Flame Orb queima)");
  const ng = sala(pk("N", ["Normal"], null, ["natural-gift"], {spe: 200, item: item("occa-berry", "Occa Berry")}), pk("F", ["Grass"], null, ["splash"], {hp: 9999})); go(ng, "natural-gift", "splash"); assert.match(log(ng), /Super efetivo/, "Occa Berry = Fire"); assert.equal(A(ng).item, null);
  const ng2 = sala(pk("N", ["Normal"], null, ["natural-gift"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); go(ng2, "natural-gift", "splash"); assert.match(log(ng2), /falhou/); ok("Natural Gift: o tipo vem da baga e gasta a baga");
}
// ================= golpes que chamam outros =================
for (const id of ["metronome", "nature-power", "copycat", "mirror-move", "mimic", "magic-coat", "snatch", "imprison"]) g(id, id === "mirror-move" || id === "mimic" ? STA : ST);
g("swords-dance", ST); Object.assign(DOC["swords-dance"], {suportado: true, motivo: null, efeitos: [{t: "estagio", stat: "atk", n: 2, alvo: "self", chance: 100}]});
g("toxic", {cat: "status", acc: 90}); Object.assign(DOC.toxic, {suportado: true, motivo: null, efeitos: [{t: "condicao", condicao: "veneno-grave", alvo: "alvo", chance: 100}]});
g("flamethrower", {power: 90, cat: "special", type: "fire"});
{
  const s = sala(pk("M", ["Normal"], null, ["metronome", "tackle"], {spe: 200}), pk("F", ["Normal"], null, ["tackle", "strong"], {hp: 9999})); go(s, "metronome", "tackle"); assert.match(log(s), /agitou o dedo e usou/); ok("Metronome usa um golpe dos Pokémon em campo");
  const n = sala(pk("N", ["Normal"], null, ["nature-power"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); n.campo.terreno = {t: "eletrico", n: 5}; go(n, "nature-power", "splash"); assert.match(log(n), /chamou Thunderbolt/); ok("Nature Power: Thunderbolt no Terreno Elétrico");
  const c = sala(pk("C", ["Normal"], null, ["copycat"], {spe: 50}), pk("F", ["Normal"], null, ["tackle"], {spe: 200, hp: 9999})); go(c, "copycat", "tackle"); assert.match(log(c), /copiou Tackle/); ok("Copycat copia o último golpe usado");
  const mm = sala(pk("MM", ["Normal"], null, ["mirror-move"], {spe: 50}), pk("F", ["Normal"], null, ["tackle"], {spe: 200, hp: 9999})); go(mm, "mirror-move", "tackle"); assert.match(log(mm), /refletiu Tackle/); ok("Mirror Move reflete o golpe do adversário");
  const mi = sala(pk("Mi", ["Normal"], null, ["mimic"], {spe: 50}), pk("F", ["Normal"], null, ["flamethrower"], {spe: 200, hp: 9999})); go(mi, "mimic", "flamethrower"); assert.equal(A(mi).mv[0].id, "flamethrower"); enviar(mi, "1", 1, mi.log); assert.equal(mi.j["1"].equipe[0].mv[0].id, "mimic"); ok("Mimic aprende o golpe do adversário até sair de campo");
  const mc = sala(pk("MC", ["Psychic"], null, ["magic-coat"], {spe: 200}), pk("F", ["Normal"], null, ["toxic"], {spe: 50})); go(mc, "magic-coat", "toxic"); assert.equal(B(mc).cond, "veneno-grave", "o veneno voltou para quem lançou"); assert.equal(A(mc).cond, null); ok("Magic Coat reflete golpes de status");
  const sn = sala(pk("Sn", ["Normal"], null, ["snatch"], {spe: 200}), pk("F", ["Normal"], null, ["swords-dance"], {spe: 50})); go(sn, "snatch", "swords-dance"); assert.equal(A(sn).est.atk, 2, "o Snatch roubou o Swords Dance"); assert.equal(B(sn).est.atk, 0); ok("Snatch rouba o golpe de status do adversário");
  const im = sala(pk("Im", ["Normal"], null, ["imprison", "tackle"], {spe: 200}), pk("F", ["Normal"], null, ["tackle", "splash"], {hp: 9999, spe: 50})); go(im, "imprison", "tackle"); assert.match(log(im), /não pode usar Tackle/); ok("Imprison impede os golpes que o usuário também sabe");
}
// ================= habilidades, tipos e gênero =================
for (const id of ["attract", "skill-swap", "role-play", "worry-seed", "gastro-acid", "soak", "reflect-type", "entrainment", "captivate"]) g(id, STA);
{
  const s = sala(pk("At", ["Normal"], null, ["attract", "tackle"], {spe: 200}), pk("F", ["Normal"], null, ["tackle"], {hp: 9999})); go(s, "attract", "tackle"); assert.ok(B(s).vol.amor);
  let imob = 0; for (let i = 0; i < 100; i++) { const t = sala(pk("At", ["Normal"], null, ["attract"], {spe: 200}), pk("F", ["Normal"], null, ["tackle"], {hp: 9999})); go(t, "attract", "tackle"); if (/não consegue atacar/.test(log(t))) imob++; } assert.ok(imob > 30 && imob < 70, "≈50% de imobilizar: " + imob);
  const ob = sala(pk("At", ["Normal"], null, ["attract"], {spe: 200}), pk("F", ["Normal"], "oblivious", ["tackle"], {hp: 9999})); go(ob, "attract", "tackle"); assert.ok(!B(ob).vol.amor); ok("Attract: 50% de imobilizar; Oblivious é imune");
  const cp = sala(pk("C", ["Normal"], null, ["captivate"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); go(cp, "captivate", "splash"); assert.equal(B(cp).est.spa, -2); ok("Captivate: -2 de Atq Esp");
  const sw = sala(pk("S", ["Normal"], "blaze", ["skill-swap"], {spe: 200}), pk("F", ["Normal"], "torrent", ["splash"])); go(sw, "skill-swap", "splash"); assert.equal(A(sw).habilidade.id, "torrent"); assert.equal(B(sw).habilidade.id, "blaze"); enviar(sw, "1", 1, sw.log); assert.equal(sw.j["1"].equipe[0].habilidade.id, "blaze"); ok("Skill Swap troca as habilidades (e volta ao sair)");
  const rp = sala(pk("R", ["Normal"], "blaze", ["role-play"], {spe: 200}), pk("F", ["Normal"], "torrent", ["splash"])); go(rp, "role-play", "splash"); assert.equal(A(rp).habilidade.id, "torrent"); assert.equal(B(rp).habilidade.id, "torrent"); ok("Role Play copia a habilidade do alvo");
  const en = sala(pk("E", ["Normal"], "blaze", ["entrainment"], {spe: 200}), pk("F", ["Normal"], "torrent", ["splash"])); go(en, "entrainment", "splash"); assert.equal(B(en).habilidade.id, "blaze"); ok("Entrainment dá a habilidade ao alvo");
  const wo = sala(pk("W", ["Grass"], null, ["worry-seed"], {spe: 200}), pk("F", ["Normal"], "torrent", ["splash"])); go(wo, "worry-seed", "splash"); assert.equal(B(wo).habilidade.id, "insomnia"); ok("Worry Seed vira Insomnia");
  const ga = sala(pk("G", ["Poison"], null, ["gastro-acid"], {spe: 200}), pk("F", ["Normal"], "intimidate", ["splash"])); go(ga, "gastro-acid", "splash"); assert.ok(B(ga).vol.semHab); const gg = sala(pk("G", ["Poison"], null, ["gastro-acid"], {spe: 200}), pk("F", ["Normal"], "wonder-guard", ["splash"])); go(gg, "gastro-acid", "splash"); assert.ok(!B(gg).vol.semHab); ok("Gastro Acid suprime a habilidade (menos as fixas)");
  const so = sala(pk("So", ["Water"], null, ["soak"], {spe: 200}), pk("F", ["Fire", "Flying"], null, ["splash"])); go(so, "soak", "splash"); assert.deepEqual(B(so).tipos, ["Water"]); enviar(so, "2", 1, so.log); assert.deepEqual(so.j["2"].equipe[0].tipos, ["Fire", "Flying"]); ok("Soak vira Water (e volta ao sair)");
  const rt = sala(pk("Rt", ["Normal"], null, ["reflect-type"], {spe: 200}), pk("F", ["Fire", "Flying"], null, ["splash"])); go(rt, "reflect-type", "splash"); assert.deepEqual(A(rt).tipos, ["Fire", "Flying"]); ok("Reflect Type copia os tipos do alvo");
}
// ================= flutuar, campo e condições =================
for (const id of ["telekinesis", "magnet-rise", "gravity", "magic-room", "wonder-room", "water-sport", "embargo", "heal-block", "odor-sleuth", "healing-wish", "power-split", "guard-split", "speed-swap", "power-shift", "psycho-shift", "howl", "life-dew", "quick-guard", "magnetic-flux"]) g(id, id === "magnet-rise" || id === "gravity" || id === "magic-room" || id === "wonder-room" || id === "healing-wish" || id === "power-shift" || id === "howl" || id === "life-dew" || id === "quick-guard" || id === "magnetic-flux" || id === "water-sport" ? {...ST, prio: id === "quick-guard" ? 3 : 0} : STA);
g("earthquake", {power: 100, type: "ground"}); g("quick-attack", {power: 40, prio: 1}); g("fire-blast", {power: 110, cat: "special", type: "fire"}); g("psychic", {power: 90, cat: "special", type: "psychic"}); g("thunder-shock", {power: 40, cat: "special", type: "electric"}); g("shadow-ball", {power: 80, cat: "special", type: "ghost"});
{
  const s = sala(pk("Mg", ["Steel"], null, ["magnet-rise"], {spe: 200}), pk("F", ["Ground"], null, ["earthquake"], {spe: 50})); go(s, "magnet-rise", "earthquake"); assert.ok(A(s).vol.levita > 0); go(s, "magnet-rise", "earthquake"); assert.match(log(s), /flutuando/);
  const sg = sala(pk("Gr", ["Normal"], null, ["gravity"], {spe: 200}), pk("F", ["Ground"], null, ["earthquake"], {spe: 50})); go(sg, "gravity", "earthquake"); assert.ok(sg.campo.gravidade > 0); ok("Magnet Rise: imune ao Ground; Gravity ground");
  const gv = sala(pk("Fly", ["Flying"], null, ["gravity", "splash"], {spe: 200, hp: 9999}), pk("F", ["Ground"], null, ["earthquake"], {spe: 50})); go(gv, "gravity", "earthquake"); const hp0 = A(gv).hpAtual; go(gv, "splash", "earthquake"); assert.ok(A(gv).hpAtual < hp0, "sob Gravity o Flying leva Ground"); ok("Gravity: o tipo Flying perde a imunidade ao Ground");
  const tk = sala(pk("Tk", ["Psychic"], null, ["telekinesis"], {spe: 200}), pk("F", ["Normal"], null, ["splash"])); go(tk, "telekinesis", "splash"); assert.ok(B(tk).vol.telecinese > 0); ok("Telekinesis faz o alvo flutuar");
  const mr = sala(pk("Mr", ["Psychic"], null, ["magic-room", "splash"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {item: item("leftovers", "Leftovers"), hp: 100})); B(mr).hpAtual = 50; go(mr, "magic-room", "splash"); const h = B(mr).hpAtual; go(mr, "splash", "splash"); assert.equal(B(mr).hpAtual, h, "Leftovers não cura sob Magic Room"); for (let i = 0; i < 6; i++) go(mr, "splash", "splash"); assert.ok(B(mr).hpAtual > h, "o item volta quando a sala acaba"); ok("Magic Room: os itens deixam de funcionar por 5 turnos");
  g("body-slam", {power: 100});
  const wr = media(150, () => { const t = sala(pk("W", ["Psychic"], null, ["wonder-room", "tackle"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999, def: 300, spd: 30})); go(t, "tackle", "splash"); const h0 = sai(B(t)); go(t, "wonder-room", "splash"); const h1 = B(t).hpAtual; go(t, "tackle", "splash"); return (h1 - B(t).hpAtual) / (h0 || 1); });
  assert.ok(wr > 4, "Wonder Room: Tackle passa a bater na DefEsp fraca: ×" + wr.toFixed(1)); ok("Wonder Room troca Def e Def Esp");
  const ws = media(100, () => { const t = sala(pk("W", ["Fire"], null, ["water-sport", "fire-blast"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); go(t, "fire-blast", "splash"); const a = sai(B(t)); go(t, "water-sport", "splash"); const h = B(t).hpAtual; go(t, "fire-blast", "splash"); return a / ((h - B(t).hpAtual) || 1); });
  assert.ok(ws > 2.5 && ws < 3.5, "Water Sport: fogo ÷3: " + ws.toFixed(2)); ok("Water Sport enfraquece os golpes de fogo");
  const em = sala(pk("Em", ["Normal"], null, ["embargo"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {item: item("leftovers", "Leftovers"), hp: 100})); B(em).hpAtual = 50; go(em, "embargo", "splash"); const he = B(em).hpAtual; go(em, "embargo", "splash"); assert.equal(B(em).hpAtual, he); ok("Embargo: o alvo não usa itens");
  const hb = sala(pk("Hb", ["Psychic"], null, ["heal-block"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {item: item("leftovers", "Leftovers"), hp: 100})); B(hb).hpAtual = 50; go(hb, "heal-block", "splash"); const hh = B(hb).hpAtual; go(hb, "heal-block", "splash"); assert.equal(B(hb).hpAtual, hh); ok("Heal Block: o alvo não se cura");
  const os = sala(pk("Os", ["Normal"], null, ["odor-sleuth", "tackle"], {spe: 200}), pk("F", ["Ghost"], null, ["splash"], {hp: 9999})); go(os, "odor-sleuth", "splash"); go(os, "tackle", "splash"); assert.ok(B(os).hpAtual < B(os).hp); ok("Odor Sleuth: o Normal acerta o tipo Ghost");
}
{
  const hw = sala(pk("Hw", ["Psychic"], null, ["healing-wish"], {spe: 200}), pk("F", ["Normal"], null, ["splash"])); hw.j["1"].equipe[1].hpAtual = 10; hw.j["1"].equipe[1].cond = "veneno"; go(hw, "healing-wish", "splash");
  assert.equal(A(hw).hpAtual, 0); enviar(hw, "1", 1, hw.log); assert.equal(A(hw).hpAtual, A(hw).hp); assert.equal(A(hw).cond, null); ok("Healing Wish: o próximo Pokémon entra curado");
  const ps = sala(pk("Ps", ["Normal"], null, ["power-split"], {spe: 200, atk: 300, spa: 100}), pk("F", ["Normal"], null, ["splash"], {atk: 50, spa: 50})); go(ps, "power-split", "splash"); assert.equal(A(ps).atk, B(ps).atk); enviar(ps, "1", 1, ps.log); assert.ok(ps.j["1"].equipe[0].atk > 200, "restaura ao sair"); ok("Power Split divide Atq e Atq Esp (e volta ao sair)");
  const gs = sala(pk("Gs", ["Normal"], null, ["guard-split"], {spe: 200, def: 300}), pk("F", ["Normal"], null, ["splash"], {def: 50})); go(gs, "guard-split", "splash"); assert.equal(A(gs).def, B(gs).def); ok("Guard Split divide as defesas");
  const sp = sala(pk("Sp", ["Normal"], null, ["speed-swap"], {spe: 400}), pk("F", ["Normal"], null, ["splash"], {spe: 20})); const [x, y] = [A(sp).spe, B(sp).spe]; go(sp, "speed-swap", "splash"); assert.equal(A(sp).spe, y); assert.equal(B(sp).spe, x); ok("Speed Swap troca as Velocidades");
  const pw = sala(pk("Pw", ["Normal"], null, ["power-shift"], {spe: 200, atk: 300, def: 50}), pk("F", ["Normal"], null, ["splash"])); const a0 = A(pw).atk, d0 = A(pw).def; go(pw, "power-shift", "splash"); assert.equal(A(pw).atk, d0); assert.equal(A(pw).def, a0); ok("Power Shift troca Atq e Def");
  g("will-o-wisp", {cat: "status", acc: 85}); const pc = sala(pk("Pc", ["Normal"], null, ["psycho-shift"], {spe: 200}), pk("F", ["Normal"], null, ["splash"])); A(pc).cond = "veneno"; go(pc, "psycho-shift", "splash"); assert.equal(A(pc).cond, null); assert.equal(B(pc).cond, "veneno"); ok("Psycho Shift passa a condição ao alvo");
  const ho = sala(pk("Ho", ["Normal"], null, ["howl"], {spe: 200}), pk("F", ["Normal"], null, ["splash"])); go(ho, "howl", "splash"); assert.equal(A(ho).est.atk, 1); ok("Howl: +1 de Atq (sozinho)");
  const ld = sala(pk("Ld", ["Normal"], null, ["life-dew"], {spe: 200, hp: 400}), pk("F", ["Normal"], null, ["splash"])); A(ld).hpAtual = 100; go(ld, "life-dew", "splash"); assert.equal(A(ld).hpAtual, 100 + Math.floor(A(ld).hp / 4)); ok("Life Dew cura 1/4 do HP");
  const qg = sala(pk("Q", ["Normal"], null, ["quick-guard"], {spe: 50, hp: 9999}), pk("F", ["Normal"], null, ["quick-attack"], {spe: 200})); go(qg, "quick-guard", "quick-attack"); assert.match(log(qg), /Quick Guard/); assert.equal(A(qg).hpAtual, A(qg).hp); ok("Quick Guard bloqueia golpes de prioridade");
  const mf = sala(pk("Mf", ["Electric"], "plus", ["magnetic-flux"], {spe: 200}), pk("F", ["Normal"], null, ["splash"])); go(mf, "magnetic-flux", "splash"); assert.equal(A(mf).est.def, 1); ok("Magnetic Flux: +1 Def/DefEsp para quem tem Plus ou Minus");
}

// ================= os 92 do relatório: quais ficaram suportados e se algum quebra a batalha =================
const STATUS = new Set(["laser-focus", "speed-swap", "healing-wish", "power-split", "psycho-shift", "howl", "life-dew", "quick-guard", "magnetic-flux", "sleep-talk", "imprison", "snatch", "metronome", "mimic", "nature-power", "magic-coat", "mirror-move", "copycat", "trick", "recycle", "corrosive-gas",
  "attract", "captivate", "skill-swap", "role-play", "worry-seed", "soak", "gastro-acid", "entrainment", "reflect-type", "telekinesis", "magnet-rise", "victory-dance", "shelter", "power-shift", "wonder-room", "magic-room", "water-sport", "gravity", "embargo", "heal-block", "odor-sleuth",
  "switcheroo", "lunar-dance", "guard-split", "foresight", "mud-sport", "simple-beam", "transform"]);
const DANO = ["snore", "tera-blast", "uproar", "hidden-power", "stomping-tantrum", "bide", "echoed-voice", "rollout", "triple-axel", "pursuit", "ice-ball", "fury-cutter", "terrain-pulse", "beat-up", "last-respects", "pollen-puff", "return", "frustration", "grass-knot", "reversal", "gyro-ball", "low-kick", "electro-ball", "flail", "heavy-slam", "hard-press", "heat-crash", "psywave",
  "thief", "fling", "covet", "natural-gift", "pluck", "incinerate", "fire-pledge", "grass-pledge", "throat-chop", "triple-kick", "bug-bite", "water-pledge", "raging-bull"];
const SEM_SUPORTE = ["helping-hand", "ally-switch", "after-you", "coaching", "quash", "heal-pulse", "aromatic-mist", "wide-guard", "rage-powder", "dragon-cheer", "spite", "grudge"]; // precisam de aliado (dupla) ou de PP
const TODOS = [...STATUS, ...DANO];
for (const id of TODOS) { const d = converterGolpe(api(id, STATUS.has(id) ? {cat: "status", target: ["life-dew", "howl", "magnet-rise"].includes(id) ? "user" : "selected-pokemon"} : {power: ["bide", "beat-up", "psywave", "fling", "natural-gift"].includes(id) ? null : 60, cat: id === "psywave" ? "special" : "physical"}));
  assert.ok(d.suportado, `${id} deveria estar suportado: ${d.motivo}`); DOC[id] = d; }
for (const id of SEM_SUPORTE) { const d = converterGolpe(api(id, {cat: "status"})); assert.equal(d.suportado, false, id); assert.ok(/dupla|aliados|PP/.test(d.motivo), id + ": " + d.motivo); }
ok(`${TODOS.length} golpes suportados pelo conversor; ${SEM_SUPORTE.length} continuam fora (aliados em batalha dupla ou PP) com o motivo explicado`);
{
  Object.assign(DOC["swords-dance"], {}); const habs = [null, "blaze", "oblivious", "sticky-hold", "magic-bounce", "klutz", "unnerve", "trace", "intimidate", "wonder-guard", "insomnia", "plus", "harvest"];
  const itens = [null, null, item("leftovers"), item("sitrus-berry"), item("oran-berry"), item("choice-scarf"), item("flame-orb"), item("iron-ball"), item("occa-berry"), item("light-ball")];
  const alea = a => a[Math.floor(Math.random() * a.length)];
  let rodadas = 0;
  for (const id of TODOS) for (let n = 0; n < 25; n++) {
    const mk = () => [0, 1, 2].map(() => pk(alea(["Ash", "Misty", "Brock", "Gary"]), [alea(["Normal", "Fire", "Water", "Ghost", "Ground", "Flying", "Steel"])], alea(habs), [id, "tackle", "splash", alea(TODOS)].filter((x, i, a) => a.indexOf(x) === i), {item: alea(itens), peso: alea([null, 50, 900, 3000]), spe: 30 + Math.floor(Math.random() * 200), ivs: Math.random() < .5 ? null : {hp: 31, atk: 30, def: 31, spa: 31, spd: 30, spe: 31}}));
    const t = {fase: "batalha", rodada: 1, log: [], vencedor: null, escolhas: {"1": null, "2": null}, campo: Math.random() < .3 ? {terreno: {t: alea(["eletrico", "grama", "nevoa", "psiquico"]), n: 4}} : {}, j: {"1": {equipe: mk(), ativo: 0}, "2": {equipe: mk(), ativo: 0}}};
    if (Math.random() < .3) for (const k of ["1", "2"]) ativoDe(t.j[k]).cond = alea(["sono", "veneno", "paralisia", "queimadura"]), ativoDe(t.j[k]).sonoRest = 2;
    iniciarBatalha(t, t.log);
    for (let r = 0; r < 25 && t.fase !== "fim"; r++) {
      for (const k of ["1", "2"]) { const J = t.j[k]; if (ativoDe(J).hpAtual <= 0) { const i = J.equipe.findIndex(q => q.hpAtual > 0); if (i >= 0) enviar(t, k, i, t.log); } }
      if (t.j["1"].equipe.every(q => q.hpAtual <= 0) || t.j["2"].equipe.every(q => q.hpAtual <= 0)) break;
      const esc = k => { const P = ativoDe(t.j[k]); if (Math.random() < .08 && t.j[k].equipe.some((q, i) => i !== t.j[k].ativo && q.hpAtual > 0)) return {tipo: "troca", idx: t.j[k].equipe.findIndex((q, i) => i !== t.j[k].ativo && q.hpAtual > 0)}; return {tipo: "golpe", idx: Math.random() < .5 ? 0 : Math.floor(Math.random() * P.mv.length)}; };
      t.escolhas = {"1": esc("1"), "2": esc("2")}; resolverRodada(t); rodadas++;
      for (const k of ["1", "2"]) for (const q of t.j[k].equipe) { assert.ok(Number.isFinite(q.atk) && Number.isFinite(q.def) && Number.isFinite(q.spe) && q.hpAtual >= 0 && q.hpAtual <= q.hp, `${id}: valores inválidos em ${q.nome}`); assert.ok(q.tipos.length >= 1 && q.mv.length >= 1, id + ": tipos/golpes"); }
    }
  }
  ok(`simulação: ${TODOS.length} golpes × 25 batalhas aleatórias (${rodadas} rodadas) sem quebrar`);
}
{
  const rb = tipos => { const t = sala(pk("Tauros", tipos, null, ["raging-bull"], {spe: 200}), pk("F", ["Grass"], null, ["splash"], {hp: 9999})); go(t, "raging-bull", "splash"); return log(t); };
  assert.match(rb(["Fighting", "Fire"]), /Super efetivo/, "Blaze Breed bate como Fire"); assert.doesNotMatch(rb(["Fighting"]), /Super efetivo/, "Combat Breed bate como Fighting");
  const tela = sala(pk("Tauros", ["Fighting"], null, ["raging-bull"], {spe: 200}), pk("F", ["Normal"], null, ["splash"], {hp: 9999})); tela.j["2"].lado.reflect = 4; go(tela, "raging-bull", "splash"); assert.equal(tela.j["2"].lado.reflect, 0);
  ok("Raging Bull: o tipo vem da raça (Fire/Water/Fighting) e quebra as telas");
}
console.log("\nTUDO CERTO (etapa 3)");
