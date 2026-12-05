// Wonder Guard (Shedinja) e Rage Fist (Annihilape): rode com  node teste-shedinja-ragefist.mjs
// Valores oficiais: Rage Fist = Ghost, físico, poder 50, precisão 100, +50 de poder por golpe de dano direto levado, máximo 350 (6 golpes);
// o contador não zera ao trocar nem ao desmaiar; golpe que o substituto absorve não conta. Wonder Guard = imune a golpes de dano que não sejam super efetivos.
import assert from "node:assert/strict";
import { copiaPokemon, resolverRodada, ativoDe, iniciarBatalha } from "./motor.js";
import { statsFinais } from "./regras.js";
import { converterGolpe } from "./conversor.js";
import { danoEsperado } from "./botia.js";
import { multTipo } from "./common.js";

const E = (t, o) => ({t, ...o});
const TIPOS = ["Normal", "Fire", "Water", "Electric", "Grass", "Ice", "Fighting", "Poison", "Ground", "Flying", "Psychic", "Bug", "Rock", "Ghost", "Dragon", "Dark", "Steel", "Fairy"];
const G = {
  splash: {id: "splash", nome: "Splash", tipo: "Normal", cat: "status", poder: null, precisao: null, efeitos: []},
  tackle: {id: "tackle", nome: "Tackle", tipo: "Normal", cat: "fisico", poder: 40, precisao: 100},
  surf: {id: "surf", nome: "Surf", tipo: "Water", cat: "especial", poder: 90, precisao: 100},
  wisp: {id: "will-o-wisp", nome: "Will-O-Wisp", tipo: "Fire", cat: "status", poder: null, precisao: 100, efeitos: [E("condicao", {condicao: "queimadura", alvo: "alvo"})]},
  toxic: {id: "toxic", nome: "Toxic", tipo: "Poison", cat: "status", poder: null, precisao: 100, efeitos: [E("condicao", {condicao: "veneno-grave", alvo: "alvo"})]},
  sand: {id: "sandstorm", nome: "Sandstorm", tipo: "Rock", cat: "status", poder: null, precisao: null, efeitos: [E("clima", {clima: "areia", alvo: "campo"})]},
  stealth: {id: "stealth-rock", nome: "Stealth Rock", tipo: "Rock", cat: "status", poder: null, precisao: null, efeitos: [E("armadilha", {a: "rocha"})]},
  nightshade: {id: "night-shade", nome: "Night Shade", tipo: "Ghost", cat: "especial", poder: null, precisao: 100, efeitos: [E("danofixo", {nivel: true})]},
  dragonrage: {id: "dragon-rage", nome: "Dragon Rage", tipo: "Dragon", cat: "especial", poder: null, precisao: 100, efeitos: [E("danofixo", {valor: 40})]},
  fissure: {id: "fissure", nome: "Fissure", tipo: "Ground", cat: "fisico", poder: null, precisao: 100, efeitos: [E("danofixo", {ohko: true})]},
  sunsteel: {id: "sunsteel-strike", nome: "Sunsteel Strike", tipo: "Steel", cat: "fisico", poder: 100, precisao: 100},
  substitute: {id: "substitute", nome: "Substitute", tipo: "Normal", cat: "status", poder: null, precisao: null, efeitos: [E("volatil", {v: "substituto", alvo: "self"})]},
  belly: {id: "belly-drum", nome: "Belly Drum", tipo: "Normal", cat: "status", poder: null, precisao: null, efeitos: [E("belly", {})]},
  fury: {id: "fury-swipes", nome: "Fury Swipes", tipo: "Normal", cat: "fisico", poder: 18, precisao: 100, efeitos: [E("multi", {min: 3, max: 3})]},
  recoil: {id: "double-edge", nome: "Double-Edge", tipo: "Normal", cat: "fisico", poder: 120, precisao: 100, efeitos: [E("recuo", {fracao: 0.33, base: "dano"})]},
};
for (const t of TIPOS) G["tipo" + t] = {id: "move-" + t.toLowerCase(), nome: "Golpe " + t, tipo: t, cat: "fisico", poder: 80, precisao: 100};
// Rage Fist: a ficha vem do conversor, exatamente como "Sincronizar golpes" faria a partir da PokéAPI
const api = {name: "rage-fist", names: [{language: {name: "en"}, name: "Rage Fist"}], type: {name: "ghost"}, damage_class: {name: "physical"}, power: 50, accuracy: 100, priority: 0,
  target: {name: "selected-pokemon"}, stat_changes: [], meta: {ailment: {name: "none"}, category: {name: "damage"}, min_hits: null, max_hits: null, min_turns: null, max_turns: null, drain: 0, healing: 0, crit_rate: 0, ailment_chance: 0, flinch_chance: 0, stat_chance: 0}};
const DOC_RAGE = converterGolpe(api);
const mapa = Object.fromEntries(Object.values(G).map(g => [g.nome, {prioridade: 0, efeitos: [], ...g, suportado: true, versao: 2}]));
mapa["Rage Fist"] = DOC_RAGE;
const defMv = n => n === "Rage Fist" ? {nome: "Rage Fist", tipo: "Ghost", cat: "fisico", poder: 50, precisao: 100} : {nome: G[n].nome, tipo: G[n].tipo, cat: G[n].cat, poder: G[n].poder, precisao: G[n].precisao};
const nomeMv = k => k === "rage" ? "Rage Fist" : k;
const pk = (nome, tipos, hab, mvs, o = {}) => copiaPokemon({id: nome, nome, tipos, hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 80, nivel: 50, megas: [], habilidade: hab ? {id: hab, nome: hab} : null,
  mv: mvs.map(k => defMv(k === "rage" ? "Rage Fist" : k)), ...o}, mapa);
const shedinja = (mvs = ["splash"], o = {}) => pk("Shedinja", ["Bug", "Ghost"], "wonder-guard", mvs, {hp: 1, atk: 90, def: 45, spa: 30, spd: 30, spe: 40, ...o});
const sala = (a, b, extra = {}) => { const s = {fase: "batalha", rodada: 1, log: [], vencedor: null, escolhas: {"1": null, "2": null}, campo: {}, ...extra,
  j: {"1": {equipe: [a, pk("res1", ["Normal"], null, ["tackle"])], ativo: 0}, "2": {equipe: [b, pk("res2", ["Normal"], null, ["tackle"])], ativo: 0}}}; iniciarBatalha(s, s.log); return s; };
const A = s => ativoDe(s.j["1"]), B = s => ativoDe(s.j["2"]);
const idx = (P, nome) => P.mv.findIndex(m => m.nome === nome);
const go = (s, g1, g2) => { s.escolhas = {"1": g1 == null ? {tipo: "golpe", idx: 0} : {tipo: "golpe", idx: idx(A(s), nomeMv(g1) === g1 && g1 !== "rage" ? G[g1].nome : "Rage Fist")}, "2": g2 == null ? {tipo: "golpe", idx: 0} : {tipo: "golpe", idx: idx(B(s), g2 === "rage" ? "Rage Fist" : G[g2].nome)}}; return resolverRodada(s); };
const fixo = (v, f) => { const o = Math.random; Math.random = () => v; try { return f(); } finally { Math.random = o; } }; // 0,5 = dados 4+4, sem crítico
const dano = (s, k) => ativoDe(s.j[k]).hp - ativoDe(s.j[k]).hpAtual;
const log = s => s.log.join("\n");
let n = 0; const t = (nome, f) => { f(); n++; console.log("ok - " + nome); };

// ---------------- Shedinja ----------------
t("Shedinja tem 1 de HP em qualquer nível", () => {
  for (const nivel of [1, 5, 50, 100]) assert.equal(statsFinais({hp: 1, atk: 90, def: 45, spa: 30, spd: 30, spe: 40, ivs: {hp: 31}}, {nivel, iv: 31, ev: 85, stab: 1.5, critico: 1.5}).hp, 1);
  const s = shedinja(); assert.equal(s.hp, 1); assert.equal(s.hpAtual, 1);
});
t("Shedinja recebe a Wonder Guard mesmo se o catálogo não trouxer a habilidade", () => {
  const p = copiaPokemon({id: "x", nome: "Shedinja", tipos: ["Bug", "Ghost"], hp: 1, atk: 90, def: 45, spa: 30, spd: 30, spe: 40, nivel: 50, megas: [], mv: [defMv("tackle")]}, mapa);
  assert.equal(p.habilidade?.id, "wonder-guard");
  const q = copiaPokemon({id: "y", nome: "Pikachu", tipos: ["Electric"], hp: 35, atk: 55, def: 40, spa: 50, spd: 50, spe: 90, nivel: 50, megas: [], mv: [defMv("tackle")]}, mapa); assert.equal(q.habilidade, null);
});
t("Wonder Guard: contra Bug/Ghost só Fire, Flying, Rock, Ghost e Dark acertam (os 18 tipos)", () => {
  const supers = [];
  for (const tp of TIPOS) {
    const s = sala(pk("A", ["Normal"], null, ["tipo" + tp], {spe: 200}), shedinja()); // o atacante é mais rápido: ataca primeiro
    fixo(0.5, () => go(s, "tipo" + tp, "splash"));
    const acertou = B(s).hpAtual === 0;
    if (acertou) supers.push(tp);
    const esperado = multTipo(tp, "Bug") * multTipo(tp, "Ghost") > 1;
    assert.equal(acertou, esperado, `${tp}: acertou=${acertou}, super efetivo=${esperado}`);
    if (!acertou && multTipo(tp, "Bug") * multTipo(tp, "Ghost") > 0) assert.match(log(s), /Wonder Guard/);
  }
  assert.deepEqual(supers.sort(), ["Dark", "Fire", "Flying", "Ghost", "Rock"]);
});
t("Wonder Guard não protege de golpes de status nem de dano indireto", () => {
  for (const [g, cond] of [["wisp", "queimadura"], ["toxic", "veneno-grave"]]) {
    const s = sala(pk("A", ["Normal"], null, [g], {spe: 200}), shedinja());
    fixo(0.5, () => go(s, g, "splash")); assert.equal(B(s).hpAtual, 0, g + " derruba pelo dano da condição no fim da rodada"); assert.equal(B(s).cond, cond);
  }
  const s = sala(pk("A", ["Normal"], null, ["sand"], {spe: 200}), shedinja()); fixo(0.5, () => go(s, "sand", "splash")); assert.equal(B(s).hpAtual, 0, "tempestade de areia");
  const r = sala(pk("A", ["Normal"], null, ["stealth", "tackle"], {spe: 200}), shedinja());
  fixo(0.5, () => go(r, "stealth", "splash"));
  r.j["2"].equipe[1].hpAtual = 0; // só o Shedinja de pé: ao voltar de uma troca ele pisaria nas pedras; aqui basta conferir que as pedras ficam do lado dele
  assert.ok(r.j["2"].lado.rocha);
});
t("Wonder Guard vale para dano fixo pelo tipo do golpe (Night Shade passa, Dragon Rage e Fissure não)", () => {
  let s = sala(pk("A", ["Normal"], null, ["nightshade"], {spe: 200}), shedinja()); fixo(0.5, () => go(s, "nightshade", "splash")); assert.equal(B(s).hpAtual, 0, "Ghost é super efetivo");
  s = sala(pk("A", ["Normal"], null, ["dragonrage"], {spe: 200}), shedinja()); fixo(0.5, () => go(s, "dragonrage", "splash")); assert.equal(B(s).hpAtual, 1); assert.match(log(s), /Wonder Guard/);
  s = sala(pk("A", ["Normal"], null, ["fissure"], {spe: 200}), shedinja()); fixo(0.5, () => go(s, "fissure", "splash")); assert.equal(B(s).hpAtual, 1, "OHKO não super efetivo também é bloqueado");
});
t("Mold Breaker e golpes que ignoram habilidade (Sunsteel Strike, Photon Geyser...) atravessam a Wonder Guard", () => {
  let s = sala(pk("A", ["Normal"], "mold-breaker", ["surf"], {spe: 200}), shedinja()); fixo(0.5, () => go(s, "surf", "splash")); assert.equal(B(s).hpAtual, 0, "Surf é neutro: só passa com Mold Breaker");
  s = sala(pk("A", ["Normal"], null, ["surf"], {spe: 200}), shedinja()); fixo(0.5, () => go(s, "surf", "splash")); assert.equal(B(s).hpAtual, 1);
  s = sala(pk("A", ["Normal"], null, ["sunsteel"], {spe: 200}), shedinja()); fixo(0.5, () => go(s, "sunsteel", "splash")); assert.equal(B(s).hpAtual, 0, "Sunsteel Strike ignora a habilidade");
});
t("HP 1: Substitute e Belly Drum falham (não saem de graça) e o recuo derruba", () => {
  let s = sala(shedinja(["substitute"]), pk("B", ["Normal"], null, ["splash"])); go(s, "substitute", "splash"); assert.ok(!A(s).vol.subst, "sem substituto"); assert.match(log(s), /falhou/);
  s = sala(shedinja(["belly"]), pk("B", ["Normal"], null, ["splash"])); go(s, "belly", "splash"); assert.equal(A(s).est.atk, 0, "Belly Drum não funciona"); assert.match(log(s), /falhou/);
  s = sala(shedinja(["recoil"], {spe: 200}), pk("B", ["Dark"], null, ["splash"])); fixo(0.5, () => go(s, "recoil", "splash")); assert.equal(A(s).hpAtual, 0, "recuo de 1 de HP mínimo derruba o Shedinja");
});
t("Reviver em um Shedinja derrotado devolve 1 de HP (antes curava 0 e ele seguia derrotado)", () => {
  const s = sala(pk("A", ["Normal"], null, ["tackle"]), pk("B", ["Normal"], null, ["splash"])); const sh = shedinja(); sh.hpAtual = 0; s.j["1"].equipe[1] = sh;
  s.escolhas = {"1": {tipo: "reviver", idx: 1}, "2": {tipo: "golpe", idx: 0}}; resolverRodada(s); assert.equal(s.j["1"].equipe[1].hpAtual, 1);
});
t("IA do bot: não gasta turno com golpe que a Wonder Guard bloqueia", () => {
  const a = pk("A", ["Normal"], null, ["tackle"]), shed = shedinja();
  const surf = a.mv.find(m => m.id === "surf") || copiaPokemon({id: "q", nome: "Q", tipos: ["Water"], hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 80, nivel: 50, megas: [], mv: [defMv("surf"), defMv("tipoFire"), defMv("tipoGhost")]}, mapa).mv;
  const [mSurf, mFire, mGhost] = surf;
  assert.equal(danoEsperado(a, shed, mSurf), 0, "neutro: 0"); assert.ok(danoEsperado(a, shed, mFire) > 0, "super efetivo: > 0"); assert.ok(danoEsperado(a, shed, mGhost) > 0);
  assert.ok(danoEsperado({...a, habilidade: {id: "mold-breaker"}}, shed, mSurf) > 0, "Mold Breaker ignora");
});

// ---------------- Rage Fist ----------------
t("Rage Fist: o conversor aceita o golpe com os valores oficiais", () => {
  assert.equal(DOC_RAGE.suportado, true); assert.equal(DOC_RAGE.tipo, "Ghost"); assert.equal(DOC_RAGE.cat, "fisico"); assert.equal(DOC_RAGE.poder, 50); assert.equal(DOC_RAGE.precisao, 100); assert.equal(DOC_RAGE.prioridade, 0);
  assert.deepEqual(DOC_RAGE.efeitos.find(e => e.t === "poderPorGolpes"), {t: "poderPorGolpes", base: 50, por: 50, max: 6});
});
const annihilape = (mvs = ["rage"], hab = null, o = {}) => pk("Annihilape", ["Fighting", "Ghost"], hab, mvs, {hp: 110, atk: 115, def: 80, spa: 50, spd: 90, spe: 90, ...o});
const alvoRobusto = () => pk("Alvo", ["Normal"], null, ["splash"], {hp: 400, def: 100, spd: 100}); // Normal: leva Ghost normalmente? Normal é imune a Ghost! veja abaixo
const alvoNeutro = () => pk("Alvo", ["Dark"], null, ["splash"], {hp: 4000, def: 100, spd: 100}); // Dark leva Ghost em dobro; usamos Water (neutro) para medir
const danoRage = n => fixo(0.5, () => { const s = sala(annihilape(["rage"], null, {spe: 200}), pk("Alvo", ["Water"], null, ["splash"], {hp: 4000, def: 100})); A(s).golpesRecebidos = n; go(s, "rage", "splash"); return dano(s, "2"); });
t("Rage Fist: poder 50 + 50 por golpe recebido, no máximo 350", () => {
  const d = [0, 1, 2, 3, 4, 5, 6, 9, 50].map(danoRage);
  d.slice(0, 7).forEach((x, i) => { if (i) assert.ok(x > d[i - 1], `mais golpes, mais dano (${i})`); });
  assert.equal(d[7], d[6], "9 golpes = 6 golpes (limite de 350)"); assert.equal(d[8], d[6]);
  for (const i of [1, 3, 6]) { const r = d[i] / d[0], esperado = (50 + 50 * i) / 50; assert.ok(Math.abs(r / esperado - 1) < 0.08, `${i} golpes: x${r.toFixed(2)} vs x${esperado}`); }
});
t("Rage Fist: cada golpe de dano que acerta conta (vários golpes contam um a um)", () => {
  const s = sala(annihilape(["splash"]), pk("B", ["Water"], null, ["tackle", "fury"], {spe: 200}));
  assert.equal(A(s).golpesRecebidos, 0);
  // Tackle (Normal) não afeta Fighting/Ghost: não conta
  fixo(0.5, () => go(s, "splash", "tackle")); assert.equal(A(s).golpesRecebidos, 0, "golpe que não afeta (imune) não conta");
  const s2 = sala(annihilape(["splash"]), pk("B", ["Water"], null, ["surf", "fury"], {spe: 200}));
  fixo(0.5, () => go(s2, "splash", "surf")); assert.equal(A(s2).golpesRecebidos, 1);
  fixo(0.5, () => go(s2, "splash", "surf")); assert.equal(A(s2).golpesRecebidos, 2);
  const s3 = sala(annihilape(["splash"], null, {hp: 400}), pk("B", ["Water"], null, ["tipoWater", "tipoFire"], {spe: 200})); // 3 golpes seguidos de um golpe de vários acertos
  const s4 = sala(annihilape(["splash"], null, {hp: 400}), pk("B", ["Normal"], null, ["splash"], {spe: 200}));
  B(s4).mv.push({id: "mh", nome: "Multi", tipo: "Water", cat: "fisico", poder: 20, precisao: 100, prioridade: 0, efeitos: [E("multi", {min: 3, max: 3})]});
  s4.escolhas = {"1": {tipo: "golpe", idx: 0}, "2": {tipo: "golpe", idx: B(s4).mv.length - 1}}; fixo(0.5, () => resolverRodada(s4)); assert.equal(A(s4).golpesRecebidos, 3, "3 golpes de um golpe múltiplo = 3");
});
t("Rage Fist: o contador não zera ao trocar de Pokémon nem ao voltar", () => {
  const s = sala(annihilape(["rage"]), pk("B", ["Water"], null, ["surf"], {spe: 200}));
  s.j["1"].equipe[0].hp = 4000; s.j["1"].equipe[0].hpAtual = 4000;
  fixo(0.5, () => go(s, "rage", "surf")); fixo(0.5, () => go(s, "rage", "surf")); assert.equal(A(s).golpesRecebidos, 2);
  s.escolhas = {"1": {tipo: "troca", idx: 1}, "2": {tipo: "golpe", idx: 0}}; fixo(0.5, () => resolverRodada(s)); assert.notEqual(A(s).nome, "Annihilape");
  s.escolhas = {"1": {tipo: "troca", idx: 0}, "2": {tipo: "golpe", idx: 0}}; fixo(0.5, () => resolverRodada(s));
  assert.equal(A(s).nome, "Annihilape"); assert.ok(A(s).golpesRecebidos >= 2, "continua com os golpes levados: " + A(s).golpesRecebidos);
});
t("Rage Fist: golpe absorvido pelo Substitute não conta; depois que ele quebra, conta", () => {
  const s = sala(pk("A", ["Fighting", "Ghost"], null, ["substitute", "splash"], {hp: 4000, spe: 300}), pk("B", ["Water"], null, ["surf"], {spe: 100})); // A é mais rápido: cria o substituto antes do Surf
  fixo(0.5, () => go(s, "substitute", "surf")); // Surf bate no substituto (1/4 de 4000 = 1000 de HP): o dano de Surf é menor que isso
  assert.equal(A(s).golpesRecebidos, 0, "bateu no substituto: não conta"); assert.ok(A(s).vol.subst > 0);
  A(s).vol.subst = 1; fixo(0.5, () => go(s, "splash", "surf")); assert.equal(A(s).golpesRecebidos, 0, "o golpe que quebra o substituto também não conta");
  fixo(0.5, () => go(s, "splash", "surf")); assert.equal(A(s).golpesRecebidos, 1, "sem substituto, conta");
});
t("Rage Fist: com Iron Fist o poder sobe 20% (é golpe de soco) e o log mostra o poder", () => {
  const sem = danoRage(2);
  const com = fixo(0.5, () => { const s = sala(annihilape(["rage"], "iron-fist", {spe: 200}), pk("Alvo", ["Water"], null, ["splash"], {hp: 4000, def: 100})); A(s).golpesRecebidos = 2; go(s, "rage", "splash"); assert.match(log(s), /poder 150/); return dano(s, "2"); });
  assert.ok(Math.abs(com / sem - 1.2) < 0.06, `Iron Fist: x${(com / sem).toFixed(2)}`);
});
t("Rage Fist: o bot conta o poder atual ao escolher o golpe", () => {
  const a = annihilape(["rage"]), alvo = pk("Alvo", ["Water"], null, ["splash"]);
  const d0 = danoEsperado(a, alvo, a.mv[0]); a.golpesRecebidos = 6; const d6 = danoEsperado(a, alvo, a.mv[0]);
  assert.ok(Math.abs(d6 / d0 - 7) < 0.7, `x${(d6 / d0).toFixed(1)}`);
});
console.log(`TUDO CERTO (Shedinja e Rage Fist, ${n} testes)`);
