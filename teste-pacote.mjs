// Teste do pacote offline (rodar com: node teste-pacote.mjs)
import assert from "node:assert/strict";
import { executarPacote, urlsDe } from "./pacote-nucleo.js";
const ok = t => console.log("ok - " + t);

const sprite = n => ({a: `art/${n}`, f: `f/${n}`, b: `b/${n}`, sf: "", sb: `sb/${n}`, as: `art-s/${n}`, fs: `f-s/${n}`, bs: `b-s/${n}`, sfs: "", sbs: ""});
assert.deepEqual(urlsDe(sprite("x"), false), ["art/x", "f/x", "b/x", "sb/x"]); // vazios ficam de fora
assert.equal(urlsDe(sprite("x"), true).length, 7); // 4 normais + 3 shiny (as vazias não contam)
assert.deepEqual(urlsDe(null, true), []);
ok("urlsDe: normal, shiny, vazios e dados ausentes");

const catalogo = [{nome: "Charizard", megas: [{slug: "charizard-mega-x"}, {slug: "charizard-mega-y"}]}, {nome: "Pikachu"}, {nome: "Mew", podeMega: false}];
function novo(extra = {}) {
  const reg = {gravados: {}, baixadas: [], resumo: null, vivos: 0, pico: 0};
  const deps = {
    catalogo: async () => catalogo,
    golpes: async () => 2,
    sprites: async n => sprite(n),
    baixar: async u => { reg.vivos++; reg.pico = Math.max(reg.pico, reg.vivos); await new Promise(r => setTimeout(r, 1)); reg.vivos--; reg.baixadas.push(u); return true; },
    agora: () => 123, registrar: r => { reg.resumo = r; }, ...extra
  };
  return {deps, reg};
}

{ // fluxo completo
  const {deps, reg} = novo(), fases = [];
  const r = await executarPacote(deps, {shiny: true, paralelo: 4}, p => fases.push(p.fase));
  const nomes = ["Charizard", "charizard-mega-x", "charizard-mega-y", "Pikachu", "Mew"];
  assert.equal(reg.baixadas.length, nomes.length * 7); // 4 imagens normais + 3 shiny por nome (as vazias não contam)
  assert.ok(reg.baixadas.includes("b-s/charizard-mega-y")); // a mega entra pelo slug
  assert.equal(new Set(reg.baixadas).size, reg.baixadas.length);
  assert.deepEqual(r, {em: 123, pokemons: 3, golpes: 2, imagens: nomes.length * 7, ausentes: 0, semDados: 0, shiny: true});
  assert.deepEqual(reg.resumo, r);
  assert.deepEqual([...new Set(fases)], ["catalogo", "golpes", "dados", "imagens", "fim"]);
  assert.ok(reg.pico <= 4 && reg.pico > 1, "pico de downloads " + reg.pico);
  ok("fluxo completo: megas incluídas, sem repetidos, no máximo 4 ao mesmo tempo");
}
{ // sem shiny
  const {deps, reg} = novo();
  const r = await executarPacote(deps, {shiny: false});
  assert.equal(reg.baixadas.length, 5 * 4); assert.ok(!reg.baixadas.some(u => u.includes("-s/"))); assert.equal(r.shiny, false);
  ok("sem shiny: não baixa as imagens shiny");
}
{ // imagem que não existe (404) e queda de rede
  let tentativas = {};
  const {deps, reg} = novo({baixar: async u => {
    tentativas[u] = (tentativas[u] || 0) + 1;
    if (u === "f/Pikachu") return false;                         // não existe: não repete
    if (u === "b/Mew" && tentativas[u] < 3) throw new Error("rede"); // cai duas vezes e volta
    if (u === "art/Mew") throw new Error("rede");                // nunca volta
    return true;
  }});
  const r = await executarPacote(deps, {shiny: false});
  assert.equal(tentativas["f/Pikachu"], 1); assert.equal(tentativas["b/Mew"], 3); assert.equal(tentativas["art/Mew"], 3);
  assert.equal(r.ausentes, 2); assert.equal(r.imagens, 5 * 4 - 2);
  assert.ok(reg.resumo, "mesmo com imagens faltando o pacote é registrado");
  ok("404 não é repetido, rede ruim tenta 3 vezes, o resto segue");
}
{ // Pokémon sem dados de imagem
  const {deps} = novo({sprites: async n => n === "Mew" ? null : sprite(n)});
  const r = await executarPacote(deps, {shiny: false});
  assert.equal(r.semDados, 1); assert.equal(r.imagens, 4 * 4);
  const {deps: d2} = novo({sprites: async n => { if (n === "Mew") throw new Error("pokeapi"); return sprite(n); }});
  assert.equal((await executarPacote(d2, {shiny: false})).semDados, 1);
  ok("Pokémon sem dados (ou com erro na PokéAPI) não derruba o pacote");
}
{ // golpes já em dia: não baixa de novo e o resumo diz null (o app mantém a contagem anterior)
  const {deps} = novo({golpes: async () => null});
  assert.equal((await executarPacote(deps, {shiny: false})).golpes, null);
  ok("golpes em dia: o pacote não baixa a coleção de novo");
}
{ // catálogo vazio e erros que devem aparecer
  await assert.rejects(executarPacote(novo({catalogo: async () => []}).deps), /vazio/);
  const {deps, reg} = novo({golpes: async () => { throw new Error("sem permissão"); }});
  await assert.rejects(executarPacote(deps), /sem permissão/); assert.equal(reg.resumo, null);
  ok("catálogo vazio ou erro nos golpes: avisa e não registra o pacote como pronto");
}
console.log("TUDO CERTO (pacote offline)");
