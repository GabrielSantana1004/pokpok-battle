// Testa o núcleo de "Adicionar os Pokémon novos" e "Atualizar tudo" com uma PokéAPI e um Firestore de mentira. node teste-atualizador.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import { converterGolpe } from "./conversor.js";
import { NOVOS } from "./novos-pokemons.js";
import { adicionarNovos, atualizarCatalogo, golpesEmDia, golpesSuportados, golpesPadrao, ESPERA } from "./atualizador.js";
ESPERA.ms = 0;
const ok = t => console.log("ok - " + t);
const dados = JSON.parse(fs.readFileSync("simulacao/dados.json", "utf8")), base = Object.fromEntries(dados.pokemons.map(p => [p.nome.toLowerCase(), p]));
const A = "https://pokeapi.co/api/v2/";

// ---- a lista dos novos
assert.equal(NOVOS.length, 51); assert.equal(new Set(NOVOS.map(n => n.slug)).size, 51);
assert.ok(NOVOS.some(n => n.slug === "darmanitan-galar-standard") && !NOVOS.some(n => /zen|school|type-null/.test(n.slug)));
ok("lista: 51 Pokémon, sem as formas de batalha (Zen, School) nem o Type: Null");

// ---- coleção de golpes (a que o sincronizar grava): os golpes do simulacao/dados.json convertidos pelo conversor real + os novos
const porId = {}; for (const [id, g] of Object.entries(dados.golpes)) porId[id] = converterGolpe(g);
const api = (id, o = {}) => ({name: id, names: [{language: {name: "en"}, name: id.split("-").map(w => w[0].toUpperCase() + w.slice(1)).join(" ")}], type: {name: "normal"}, damage_class: {name: o.cat || "physical"}, power: o.cat === "status" ? null : 60, accuracy: 100, priority: 0,
  target: {name: "selected-pokemon"}, meta: {ailment: {name: "none"}, category: {name: o.cat === "status" ? "unique" : "damage"}, stat_chance: 0, min_hits: null, max_hits: null, drain: 0, healing: 0, crit_rate: 0, flinch_chance: 0, ailment_chance: 0}, stat_changes: []});
assert.equal(golpesEmDia(porId), false, "coleção antiga: golpes novos ainda não sincronizados");
for (const id of ["metronome", "transform", "last-respects"]) porId[id] = converterGolpe(api(id, {cat: id === "last-respects" ? "physical" : "status"}));
assert.equal(golpesEmDia(porId), true); ok("detecta se a coleção de golpes já tem os golpes novos do motor");

// ---- PokéAPI de mentira
const pedidos = []; let queda = 0;
const R = (status, corpo) => ({ok: status >= 200 && status < 300, status, json: async () => corpo});
const MAPA = {"sandslash-alola": "sandslash", "darmanitan-standard": "zoroark", "darmanitan-galar-standard": "articuno", banette: "raichu", "wishiwashi-solo": "lapras", "flutter-mane": "gengar", ditto: "ditto"};
const pokeJson = (slug, de) => {
  if (slug === "ditto") return {id: 132, name: "ditto", is_default: true, weight: 40, species: {url: A + "pokemon-species/ditto/"}, types: [{slot: 1, type: {name: "normal"}}], stats: ["hp", "attack", "defense", "special-attack", "special-defense", "speed"].map(n => ({base_stat: 48, stat: {name: n}})),
    abilities: [{slot: 1, is_hidden: false, ability: {name: "limber"}}, {slot: 3, is_hidden: true, ability: {name: "imposter"}}], moves: [{move: {name: "transform"}}]};
  const p = base[de]; if (!p) return null;
  return {id: p.id, name: slug, is_default: !/-/.test(slug) || ["darmanitan-standard", "wishiwashi-solo"].includes(slug), weight: 777, species: {url: A + "pokemon-species/" + slug + "/"},
    types: p.tipos.map((t, i) => ({slot: i + 1, type: {name: t.toLowerCase()}})), stats: Object.entries({hp: "hp", atk: "attack", def: "defense", spa: "special-attack", spd: "special-defense", spe: "speed"}).map(([k, n]) => ({base_stat: p[k], stat: {name: n}})),
    abilities: p.habilidades.map((h, i) => ({slot: i + 1, is_hidden: !!h.oculta, ability: {name: h.id}})), moves: p.aprende.map(g => ({move: {name: g}}))};
};
globalThis.fetch = async url => {
  pedidos.push(url); const rel = url.replace(A, "").replace(/\/$/, ""); let m;
  if (rel === "pokemon/falha-de-rede" && queda++ < 2) return R(503, null);
  if ((m = rel.match(/^pokemon\/(.+)$/))) {
    const s = m[1];
    if (s === "darmanitan-zen" || s === "darmanitan-galar-zen" || s === "wishiwashi-school") return R(200, {name: s, types: [{slot: 1, type: {name: "fire"}}, {slot: 2, type: {name: "psychic"}}], stats: ["hp", "attack", "defense", "special-attack", "special-defense", "speed"].map(n => ({base_stat: 90, stat: {name: n}}))});
    if (s === "banette-mega") return R(200, {name: s, types: [{slot: 1, type: {name: "ghost"}}], stats: ["hp", "attack", "defense", "special-attack", "special-defense", "speed"].map(n => ({base_stat: 100, stat: {name: n}})), abilities: [{slot: 1, is_hidden: false, ability: {name: "prankster"}}]});
    const j = pokeJson(s, MAPA[s] || (s === "falha-de-rede" ? "sandslash" : s)); return j ? R(200, j) : R(404, null);
  }
  if ((m = rel.match(/^pokemon-species\/(.+)$/))) { const s = m[1], j = pokeJson(s, MAPA[s] || s); if (!j && s !== "banette") return R(404, null);
    const vars = [{is_default: true, pokemon: {name: s, url: A + "pokemon/" + s + "/"}}]; if (s === "banette") vars.push({is_default: false, pokemon: {name: "banette-mega", url: A + "pokemon/banette-mega/"}});
    return R(200, {names: [{language: {name: "en"}, name: s[0].toUpperCase() + s.slice(1).replace(/-standard|-solo/, "")}], varieties: vars}); }
  return R(404, null);
};

const guardado = new Map(); let seq = 0; const salvar = async (p, id) => { id = id || "novo" + ++seq; guardado.set(id, {...p, id}); return id; };
const nomesLog = []; const log = t => nomesLog.push(t);

// ---- adicionar
const itens = [["Sandslash de Alola", "sandslash-alola"], ["Darmanitan", "darmanitan-standard"], ["Darmanitan de Galar", "darmanitan-galar-standard"], ["Ditto", "ditto"], ["Banette", "banette"], ["Wishiwashi", "wishiwashi-solo"], ["Não existe", "zzz-nao-existe"], ["Rede ruim", "falha-de-rede"]].map(([rotulo, slug]) => ({rotulo, slug}));
const r1 = await adicionarNovos({itens, existentes: [{nome: "Pikachu"}], porId, salvar, log});
assert.equal(r1.falhas.length, 1, r1.falhas.join(" | ")); assert.match(r1.falhas[0], /Não existe/); assert.equal(r1.novos.length, 7, "o que caiu duas vezes na rede foi adicionado depois de repetir");
const todos = Object.fromEntries([...guardado.values()].map(p => [p.nome, p]));
assert.deepEqual(Object.keys(todos).sort(), ["Banette", "Darmanitan", "Darmanitan Galar Standard", "Ditto", "Falha De Rede", "Sandslash Alola", "Wishiwashi"].sort(), "nomes iguais aos do importador");
const sa = todos["Sandslash Alola"]; assert.equal(sa.peso, 777); assert.ok(sa.aprende.length > 20 && sa.mv.length === 4 && sa.mv.every(m => sa.aprende.some(x => x.nome === m.nome))); assert.ok(sa.aprende.every(m => porId[m.nome.toLowerCase().replace(/ /g, "-")]?.suportado), "só golpes suportados");
assert.ok(sa.habilidades.length > 0);
assert.deepEqual(todos.Ditto.mv.map(m => m.nome), ["Transform"], "Ditto entra só com Transform"); assert.ok(todos.Ditto.habilidades.some(h => h.id === "imposter"));
assert.equal(todos.Darmanitan.formaBatalha.slug, "darmanitan-zen"); assert.deepEqual(todos.Darmanitan.formaBatalha.tipos, ["Fire", "Psychic"]); assert.equal(todos["Darmanitan Galar Standard"].formaBatalha.slug, "darmanitan-galar-zen"); assert.equal(todos.Wishiwashi.formaBatalha.slug, "wishiwashi-school");
assert.equal(todos.Banette.podeMega, true); assert.equal(todos.Banette.megas[0].nome, "Mega Banette"); assert.equal(todos.Banette.megas[0].habilidade.id, "prankster");
ok("adicionar: nomes, golpes só suportados, Ditto com Transform, forma de batalha, mega com habilidade, peso, repete em caso de rede ruim e anota o que não existe");
const existentes2 = [...guardado.values()], n0 = guardado.size;
const r2 = await adicionarNovos({itens, existentes: existentes2, porId, salvar, log}); assert.equal(r2.novos.length, 0); assert.equal(r2.ignorados.length, 7); assert.equal(guardado.size, n0);
ok("adicionar de novo não duplica ninguém");

// ---- atualizar tudo
const antigo = id => { const p = base[id], mvs = p.aprende.slice(0, 3).map(n => porId[n]).filter(d => d?.suportado); return {id: "id-" + id, nome: id, tipos: p.tipos, hp: p.hp, atk: p.atk, def: p.def, spa: p.spa, spd: p.spd, spe: p.spe,
  mv: [...mvs.map(d => ({nome: d.nome, tipo: d.tipo, cat: d.cat, poder: d.poder, precisao: d.precisao, prioridade: 0})), {nome: "Golpe Que Sumiu", tipo: "Normal", cat: "fisico", poder: 50, precisao: 100, prioridade: 0}], aprende: [], habilidades: [{id: "pressure", nome: "Pressure", oculta: false}]}; };
const lista = ["zoroark", "lapras", "gengar"].map(antigo); const copia = JSON.parse(JSON.stringify(lista)); guardado.clear();
const u1 = await atualizarCatalogo({lista, porId, salvar, log});
assert.equal(u1.falhas.length, 0, u1.falhas.join()); assert.equal(u1.atualizados, 3); assert.equal(guardado.size, 3);
for (const o of copia) { const n = guardado.get(o.id); assert.equal(n.nome, o.nome); assert.deepEqual(n.tipos, o.tipos); assert.equal(n.hp, o.hp, "não mexe em nome, tipos e atributos"); assert.equal(n.peso, 777); assert.ok(n.aprende.length > 20);
  assert.deepEqual(n.habilidades, o.habilidades, "habilidades que já existiam ficam"); assert.ok(!n.mv.some(m => m.nome === "Golpe Que Sumiu"), "golpe que o motor não faz foi trocado"); assert.equal(n.mv.length, o.mv.length); assert.ok(o.mv.slice(0, 3).every(m => n.mv.some(x => x.nome === m.nome)), "os golpes escolhidos continuam"); }
assert.ok(u1.avisos.some(a => /Golpe Que Sumiu/.test(a)));
ok("atualizar: refaz golpes, peso e megas sem mexer em nome/tipos/atributos/habilidades; troca golpes que o motor não faz");
const lista2 = [...guardado.values()]; guardado.clear(); const u2 = await atualizarCatalogo({lista: lista2, porId, salvar, log});
assert.equal(u2.atualizados, 0); assert.equal(u2.iguais, 3); assert.equal(guardado.size, 0); ok("rodar de novo não regrava nada (só grava o que mudou)");
const u3 = await atualizarCatalogo({lista: [{...lista2[0], nome: "zzz-sumiu"}, lista2[1]], porId, salvar, log}); assert.equal(u3.falhas.length, 1); assert.equal(u3.iguais, 1); ok("um Pokémon que falha não derruba os outros");
// funções puras
const aprende = golpesSuportados(pokeJson("x", "zoroark"), porId); assert.ok(aprende.every(m => m.nome && ["fisico", "especial", "status"].includes(m.cat)));
assert.equal(golpesPadrao([{nome: "Fraco", tipo: "Normal", cat: "fisico", poder: 10, precisao: 100}, {nome: "Forte", tipo: "Dark", cat: "fisico", poder: 90, precisao: 100}, {nome: "Explosion", tipo: "Normal", cat: "fisico", poder: 250, precisao: 100}], ["Dark"])[0].nome, "Forte");
ok("golpes padrão: melhor nota com bônus de tipo, sem os que derrotam quem usa");
console.log("\nTUDO CERTO");
