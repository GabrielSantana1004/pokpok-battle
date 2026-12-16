// Etapa 1 do plano dos Pokémon novos: Ditto (Transform + Imposter), Darmanitan (Zen Mode com a forma real) e Wishiwashi (Schooling). node teste-etapa1.mjs
import assert from "node:assert/strict";
import { copiaPokemon, resolverRodada, ativoDe, enviar, iniciarBatalha } from "./motor.js";
import { converterGolpe } from "./conversor.js";
import { estadoHabilidade } from "./habilidades.js";
import { statsFinais, REGRAS } from "./regras.js";
import { copiaBot, reescalar } from "./torre.js";
import { notasGolpes } from "./botia.js";
const ok = t => console.log("ok - " + t);
const E = (t, o) => ({t, ...o});
const G = {
  tackle: {id: "tackle", nome: "Tackle", tipo: "Normal", cat: "fisico", poder: 40, precisao: 100},
  strong: {id: "strong", nome: "Strong", tipo: "Normal", cat: "fisico", poder: 120, precisao: 100},
  splash: {id: "splash", nome: "Splash", tipo: "Normal", cat: "status", poder: null, precisao: null, efeitos: []},
  transform: {id: "transform", nome: "Transform", tipo: "Normal", cat: "status", poder: null, precisao: null, efeitos: [E("transformar", {alvo: "alvo"})]},
  substitute: {id: "substitute", nome: "Substitute", tipo: "Normal", cat: "status", poder: null, precisao: null, efeitos: [E("volatil", {v: "substituto", alvo: "self"})]},
  swords: {id: "swords-dance", nome: "Swords Dance", tipo: "Normal", cat: "status", poder: null, precisao: null, efeitos: [E("estagio", {stat: "atk", n: 2, alvo: "self"})]},
  flame: {id: "flamethrower", nome: "Flamethrower", tipo: "Fire", cat: "especial", poder: 90, precisao: 100},
};
const mapa = Object.fromEntries(Object.values(G).map(g => [g.nome, {prioridade: 0, efeitos: [], ...g, suportado: true, versao: 2}]));
const pk = (nome, tipos, hab, mvs, o = {}) => copiaPokemon({id: nome, nome, tipos, hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 80, nivel: 50, megas: [],
  habilidade: hab ? {id: hab, nome: hab} : null, mv: mvs.map(n => ({nome: G[n].nome, tipo: G[n].tipo, cat: G[n].cat, poder: G[n].poder, precisao: G[n].precisao})), ...o}, mapa);
const sala = (a, b) => { const s = {fase: "batalha", rodada: 1, log: [], vencedor: null, escolhas: {"1": null, "2": null}, campo: {},
  j: {"1": {equipe: [a, pk("res1", ["Normal"], null, ["tackle"])], ativo: 0}, "2": {equipe: [b, pk("res2", ["Normal"], null, ["tackle"])], ativo: 0}}}; iniciarBatalha(s, s.log); return s; };
const A = s => ativoDe(s.j["1"]), B = s => ativoDe(s.j["2"]);
const mv = (P, id) => P.mv.findIndex(m => m.id === id);
const go = (s, g1, g2) => { s.escolhas = {"1": {tipo: "golpe", idx: mv(A(s), g1)}, "2": {tipo: "golpe", idx: mv(B(s), g2)}}; return resolverRodada(s); };
const fim = (P, n) => statsFinais(n, {...REGRAS, nivel: P.nivel});

// ---------------------------------------------------------------- Darmanitan: Zen Mode com a forma real
const DARM = {hp: 105, atk: 140, def: 55, spa: 30, spd: 55, spe: 95};
const ZEN = {slug: "darmanitan-zen", nome: "Darmanitan Zen", tipos: ["Fire", "Psychic"], hp: 105, atk: 30, def: 105, spa: 140, spd: 105, spe: 55};
const GZEN = {slug: "darmanitan-galar-zen", nome: "Darmanitan Galar Zen", tipos: ["Ice", "Fire"], hp: 105, atk: 160, def: 55, spa: 30, spd: 55, spe: 135};
const darm = (forma, tipos) => pk("Darmanitan", tipos, "zen-mode", ["splash", "tackle"], {...DARM, formaBatalha: forma});
{
  const d = darm(ZEN, ["Fire"]), normal = {atk: d.atk, def: d.def, spa: d.spa, spd: d.spd, spe: d.spe}, alvo = fim(d, ZEN);
  assert.equal(d.forma.slug, "darmanitan-zen"); assert.equal(d.forma.atk, alvo.atk); assert.equal(d.forma.spe, alvo.spe);
  const s = sala(darm(ZEN, ["Fire"]), pk("Foe", ["Normal"], null, ["splash"])); const P = A(s);
  go(s, "splash", "splash"); assert.ok(!P.emForma, "HP cheio: forma normal");
  P.hpAtual = Math.floor(P.hp * 0.4); go(s, "splash", "splash");
  assert.equal(P.emForma, "zen-mode"); assert.deepEqual(P.tipos, ["Fire", "Psychic"]); assert.equal(P.imgForma, "darmanitan-zen");
  assert.deepEqual({atk: P.atk, def: P.def, spa: P.spa, spd: P.spd, spe: P.spe}, {atk: alvo.atk, def: alvo.def, spa: alvo.spa, spd: alvo.spd, spe: alvo.spe}, "atributos REAIS da forma Zen (a Vel cai de 95 para 55)");
  assert.ok(P.spe < normal.spe && P.atk < normal.atk && P.spa > normal.spa);
  assert.ok(s.passos.some(p => p.snap["1"].eq[0].fm === "darmanitan-zen"), "o passo da rodada guarda a imagem da forma");
  P.hpAtual = P.hp; go(s, "splash", "splash");
  assert.ok(!P.emForma); assert.deepEqual(P.tipos, ["Fire"]); assert.equal(P.atk, normal.atk); assert.equal(P.spe, normal.spe); assert.equal(P.imgForma, undefined);
  ok("Darmanitan: Zen Mode usa tipos e atributos reais da forma e volta ao normal ao curar");
  P.hpAtual = 10; go(s, "splash", "splash"); assert.ok(P.emForma); enviar(s, "1", 1, s.log); // troca: sai de campo
  assert.equal(P.emForma, undefined); assert.deepEqual(P.tipos, ["Fire"]); assert.equal(P.atk, normal.atk);
  ok("sair de campo desfaz a forma");
}
{
  const g = darm(GZEN, ["Ice"]), alvo = fim(g, GZEN), s = sala(darm(GZEN, ["Ice"]), pk("Foe", ["Normal"], null, ["splash"])), P = A(s), atk0 = P.atk;
  P.hpAtual = Math.floor(P.hp * 0.3); go(s, "splash", "splash");
  assert.deepEqual(P.tipos, ["Ice", "Fire"], "Zen de Galar é Ice/Fire (não ganha Psychic)"); assert.ok(!P.tipos.includes("Psychic"));
  assert.equal(P.atk, alvo.atk); assert.ok(P.atk > atk0, "o Atq SOBE (160): não há troca de Atq por AtqEsp"); assert.equal(P.spa, g.spa);
  assert.ok(P.spe > g.spe);
  ok("Darmanitan de Galar: Zen Ice/Fire com Atq 160 e Vel 135, sem a troca de atributos");
}
{ // golpe forte que derruba abaixo de 50%: transforma na hora (depois do golpe)
  const s = sala(darm(ZEN, ["Fire"]), pk("Foe", ["Normal"], null, ["tackle"])), P = A(s); P.hpAtual = Math.floor(P.hp * 0.52);
  go(s, "splash", "tackle"); assert.ok(P.hpAtual > 0 && P.hpAtual * 2 <= P.hp && P.emForma, "levou o golpe e entrou em transe: " + P.hpAtual + "/" + P.hp);
  ok("Zen Mode também dispara depois de levar um golpe");
}
{ // sem forma cadastrada: a aproximação antiga continua funcionando
  const s = sala(pk("Darm", ["Fire"], "zen-mode", ["splash"], {...DARM}), pk("Foe", ["Normal"], null, ["splash"])), P = A(s); P.hpAtual = Math.floor(P.hp * 0.4); go(s, "splash", "splash");
  assert.equal(P.zen, true); assert.ok(P.tipos.includes("Psychic")); assert.equal(P.forma, null);
  ok("Pokémon com Zen Mode e sem forma cadastrada usa a aproximação antiga");
}

// ---------------------------------------------------------------- Wishiwashi: Schooling
const WISH = {hp: 45, atk: 20, def: 20, spa: 25, spd: 25, spe: 40}, SCHOOL = {slug: "wishiwashi-school", nome: "Wishiwashi School", tipos: ["Water"], hp: 45, atk: 140, def: 130, spa: 140, spd: 135, spe: 30};
const wish = (nivel = 50) => pk("Wishiwashi", ["Water"], "schooling", ["splash", "tackle"], {...WISH, nivel, formaBatalha: SCHOOL});
{
  const s = sala(wish(), pk("Foe", ["Normal"], null, ["splash"])), P = A(s), solo = {atk: wish().atk, spe: wish().spe}, alvo = fim(P, SCHOOL);
  assert.equal(P.emForma, "schooling", "entra em campo já em cardume"); assert.equal(P.imgForma, "wishiwashi-school");
  assert.equal(P.atk, alvo.atk); assert.ok(P.atk > solo.atk * 2); assert.ok(P.spe < solo.spe);
  go(s, "splash", "splash"); assert.ok(P.emForma, "continua em cardume com HP cheio");
  P.hpAtual = Math.floor(P.hp / 4); go(s, "splash", "splash"); // 25% ou menos: o cardume se desfaz
  assert.equal(P.emForma, undefined); assert.equal(P.atk, solo.atk); assert.equal(P.imgForma, undefined);
  P.hpAtual = Math.floor(P.hp / 2); go(s, "splash", "splash"); assert.equal(P.emForma, "schooling"); assert.equal(P.atk, alvo.atk);
  ok("Wishiwashi: School ao entrar com HP > 25%, Solo com 25% ou menos, School de novo ao se recuperar");
  P.hpAtual = P.hp; enviar(s, "1", 1, s.log); assert.equal(P.emForma, undefined); enviar(s, "1", 0, s.log); assert.equal(A(s).emForma, "schooling", "ao voltar para o campo forma o cardume de novo");
  ok("trocar de Pokémon desfaz e refaz o cardume");
  const b = sala(wish(10), pk("Foe", ["Normal"], null, ["splash"])); assert.equal(A(b).emForma, undefined, "abaixo do nível 20 não forma cardume");
  ok("Wishiwashi abaixo do nível 20 fica na forma Solo");
}

// ---------------------------------------------------------------- Ditto: Transform e Imposter
const ditto = (hab, mvs = ["transform"], o = {}) => pk("Ditto", ["Normal"], hab, mvs, {hp: 48, atk: 48, def: 48, spa: 48, spd: 48, spe: 48, ...o});
const char = () => pk("Charizard", ["Fire", "Flying"], "blaze", ["flame", "tackle", "swords", "substitute"], {hp: 78, atk: 84, def: 78, spa: 109, spd: 85, spe: 100});
{
  const s = sala(ditto(null), char()), D = A(s), C = B(s), hp0 = D.hp, stats = {atk: D.atk, spe: D.spe};
  assert.equal(D.nome, "Ditto"); go(s, "transform", "swords-dance"); // o Charizard (mais rápido) sobe o Atq e o Ditto copia os estágios
  assert.deepEqual(D.tipos, ["Fire", "Flying"]); assert.equal(D.hp, hp0, "o HP não muda"); assert.equal(D.atk, C.atk); assert.equal(D.spe, C.spe); assert.notEqual(D.spe, stats.spe);
  assert.equal(D.est.atk, 2, "copia também os estágios"); assert.equal(D.habilidade.id, "blaze"); assert.deepEqual(D.mv.map(m => m.nome), C.mv.map(m => m.nome)); assert.equal(D.imgForma, "Charizard"); assert.equal(D.nome, "Ditto");
  assert.ok(s.log.some(l => l.includes("se transformou em Charizard")));
  ok("Transform copia tipos, atributos, habilidade, golpes e aparência (HP e nome ficam)");
  assert.ok(D.mv.every(m => m !== C.mv.find(x => x.id === m.id)), "golpes copiados são independentes");
  go(s, "flamethrower", "tackle"); assert.ok(D.hpAtual < D.hp && C.hpAtual < C.hp, "agora o Ditto usa Flamethrower");
  go(s, "transform" in {} ? "x" : "tackle", "tackle"); // Transform já não está na lista (foi copiada a do Charizard)
  assert.equal(mv(D, "transform"), -1);
  enviar(s, "1", 1, s.log);
  assert.equal(D.transformado, undefined); assert.deepEqual(D.tipos, ["Normal"]); assert.equal(D.atk, stats.atk); assert.equal(D.habilidade, null); assert.equal(D.mv[0].id, "transform"); assert.equal(D.imgForma, undefined);
  ok("o Ditto volta ao normal ao sair de campo");
}
{ // alvo com substituto e Ditto contra Ditto
  const s = sala(ditto(null), char()), D = A(s), C = B(s);
  go(s, "transform", "substitute"); assert.equal(D.transformado, undefined, "Transform falha contra substituto"); assert.ok(s.log.some(l => l.includes("falhou")));
  const t = sala(ditto(null, ["transform"], {nome: "Ditto1"}), ditto(null, ["transform"], {nome: "Ditto2"})); go(t, "transform", "transform");
  assert.equal([A(t), B(t)].filter(p => p.transformado).length, 1, "só um dos Ditto consegue copiar o outro");
  ok("Transform falha contra substituto e entre dois Ditto transformados");
}
{
  const s = sala(ditto("imposter", ["transform"]), char()), D = A(s), C = B(s);
  assert.ok(D.transformado, "Imposter transforma ao entrar em campo"); assert.deepEqual(D.tipos, ["Fire", "Flying"]); assert.equal(D.habilidade.id, "blaze"); assert.equal(D.imgForma, "Charizard");
  assert.ok(s.log.some(l => l.includes("Imposter")));
  go(s, "flamethrower", "flamethrower"); assert.ok(D.hpAtual < D.hp);
  enviar(s, "1", 1, s.log); enviar(s, "1", 0, s.log); assert.ok(A(s).transformado && A(s).imgForma === "Charizard", "ao voltar, copia de novo");
  ok("Imposter: Ditto vira cópia do adversário ao entrar e de novo cada vez que volta");
  const dd = sala(ditto("imposter"), ditto("imposter")); assert.equal([A(dd), B(dd)].filter(p => p.transformado).length, 1, "dois Imposter: só o primeiro copia"); ok("dois Ditto com Imposter: só um copia");
  const z = sala(ditto("imposter"), darm(ZEN, ["Fire"])); assert.equal(A(z).habilidade.id, "zen-mode"); A(z).hpAtual = 5; go(z, "tackle", "splash".replace("splash", "splash"));
  assert.ok(!A(z).emForma && !A(z).zen, "o Ditto com a habilidade Zen Mode copiada não troca de forma"); ok("Ditto transformado não troca de forma (Zen Mode copiado)");
}
{ // derrotado e substituído: volta a ser Ditto (se for revivido)
  const s = sala(ditto("imposter"), char()), D = A(s); D.hpAtual = 0; enviar(s, "1", 1, s.log);
  assert.equal(D.transformado, undefined); assert.deepEqual(D.tipos, ["Normal"]); ok("Ditto derrotado volta ao normal ao ser substituído");
}

// ---------------------------------------------------------------- golpes, habilidades, Torre, IA
{
  const api = {name: "transform", names: [{language: {name: "en"}, name: "Transform"}], type: {name: "normal"}, damage_class: {name: "status"}, power: null, accuracy: null, priority: 0, target: {name: "selected-pokemon"},
    meta: {ailment: {name: "none"}, category: {name: "unique"}, min_hits: null, max_hits: null, min_turns: null, max_turns: null, drain: 0, healing: 0, crit_rate: 0, ailment_chance: 0, flinch_chance: 0, stat_chance: 0}, stat_changes: []};
  const c = converterGolpe(api); assert.equal(c.suportado, true); assert.deepEqual(c.efeitos, [{t: "transformar", alvo: "alvo"}]);
  for (const id of ["imposter", "schooling", "zen-mode"]) assert.equal(estadoHabilidade(id).estado, "ok", id);
  ok("Transform é um golpe suportado; Imposter, Schooling e Zen Mode são habilidades com efeito");
}
{ // Torre/bot: a forma de batalha acompanha o nível
  const b = copiaBot({id: "w", nome: "Wishiwashi", tipos: ["Water"], ...WISH, formaBatalha: SCHOOL, habilidade: {id: "schooling", nome: "Schooling"}, mv: [{nome: "Tackle", tipo: "Normal", cat: "fisico", poder: 40, precisao: 100}], megas: []}, mapa);
  const atk50 = b.forma.atk; reescalar(b, 80); assert.ok(b.forma.atk > atk50); assert.equal(b.forma.atk, statsFinais({...SCHOOL}, {...REGRAS, nivel: 80}).atk); assert.equal(b.nivel, 80);
  ok("Torre/bot: reescalar recalcula a forma de batalha para o novo nível");
}
{ // a IA usa Transform
  const s = sala(ditto(null), char()), nota = notasGolpes(s, "1")[0].nota; assert.ok(nota > 0, "nota " + nota);
  const t = sala(ditto("imposter"), char()); assert.equal(A(t).transformado ? 1 : 0, 1);
  ok("a IA dá valor ao Transform");
}
// simulação aleatória: nada quebra com Ditto, Darmanitan e Wishiwashi em campo
for (let i = 0; i < 300; i++) {
  const mk = () => [ditto(Math.random() < 0.5 ? "imposter" : null, ["transform", "tackle"]), darm(Math.random() < 0.5 ? ZEN : GZEN, ["Fire"]), wish(), char()].sort(() => Math.random() - 0.5);
  const s = {fase: "batalha", rodada: 1, log: [], vencedor: null, escolhas: {"1": null, "2": null}, campo: {}, j: {"1": {equipe: mk(), ativo: 0}, "2": {equipe: mk(), ativo: 0}}};
  iniciarBatalha(s, s.log);
  for (let r = 0; r < 60 && s.fase !== "fim"; r++) {
    for (const k of ["1", "2"]) { const J = s.j[k], P = ativoDe(J); if (P.hpAtual <= 0) { const n = J.equipe.findIndex(q => q.hpAtual > 0); if (n < 0) break; enviar(s, k, n, s.log); } }
    if (s.j["1"].equipe.every(q => q.hpAtual <= 0) || s.j["2"].equipe.every(q => q.hpAtual <= 0)) break;
    const esc = k => { const P = ativoDe(s.j[k]); return {tipo: "golpe", idx: Math.floor(Math.random() * P.mv.length)}; };
    s.escolhas = {"1": esc("1"), "2": esc("2")}; resolverRodada(s);
    for (const k of ["1", "2"]) for (const q of s.j[k].equipe) { assert.ok(Number.isFinite(q.atk) && Number.isFinite(q.spe) && q.hpAtual >= 0 && q.hpAtual <= q.hp); assert.ok(q.tipos.length >= 1); }
  }
}
ok("300 batalhas aleatórias com Ditto, Darmanitan, Wishiwashi e Charizard sem quebrar");
