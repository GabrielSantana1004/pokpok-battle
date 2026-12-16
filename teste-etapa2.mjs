// Etapa 2: habilidades que não tinham efeito (Gorilla Tactics, Surge Surfer, Screen Cleaner, Mimicry, Cud Chew) e as duas que só valem em dupla. node teste-etapa2.mjs
import assert from "node:assert/strict";
import { copiaPokemon, resolverRodada, ativoDe, enviar, iniciarBatalha, travaDeGolpe } from "./motor.js";
import { estadoHabilidade, multStat } from "./habilidades.js";
const ok = t => console.log("ok - " + t);
const E = (t, o) => ({t, ...o});
const G = {
  tackle: {id: "tackle", nome: "Tackle", tipo: "Normal", cat: "fisico", poder: 40, precisao: 100},
  strong: {id: "strong", nome: "Strong", tipo: "Normal", cat: "fisico", poder: 80, precisao: 100},
  ember: {id: "ember", nome: "Ember", tipo: "Fire", cat: "especial", poder: 40, precisao: 100},
  splash: {id: "splash", nome: "Splash", tipo: "Normal", cat: "status", poder: null, precisao: null, efeitos: []},
  eterreno: {id: "electric-terrain", nome: "Electric Terrain", tipo: "Electric", cat: "status", poder: null, precisao: null, efeitos: [E("terreno", {terreno: "eletrico", turnos: 5, alvo: "campo"})]},
  reflect: {id: "reflect", nome: "Reflect", tipo: "Psychic", cat: "status", poder: null, precisao: null, efeitos: [E("tela", {tela: "reflect", turnos: 5, alvo: "self"})]},
};
const mapa = Object.fromEntries(Object.values(G).map(g => [g.nome, {prioridade: 0, efeitos: [], ...g, suportado: true, versao: 2}]));
const pk = (nome, tipos, hab, mvs, o = {}) => copiaPokemon({id: nome, nome, tipos, hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 80, nivel: 50, megas: [],
  habilidade: hab ? {id: hab, nome: hab} : null, mv: mvs.map(n => ({nome: G[n].nome, tipo: G[n].tipo, cat: G[n].cat, poder: G[n].poder, precisao: G[n].precisao})), ...o}, mapa);
const sala = (a, b) => { const s = {fase: "batalha", rodada: 1, log: [], vencedor: null, escolhas: {"1": null, "2": null}, campo: {},
  j: {"1": {equipe: [a, pk("res1", ["Normal"], null, ["tackle"])], ativo: 0}, "2": {equipe: [b, pk("res2", ["Normal"], null, ["tackle"])], ativo: 0}}}; iniciarBatalha(s, s.log); return s; };
const A = s => ativoDe(s.j["1"]), B = s => ativoDe(s.j["2"]);
const mv = (P, id) => P.mv.findIndex(m => m.id === id);
const go = (s, g1, g2) => { s.escolhas = {"1": {tipo: "golpe", idx: mv(A(s), g1)}, "2": {tipo: "golpe", idx: mv(B(s), g2)}}; return resolverRodada(s); };

// ---- estado das habilidades
for (const id of ["gorilla-tactics", "surge-surfer", "screen-cleaner", "mimicry", "cud-chew"]) assert.equal(estadoHabilidade(id).estado, "ok", id);
for (const id of ["curious-medicine", "power-of-alchemy"]) assert.equal(estadoHabilidade(id).estado, "dupla", id);
ok("5 habilidades com efeito; Curious Medicine e Power of Alchemy marcadas como só de batalha dupla");

// ---- Gorilla Tactics
{
  assert.equal(multStat({habilidade: {id: "gorilla-tactics"}}, "atk"), 1.5); assert.equal(multStat({habilidade: {id: "gorilla-tactics"}}, "spa"), 1);
  const dano = (hab, n = 300) => { let t = 0; for (let i = 0; i < n; i++) { const s = sala(pk("A", ["Fire"], hab, ["strong", "ember"], {spe: 200}), pk("B", ["Normal"], null, ["splash"], {hp: 9999, def: 100})); go(s, "strong", "splash"); t += B(s).hp - B(s).hpAtual; } return t / n; };
  const r = dano("gorilla-tactics") / dano(null); assert.ok(r > 1.4 && r < 1.6, "dano ×1,5: " + r.toFixed(3));
  const s = sala(pk("Gorila", ["Fire"], "gorilla-tactics", ["strong", "ember"]), pk("Foe", ["Normal"], null, ["splash"], {hp: 9999}));
  go(s, "strong", "splash"); assert.equal(A(s).vol.escolha, 0); assert.ok(travaDeGolpe(A(s)));
  const antes = B(s).hpAtual; go(s, "ember", "splash"); // tenta Ember: o motor repete o primeiro golpe (Strong, Normal)
  assert.ok(s.log.slice(-8).some(l => l.includes("usou Strong")) && !s.log.slice(-8).some(l => l.includes("usou Ember")), "continua usando o primeiro golpe"); assert.ok(B(s).hpAtual < antes);
  enviar(s, "1", 1, s.log); enviar(s, "1", 0, s.log); assert.equal(A(s).vol.escolha, undefined, "trocar de Pokémon solta a trava");
  go(s, "ember", "splash"); assert.equal(A(s).vol.escolha, 1);
  ok("Gorilla Tactics: Atq ×1,5 e preso ao primeiro golpe até trocar de Pokémon");
}

// ---- Surge Surfer
{
  assert.equal(multStat({habilidade: {id: "surge-surfer"}}, "spe", {terreno: "eletrico"}), 2); assert.equal(multStat({habilidade: {id: "surge-surfer"}}, "spe", {terreno: "grama"}), 1);
  const ordem = hab => { const s = sala(pk("Raichu", ["Electric"], hab, ["tackle"], {spe: 80}), pk("Rapido", ["Normal"], null, ["tackle"], {spe: 120})); s.campo.terreno = {t: "eletrico", n: 5}; go(s, "tackle", "tackle");
    return s.log.filter(l => l.includes("usou Tackle")).map(l => l.split(" ")[0])[0]; };
  assert.equal(ordem(null), "Rapido"); assert.equal(ordem("surge-surfer"), "Raichu");
  ok("Surge Surfer: dobra a Velocidade no Terreno Elétrico e passa na frente de quem era mais rápido");
}

// ---- Screen Cleaner
{
  const s = sala(pk("Tank", ["Normal"], null, ["tackle"]), pk("Foe", ["Normal"], null, ["tackle"])); s.j["1"].lado.reflect = 4; s.j["1"].lado.veu = 3; s.j["2"].lado.luz = 5; s.j["2"].lado.reflect = 2; s.j["1"].lado.rocha = true;
  s.j["1"].equipe[1] = pk("Mr Mime", ["Ice", "Psychic"], "screen-cleaner", ["tackle"]); enviar(s, "1", 1, s.log);
  assert.deepEqual([s.j["1"].lado.reflect, s.j["1"].lado.veu, s.j["2"].lado.luz, s.j["2"].lado.reflect], [0, 0, 0, 0]); assert.equal(s.j["1"].lado.rocha, true, "não mexe em armadilhas");
  assert.ok(s.log.some(l => l.includes("Screen Cleaner")));
  ok("Screen Cleaner: ao entrar derruba Reflect, Light Screen e Aurora Veil dos dois lados");
}

// ---- Mimicry
{
  const s = sala(pk("Stunfisk", ["Ground", "Steel"], "mimicry", ["splash"]), pk("Foe", ["Normal"], null, ["eterreno", "splash"])), P = A(s);
  assert.deepEqual(P.tipos, ["Ground", "Steel"]); go(s, "splash", "electric-terrain");
  assert.deepEqual(P.tipos, ["Electric"], "o terreno criado pelo adversário muda o tipo"); assert.ok(s.log.some(l => l.includes("Mimicry")));
  s.campo.terreno.n = 1; go(s, "splash", "splash"); assert.equal(s.campo.terreno, null); assert.deepEqual(P.tipos, ["Ground", "Steel"], "terreno acabou: tipo original");
  go(s, "splash", "electric-terrain"); assert.deepEqual(P.tipos, ["Electric"]); enviar(s, "1", 1, s.log); assert.deepEqual(P.tipos, ["Ground", "Steel"], "sair de campo devolve o tipo");
  ok("Mimicry: o tipo vira o do terreno e volta ao original quando ele acaba ou ao sair");
  const t = sala(pk("Foe", ["Normal"], null, ["splash"]), pk("Stunfisk", ["Ground", "Steel"], "mimicry", ["splash"])); t.campo.terreno = {t: "grama", n: 5};
  enviar(t, "2", 1, t.log); enviar(t, "2", 0, t.log); assert.deepEqual(B(t).tipos, ["Grass"], "entra em campo já no tipo do terreno"); ok("Mimicry: ao entrar com terreno ativo já assume o tipo");
}

// ---- Cud Chew
{
  const sitrus = {id: "sitrus-berry", nome: "Sitrus Berry"}, tauros = () => pk("Tauros", ["Normal"], "cud-chew", ["splash"], {item: sitrus, hp: 200});
  const s = sala(tauros(), pk("Foe", ["Normal"], null, ["splash"])), P = A(s);
  P.hpAtual = Math.floor(P.hp * 0.4); const h0 = P.hpAtual;
  go(s, "splash", "splash"); // come a baga (+1/4 do HP) logo depois do golpe
  const h1 = P.hpAtual; assert.ok(h1 > h0 && P.item === null && P.mastiga, "comeu a baga: " + h0 + " → " + h1);
  P.hpAtual = Math.floor(P.hp * 0.5); const h2 = P.hpAtual; go(s, "splash", "splash"); // fim do turno seguinte: mastiga de novo
  assert.ok(P.hpAtual === h2 + Math.floor(P.hp / 4) || P.hpAtual === P.hp, "mastigou de novo: " + h2 + " → " + P.hpAtual); assert.ok(s.log.some(l => l.includes("Cud Chew")));
  assert.equal(P.mastiga, undefined); const n3 = s.log.filter(l => l.includes("Cud Chew")).length; P.hpAtual -= 10; go(s, "splash", "splash"); go(s, "splash", "splash"); assert.equal(s.log.filter(l => l.includes("Cud Chew")).length, n3, "só mastiga uma vez");
  ok("Cud Chew: a baga volta a fazer efeito no fim do turno seguinte, uma vez só");
  const t = sala(tauros(), pk("Foe", ["Normal"], null, ["splash"])); A(t).hpAtual = Math.floor(A(t).hp * 0.4); go(t, "splash", "splash"); enviar(t, "1", 1, t.log); assert.equal(t.j["1"].equipe[0].mastiga, undefined); ok("trocar de Pokémon cancela o Cud Chew");
}

// ---- simulação: nada quebra
for (let i = 0; i < 300; i++) {
  const mk = () => [pk("Gorila", ["Fire"], "gorilla-tactics", ["strong", "ember"]), pk("Raichu", ["Electric"], "surge-surfer", ["tackle", "eterreno"]), pk("Mime", ["Ice"], "screen-cleaner", ["tackle", "reflect"]),
    pk("Stunfisk", ["Ground"], "mimicry", ["eterreno", "tackle"]), pk("Tauros", ["Normal"], "cud-chew", ["tackle", "splash"], {item: {id: "sitrus-berry", nome: "Sitrus Berry"}})].sort(() => Math.random() - 0.5);
  const s = {fase: "batalha", rodada: 1, log: [], vencedor: null, escolhas: {"1": null, "2": null}, campo: {}, j: {"1": {equipe: mk(), ativo: 0}, "2": {equipe: mk(), ativo: 0}}}; iniciarBatalha(s, s.log);
  for (let r = 0; r < 60 && s.fase !== "fim"; r++) {
    for (const k of ["1", "2"]) { const J = s.j[k]; if (ativoDe(J).hpAtual <= 0) { const n = J.equipe.findIndex(q => q.hpAtual > 0); if (n >= 0) enviar(s, k, n, s.log); } }
    if (s.j["1"].equipe.every(q => q.hpAtual <= 0) || s.j["2"].equipe.every(q => q.hpAtual <= 0)) break;
    const esc = k => ({tipo: "golpe", idx: Math.floor(Math.random() * ativoDe(s.j[k]).mv.length)}); s.escolhas = {"1": esc("1"), "2": esc("2")}; resolverRodada(s);
    for (const k of ["1", "2"]) for (const q of s.j[k].equipe) { assert.ok(Number.isFinite(q.atk) && q.hpAtual >= 0 && q.hpAtual <= q.hp && q.tipos.length >= 1); }
  }
}
ok("300 batalhas aleatórias com as cinco habilidades novas sem quebrar");
