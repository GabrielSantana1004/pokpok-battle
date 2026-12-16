// Testa o auditar-novos.mjs com uma PokéAPI de mentira montada a partir de simulacao/dados.json (node teste-auditoria.mjs)
import assert from "node:assert/strict";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { lerLista, criarApi, auditar, relatorioMd, planilhas, LISTA } from "./auditar-novos.mjs";
const ok = t => console.log("ok - " + t);
const dados = JSON.parse(fs.readFileSync("simulacao/dados.json", "utf8"));
const porNome = Object.fromEntries(dados.pokemons.map(p => [p.nome.toLowerCase(), p]));
const A = "https://pokeapi.co/api/v2/";

// ---- lista embutida ----
const L = lerLista(LISTA);
assert.ok(L.length >= 50 && L.every(x => /^[a-z0-9-]+$/.test(x.slug)), "slugs válidos");
assert.equal(new Set(L.map(x => x.slug)).size, L.length, "sem repetidos");
assert.ok(L.find(x => x.slug === "darmanitan-zen").transformacao && L.find(x => x.slug === "typhlosion").duvida);
assert.ok(!L.some(x => x.slug === "type-null"));
ok(`lista embutida: ${L.length} entradas, ${L.filter(x => x.transformacao).length} transformações, ${L.filter(x => x.duvida).length} em dúvida`);

// ---- PokéAPI de mentira ----
const pedidos = []; let falhasSeguidas = 0;
const resp = (status, corpo) => ({ok: status >= 200 && status < 300, status, json: async () => corpo});
const fake = async (url, opcoes = {}) => {
  pedidos.push(url);
  if (opcoes.method === "HEAD") return resp(url.includes("sem-gif") || /showdown\/back\/9999/.test(url) ? 404 : 200, null);
  const rel = url.replace(A, "");
  if (rel === "pokemon/flaky" && falhasSeguidas++ < 2) return resp(503, null); // cai duas vezes, depois responde
  let m;
  if ((m = rel.match(/^pokemon\/(.+)$/))) {
    const nome = m[1].startsWith("darmanitan") ? "zoroark" : m[1] === "flaky" ? "sandslash" : m[1] === "sandslash-alola" ? "sandslash" : m[1] === "ditto" ? "raichu" : m[1], p = porNome[nome];
    if (!p) return resp(404, null);
    const grupo = p.grupo || "scarlet-violet";
    return resp(200, {id: m[1] === "sandslash-alola" ? 10103 : p.id, name: m[1], is_default: !m[1].includes("-"), species: {url: A + "pokemon-species/" + nome + "/"}, height: 10, weight: 100,
      types: p.tipos.map((t, i) => ({slot: i + 1, type: {name: t}})), stats: Object.entries({hp: "hp", atk: "attack", def: "defense", spa: "special-attack", spd: "special-defense", spe: "speed"}).map(([k, n]) => ({base_stat: p[k], stat: {name: n}})),
      abilities: (m[1].startsWith("darmanitan") ? [{id: "gorilla-tactics", oculta: false}, {id: "zen-mode", oculta: true}] : p.habilidades).map((h, i) => ({slot: i + 1, is_hidden: h.oculta, ability: {name: h.id}})),
      moves: (m[1] === "ditto" ? ["transform"] : p.aprende).map((g, i) => ({move: {name: g}, version_group_details: [{move_learn_method: {name: i % 3 ? "machine" : "level-up"}, version_group: {name: grupo}}]})),
      sprites: {front_default: "x", back_default: "y", other: {"official-artwork": {front_default: m[1] === "raichu" ? "" : "https://img/arte.png"}, showdown: {front_default: m[1] === "raichu" ? "https://img/sem-gif.gif" : "https://img/f.gif", back_default: "https://img/b.gif"}}}});
  }
  if ((m = rel.match(/^pokemon-species\/(.+)$/))) { const p = porNome[m[1]]; if (!p) return resp(404, null); return resp(200, {names: [{language: {name: "en"}, name: p.nome[0].toUpperCase() + p.nome.slice(1)}], varieties: [{is_default: true, pokemon: {name: m[1], url: A + "pokemon/" + m[1] + "/"}}], is_legendary: !!p.boss, is_mythical: false, has_gender_differences: false, forms_switchable: false, generation: {name: "generation-i"}}); }
  if ((m = rel.match(/^move\/(.+)$/))) return dados.golpes[m[1]] ? resp(200, dados.golpes[m[1]]) : resp(404, null);
  if ((m = rel.match(/^ability\/(.+)$/))) return resp(200, {effect_entries: [{language: {name: "en"}, short_effect: "Efeito de " + m[1]}]});
  return resp(404, null);
};

const cache = fs.mkdtempSync(path.join(os.tmpdir(), "aud-"));
const api = criarApi({buscar: fake, cacheDir: cache, espera: 1});
const lista = lerLista("Sandslash X|sandslash-alola\nZoroark|zoroark\nRaichu|raichu\nArticuno|articuno\nDitto|ditto\nFlaky|flaky\nInexistente|zzz-forma-nova\n*Transf|lycanroc-midday");
const R = await auditar({lista, api, catalogo: dados.pokemons});
assert.equal(R.pokemons.length, 7); assert.equal(R.falhas.length, 1); assert.equal(R.falhas[0].slug, "zzz-forma-nova");
assert.ok(pedidos.filter(u => u.endsWith("pokemon/flaky")).length >= 3, "repetiu depois do erro 503");
ok("lê os Pokémon, repete quando a conexão falha e anota os não encontrados");

const por = Object.fromEntries(R.pokemons.map(p => [p.slug, p]));
const z = por["zoroark"];
assert.equal(z.id, porNome.zoroark.id); assert.deepEqual(z.tipos, ["Dark"]); assert.equal(z.hp, porNome.zoroark.hp);
assert.ok(z.golpes.suportados > 0 && z.golpes.suportados + z.golpes.semSuporte.length === z.golpes.total);
assert.ok(z.golpes.padrao.length === 4 && z.importavel);
assert.ok(z.habilidades.every(h => h.estado)); assert.equal(z.catalogoPrevia.mv.length, 4);
const diti = por["ditto"]; // só tem o golpe Transform (suportado desde a etapa 1)
assert.equal(diti.golpes.suportados, 1); assert.equal(diti.golpes.dano, 0); assert.equal(diti.importavel, true); assert.deepEqual(diti.golpes.padrao, ["Transform"]);
assert.ok(!diti.alertas.some(a => a.n === "erro"));
ok("conta golpes com o conversor real e monta o conjunto padrão (Ditto só com Transform entra pelo golpe de status)");

assert.ok(por["articuno"].lendario && por["articuno"].alertas.some(a => a.t.includes("LENDÁRIO")));
assert.equal(por["zoroark"].lendario, false);
assert.ok(por["zoroark"].jaNoCatalogo, "zoroark está no dados.json");
assert.ok(por["raichu"].alertas.some(a => a.t.includes("Sem GIF")) && por["raichu"].alertas.some(a => a.t.includes("Sem arte")));
assert.equal(por["sandslash-alola"].nomeCatalogo, "Sandslash Alola"); assert.equal(por["sandslash-alola"].slugDoNome, "sandslash-alola"); assert.ok(por["sandslash-alola"].nomeBateComSlug);
ok("lendário, nome do catálogo, slug do nome, GIF e arte ausentes");

const md = relatorioMd(R), pl = planilhas(R);
for (const t of ["# Auditoria", "## 1. Habilidades", "## 2. Mecânicas", "## 3. Golpes sem suporte", "## 4. Nomes", "## 5. Imagens", "## 6. Detalhes", "## Não encontrados", "zzz-forma-nova"]) assert.ok(md.includes(t), t);
assert.ok(pl.pokes.startsWith("\uFEFF") && pl.golpes.split("\r\n").length > 10 && pl.habs.includes("Zoroark"));
ok("relatório em Markdown e planilhas CSV gerados");

// cache: nova rodada não pede nada à internet
const n0 = pedidos.length, api2 = criarApi({buscar: async () => { throw new Error("não deveria pedir"); }, cacheDir: cache, espera: 1});
const R2 = await auditar({lista: lista.slice(1, 3), api: api2});
assert.equal(R2.pokemons.length, 2); assert.equal(pedidos.length, n0);
ok("segunda rodada sai toda do cache (continua de onde parou)");

// transformações comparam base e forma; mecânicas especiais aparecem
const R3 = await auditar({lista: lerLista("Darmanitan|darmanitan-standard\n*Zen|darmanitan-zen"), api});
assert.equal(R3.transformacoes.length, 1); assert.equal(R3.transformacoes[0].base, "Darmanitan");
assert.equal(R3.habilidades["zen-mode"].estado, "ok"); assert.equal(R3.habilidades["gorilla-tactics"].estado, "ok");
const md3 = relatorioMd(R3); assert.ok(md3.includes("Transformações em batalha") && md3.includes("Gorilla Tactics"));
ok("transformações comparadas com a forma base; habilidades já implementadas não aparecem como pendência");
console.log("\nrelatório de exemplo (começo):\n" + md.split("\n").slice(0, 14).join("\n"));
