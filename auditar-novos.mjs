#!/usr/bin/env node
// AUDITORIA DOS POKÉMON NOVOS — puxa da PokéAPI tudo sobre cada Pokémon da lista e confronta com o que o motor do jogo já sabe fazer.
// NÃO cadastra nada: só gera relatórios para a gente decidir o que falta (golpes, habilidades, formas, nomes, sprites…).
//
//   node auditar-novos.mjs                      usa a LISTA que está neste arquivo (precisa de internet e Node 18+)
//   node auditar-novos.mjs lista.txt            outra lista: uma linha por Pokémon, "Rótulo|slug-da-pokeapi" ou só o slug
//   node auditar-novos.mjs ninetales-alola      ou slugs direto na linha de comando
//   opções: --refazer (ignora o cache) · --sem-sprites (não confere imagens) · --saida pasta (padrão: auditoria) · --catalogo arquivo.json
//
// O que ele reaproveita do jogo (assim o veredito é o MESMO do jogo): conversor.js (golpe suportado ou não), habilidades.js
// (estadoHabilidade: a habilidade tem efeito no motor?), pokemons.js (lista de lendários) e as mesmas regras de nome/slug do importar.js.
// Tudo que vem da internet fica em .cache-auditoria/ — se a conexão cair, é só rodar de novo que ele continua de onde parou.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { converterGolpe } from "./conversor.js";
import { estadoHabilidade, csv } from "./habilidades.js";
import { ehLendario, ehMissao } from "./pokemons.js";

const API = "https://pokeapi.co/api/v2/";
const REPO = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon";
const AQUI = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------------------------------------------------------------------
// A LISTA ("Rótulo|slug na PokéAPI"). "~" no começo do rótulo = não tenho certeza de que era esse; "*" = transformação dentro da batalha
// (Zen Mode, School): provavelmente não entra no catálogo como Pokémon à parte, mas é auditada para vermos o que o motor teria que fazer.
// ---------------------------------------------------------------------------------------------------------------------------
export const LISTA = `
Raticate|raticate
Raticate de Alola|raticate-alola
Fearow|fearow
Sandslash de Alola|sandslash-alola
Raichu de Alola|raichu-alola
Ninetales de Alola|ninetales-alola
Vileplume|vileplume
Arcanine de Hisui|arcanine-hisui
Poliwrath|poliwrath
Golem de Alola|golem-alola
Rapidash de Galar|rapidash-galar
Slowking de Galar|slowking-galar
Dewgong|dewgong
Muk de Alola|muk-alola
Electrode de Hisui|electrode-hisui
Exeggutor de Alola|exeggutor-alola
Marowak de Alola|marowak-alola
Weezing de Galar|weezing-galar
Mr. Mime de Galar|mr-mime-galar
Tauros Combat Breed|tauros-paldea-combat-breed
Tauros Aqua Breed|tauros-paldea-aqua-breed
Tauros Blaze Breed|tauros-paldea-blaze-breed
Ditto|ditto
Articuno de Galar|articuno-galar
Zapdos de Galar|zapdos-galar
Moltres de Galar|moltres-galar
~Typhlosion|typhlosion
Typhlosion de Hisui|typhlosion-hisui
Banette|banette
Heat Rotom|rotom-heat
Frost Rotom|rotom-frost
Wash Rotom|rotom-wash
Fan Rotom|rotom-fan
Mow Rotom|rotom-mow
Lilligant|lilligant
Lilligant de Hisui|lilligant-hisui
Darmanitan|darmanitan-standard
*Darmanitan Zen Mode|darmanitan-zen
Darmanitan de Galar|darmanitan-galar-standard
*Darmanitan de Galar Zen Mode|darmanitan-galar-zen
Zoroark de Hisui|zoroark-hisui
Stunfisk de Galar|stunfisk-galar
Goodra de Hisui|goodra-hisui
Decidueye de Hisui|decidueye-hisui
Avalugg de Hisui|avalugg-hisui
Lycanroc Midnight|lycanroc-midnight
Lycanroc Dusk|lycanroc-dusk
Wishiwashi Solo|wishiwashi-solo
*Wishiwashi School|wishiwashi-school
Toxtricity Low Key|toxtricity-low-key
Basculegion fêmea|basculegion-female
Scream Tail|scream-tail
Brute Bonnet|brute-bonnet
Flutter Mane|flutter-mane
`;
// forma "transformação" → forma base (para comparar tipos e atributos)
const BASE_DA_TRANSFORMACAO = {"darmanitan-zen": "darmanitan-standard", "darmanitan-galar-zen": "darmanitan-galar-standard", "wishiwashi-school": "wishiwashi-solo"};

export function lerLista(texto) {
  return texto.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith("#")).map(l => {
    const [rot, sl] = l.includes("|") ? l.split("|").map(x => x.trim()) : [l, l];
    const transformacao = rot.startsWith("*"), duvida = rot.startsWith("~"), rotulo = rot.replace(/^[*~]/, "").trim();
    return {rotulo, slug: sl.toLowerCase(), transformacao, duvida};
  });
}

// ---------------------------------------------------------------------------------------------------------------------------
// Regras iguais às do jogo (importar.js / imagem.js / habilidadesapi.js)
// ---------------------------------------------------------------------------------------------------------------------------
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const bonito = id => id.split("-").map(w => w ? cap(w) : w).join(" ");
const slugDoJogo = n => n.toLowerCase().replace(/♀/g, "-f").replace(/♂/g, "-m").replace(/[.'’:]/g, "").replace(/é/g, "e").trim().replace(/\s+/g, "-"); // = slug() de imagem.js
const chave = n => String(n || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
const STATS = {hp: "hp", attack: "atk", defense: "def", "special-attack": "spa", "special-defense": "spd", speed: "spe"};
const EVITAR = ["explosion", "self-destruct", "misty-explosion"]; // golpes padrão que derrotam quem usa (como no importar.js)
const ORDEM = ["scarlet-violet", "sword-shield", "ultra-sun-ultra-moon", "sun-moon", "omega-ruby-alpha-sapphire", "x-y", "black-2-white-2", "black-white", "heartgold-soulsilver", "platinum", "diamond-pearl", "emerald", "firered-leafgreen", "ruby-sapphire", "crystal", "gold-silver", "yellow", "red-blue"];
const ehMega = n => /-mega(-[a-z])?$/.test(n);
const relUrl = u => String(u).replace(API, "").replace(/\/$/, "");

// Mecânicas que NÃO são "só um golpe ou habilidade na tabela": avisos escritos à mão a partir do que o motor.js faz hoje
// (Imposter, Transform, Schooling e a forma real do Zen Mode saíram desta lista na etapa 1; as habilidades sem efeito, na etapa 2)
const MEC_HAB = {}; // (todas resolvidas nas etapas 1 e 2: Imposter, Schooling, Zen Mode, Gorilla Tactics, Surge Surfer… ; Curious Medicine e Power of Alchemy só valem em dupla)
const MEC_GOLPE = {}; // (Raging Bull, Last Respects e os outros golpes da lista foram resolvidos na etapa 3)

// ---------------------------------------------------------------------------------------------------------------------------
// Acesso à PokéAPI: com cache em disco, repetição se a conexão falhar e poucos pedidos ao mesmo tempo
// ---------------------------------------------------------------------------------------------------------------------------
const dormir = ms => new Promise(r => setTimeout(r, ms));
export async function emParalelo(itens, n, fn) {
  const fila = [...itens.entries()], saida = new Array(itens.length);
  await Promise.all(Array.from({length: Math.min(n, itens.length)}, async () => { while (fila.length) { const [i, x] = fila.shift(); saida[i] = await fn(x, i); } }));
  return saida;
}
export function criarApi({buscar = globalThis.fetch, cacheDir = null, refazer = false, espera = 700, log = () => {}} = {}) {
  if (cacheDir) fs.mkdirSync(cacheDir, {recursive: true});
  const arq = rel => path.join(cacheDir, rel.replace(/[^a-z0-9._-]/gi, "_") + ".json");
  const mem = new Map();
  async function pedir(url, opcoes) { // 200 → resposta · 404 → null · outros erros: tenta de novo, no fim lança
    let erro;
    for (let t = 0; t < 5; t++) {
      try {
        const r = await buscar(url, opcoes);
        if (r.ok) return r;
        if (r.status === 404) return null;
        erro = new Error(`HTTP ${r.status} em ${url}`);
      } catch(e) { erro = e; }
      await dormir(espera * 2 ** t);
    }
    throw erro;
  }
  const api = {
    async json(rel) { // objeto da PokéAPI, ou null se não existir
      if (mem.has(rel)) return mem.get(rel);
      const p = (async () => {
        if (cacheDir && !refazer && fs.existsSync(arq(rel))) { const c = JSON.parse(fs.readFileSync(arq(rel), "utf8")); return c.__404 ? null : c; }
        const r = await pedir(API + rel), d = r ? await r.json() : null;
        if (cacheDir) fs.writeFileSync(arq(rel), JSON.stringify(d ?? {__404: true}));
        return d;
      })();
      mem.set(rel, p);
      return p;
    },
    async existe(url) { // a imagem existe? true / false (null = não deu para conferir)
      const k = "img:" + url;
      if (mem.has(k)) return mem.get(k);
      const p = (async () => {
        if (cacheDir && !refazer && fs.existsSync(arq(k))) return JSON.parse(fs.readFileSync(arq(k), "utf8")).ok;
        let ok = null;
        try { const r = await pedir(url, {method: "HEAD"}); ok = !!r; } catch(e) { return null; }
        if (cacheDir) fs.writeFileSync(arq(k), JSON.stringify({ok}));
        return ok;
      })();
      mem.set(k, p);
      return p;
    },
  };
  return api;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Leitura de um Pokémon
// ---------------------------------------------------------------------------------------------------------------------------
function grupoEscolhido(d) { // o mesmo critério do simulacao/baixar.py: o jogo mais recente com pelo menos 8 golpes
  const g = {};
  for (const m of d.moves || []) for (const v of m.version_group_details || [])
    if (["level-up", "machine", "tutor", "egg"].includes(v.move_learn_method?.name)) (g[v.version_group.name] ||= new Set()).add(m.move.name);
  const nomes = Object.keys(g);
  return nomes.length ? ORDEM.find(x => g[x]?.size >= 8) || nomes.sort((a, b) => g[b].size - g[a].size)[0] : null;
}
const lerHabs = d => { const vistos = new Set(); return (d.abilities || []).slice().sort((a, b) => a.slot - b.slot).filter(a => !vistos.has(a.ability.name) && vistos.add(a.ability.name)).map(a => ({id: a.ability.name, nome: bonito(a.ability.name), oculta: !!a.is_hidden})); };
const lerTipos = d => (d.types || []).slice().sort((a, b) => a.slot - b.slot).map(t => cap(t.type.name));
const lerStats = d => { const b = {}; for (const s of d.stats || []) b[STATS[s.stat.name]] = s.base_stat; return b; };
const soma = b => ["hp", "atk", "def", "spa", "spd", "spe"].reduce((t, k) => t + (b[k] || 0), 0);

async function sugerir(api, slug) { // formas que existem na espécie, para ajudar a achar o slug certo
  const partes = slug.split("-");
  for (let n = partes.length - 1; n >= 1; n--) { const e = await api.json("pokemon-species/" + partes.slice(0, n).join("-")); if (e) return e.varieties.map(v => v.pokemon.name); }
  return [];
}

async function lerPokemon(api, item, opcoes) {
  const d = await api.json("pokemon/" + item.slug);
  if (!d) return {...item, erro: "não encontrado na PokéAPI", sugestoes: await sugerir(api, item.slug)};
  const esp = await api.json(relUrl(d.species.url));
  const nomeEsp = esp?.names?.find(n => n.language?.name === "en")?.name || null;
  const nomeCatalogo = d.is_default && nomeEsp ? nomeEsp : d.name.split("-").map(cap).join(" "); // = nomeOficial() do importar.js
  const grupo = grupoEscolhido(d), porNivel = new Set();
  for (const m of d.moves || []) if (m.version_group_details?.some(v => v.version_group.name === grupo && v.move_learn_method?.name === "level-up")) porNivel.add(m.move.name);
  const habilidades = lerHabs(d), tipos = lerTipos(d), base = lerStats(d);
  // megas (o importador também as cadastra sozinho)
  const megas = [];
  for (const v of (esp?.varieties || []).filter(v => ehMega(v.pokemon.name))) {
    const m = await api.json(relUrl(v.pokemon.url)); if (!m) continue;
    const h = lerHabs(m)[0] || null;
    megas.push({slug: v.pokemon.name, tipos: lerTipos(m), ...lerStats(m), habilidade: h ? {...h, ...estadoHabilidade(h.id)} : null});
  }
  // imagens (o jogo usa o GIF do Showdown na batalha e a arte oficial no catálogo)
  const s = d.sprites || {}, urls = {
    gifFrente: s.other?.showdown?.front_default || `${REPO}/other/showdown/${d.id}.gif`,
    gifCostas: s.other?.showdown?.back_default || `${REPO}/other/showdown/back/${d.id}.gif`,
    arte: s.other?.["official-artwork"]?.front_default || ""};
  const sprites = {urls, estaticaFrente: !!s.front_default, estaticaCostas: !!s.back_default, arte: !!urls.arte};
  if (opcoes.sprites) {
    sprites.gifFrenteOk = await api.existe(urls.gifFrente); sprites.gifCostasOk = await api.existe(urls.gifCostas);
    sprites.arteOk = urls.arte ? await api.existe(urls.arte) : false;
  }
  return {...item, id: d.id, nomeApi: d.name, padrao: !!d.is_default, nomeCatalogo, slugDoNome: slugDoJogo(nomeCatalogo),
    tipos, ...base, total: soma(base), altura: d.height, peso: d.weight, habilidades, megas, sprites, grupo,
    moves: (d.moves || []).map(m => m.move.name), porNivel: [...porNivel],
    especie: esp ? {nome: nomeEsp, formas: esp.varieties.map(v => v.pokemon.name), lendaria: !!esp.is_legendary, mitica: !!esp.is_mythical, difGenero: !!esp.has_gender_differences, trocaForma: !!esp.forms_switchable, geracao: esp.generation?.name || null} : null};
}

// ---------------------------------------------------------------------------------------------------------------------------
// Auditoria completa
// ---------------------------------------------------------------------------------------------------------------------------
export async function auditar({lista, api, sprites = true, catalogo = null, log = () => {}}) {
  const nomesCat = new Set((catalogo || []).map(p => chave(p.nome)));
  log(`Lendo ${lista.length} Pokémon…`);
  let feitos = 0;
  const lidos = await emParalelo(lista, 4, async it => { const r = await lerPokemon(api, it, {sprites}); log(`  ${++feitos}/${lista.length} ${it.slug}${r.erro ? "  ✗ " + r.erro : ""}`); return r; });
  const ok = lidos.filter(p => !p.erro), falhas = lidos.filter(p => p.erro);

  // golpes (cada um é consultado uma vez só)
  const slugsGolpes = [...new Set(ok.flatMap(p => p.moves))].sort();
  log(`Consultando ${slugsGolpes.length} golpes distintos…`);
  let g = 0;
  const golpes = {};
  await emParalelo(slugsGolpes, 8, async sl => {
    const d = await api.json("move/" + sl);
    golpes[sl] = d ? converterGolpe(d) : {id: sl, nome: bonito(sl), suportado: false, motivo: "não encontrado na PokéAPI", cat: null, poder: null, tipo: null, efeitos: []};
    if (++g % 50 === 0 || g === slugsGolpes.length) log(`  ${g}/${slugsGolpes.length} golpes`);
  });

  // habilidades (as de todos os Pokémon e das megas)
  const idsHab = [...new Set(ok.flatMap(p => [...p.habilidades.map(h => h.id), ...p.megas.map(m => m.habilidade?.id).filter(Boolean)]))].sort();
  const habilidades = {};
  for (const id of idsHab) {
    const e = estadoHabilidade(id);
    let efeito = null;
    if (e.estado === "nao" || MEC_HAB[id]) { const a = await api.json("ability/" + id); efeito = a?.effect_entries?.find(x => x.language?.name === "en")?.short_effect || a?.flavor_text_entries?.find(x => x.language?.name === "en")?.flavor_text || null; }
    habilidades[id] = {id, nome: bonito(id), ...e, efeito, mecanica: MEC_HAB[id] || null, pokemons: []};
  }

  // análise de cada Pokémon
  for (const p of ok) {
    const doc = sl => golpes[sl];
    const sup = p.moves.filter(sl => doc(sl).suportado), nao = p.moves.filter(sl => !doc(sl).suportado);
    const aprende = sup.map(sl => { const m = doc(sl); return {nome: m.nome, tipo: m.tipo, cat: m.cat, poder: m.poder ?? null, precisao: m.precisao ?? null, prioridade: m.prioridade || 0}; }).sort((a, b) => a.nome.localeCompare(b.nome));
    const nota = m => m.poder * (p.tipos.includes(m.tipo) ? 1.5 : 1) * (m.precisao ?? 100) / 100;
    const mv = aprende.filter(m => m.cat !== "status" && m.poder > 0 && !EVITAR.includes(m.nome.toLowerCase().replace(/ /g, "-"))).sort((a, b) => nota(b) - nota(a)).slice(0, 4);
    const padraoImportador = mv.length ? mv : aprende.slice(0, 4); // sem golpe de dano (Ditto), o importador usa os de status
    p.golpes = {total: p.moves.length, suportados: sup.length, dano: aprende.filter(m => m.cat !== "status").length, padrao: padraoImportador.map(m => m.nome),
      semSuporte: nao.map(sl => { const m = doc(sl); return {id: sl, nome: m.nome, motivo: m.motivo, tipo: m.tipo, cat: m.cat, poder: m.poder ?? null, porNivel: p.porNivel.includes(sl)}; })
        .sort((a, b) => Number(b.porNivel) - Number(a.porNivel) || (b.poder || 0) - (a.poder || 0))};
    p.golpes.caracteristicosSemSuporte = p.golpes.semSuporte.filter(m => m.porNivel);
    p.importavel = padraoImportador.length > 0; // o importar.js recusa Pokémon sem nenhum golpe suportado
    p.catalogoPrevia = {nome: p.nomeCatalogo, tipos: p.tipos, hp: p.hp, atk: p.atk, def: p.def, spa: p.spa, spd: p.spd, spe: p.spe, mv: padraoImportador, aprende, habilidades: p.habilidades.map(({id, nome, oculta}) => ({id, nome, oculta})),
      podeMega: p.megas.length > 0, megas: p.megas.map(m => ({nome: "Mega " + p.nomeCatalogo + (/-[xy]$/.test(m.slug) ? " " + m.slug.slice(-1).toUpperCase() : ""), slug: m.slug, tipos: m.tipos, hp: m.hp, atk: m.atk, def: m.def, spa: m.spa, spd: m.spd, spe: m.spe, habilidade: m.habilidade && {id: m.habilidade.id, nome: m.habilidade.nome}}))};
    p.habilidades = p.habilidades.map(h => ({...h, ...estadoHabilidade(h.id)}));
    for (const h of p.habilidades) habilidades[h.id]?.pokemons.push(p.rotulo);
    for (const m of p.megas) if (m.habilidade) habilidades[m.habilidade.id]?.pokemons.push(`${p.rotulo} (mega)`);
    // alertas
    const A = p.alertas = [];
    if (!p.importavel) A.push({n: "erro", t: "O importador recusaria este Pokémon: nenhum golpe suportado para montar o conjunto padrão."});
    else if (p.golpes.dano < 4) A.push({n: "atencao", t: `Só ${p.golpes.dano} golpe(s) de dano suportado(s) (o jogo escolhe 4 como padrão).`});
    for (const h of p.habilidades) {
      if (h.estado === "nao") A.push({n: "motor", t: `Habilidade ${h.nome}${h.oculta ? " (oculta)" : ""} ainda sem efeito no motor.`});
      if (MEC_HAB[h.id]) A.push({n: "motor", t: `${h.nome}: ${MEC_HAB[h.id]}`});
    }
    for (const sl of p.moves) if (MEC_GOLPE[sl]) A.push({n: "motor", t: `${doc(sl).nome}: ${MEC_GOLPE[sl]}`});
    if (p.golpes.caracteristicosSemSuporte.length) A.push({n: "atencao", t: `Golpes aprendidos por nível que o motor não suporta: ${p.golpes.caracteristicosSemSuporte.map(m => `${m.nome} (${m.motivo})`).join("; ")}.`});
    for (const m of p.megas) if (m.habilidade?.estado === "nao") A.push({n: "motor", t: `Mega ${m.slug}: habilidade ${m.habilidade.nome} sem efeito no motor.`});
    // nome, lendário, sprites, catálogo
    p.nomeBateComSlug = p.slugDoNome === p.nomeApi || (p.padrao && p.nomeApi.startsWith(p.slugDoNome));
    if (!p.nomeBateComSlug) A.push({n: "atencao", t: `O nome "${p.nomeCatalogo}" vira o slug "${p.slugDoNome}", mas na PokéAPI o Pokémon é "${p.nomeApi}": digitar esse nome no importador (ou buscar a imagem) pode pegar outra forma.`});
    p.lendario = ehLendario(p.nomeCatalogo); p.missao = ehMissao(p.nomeCatalogo);
    if (p.lendario) A.push({n: "atencao", t: `O jogo trata "${p.nomeCatalogo}" como LENDÁRIO (a lista LENDARIOS casa pelo começo do nome, então vale também para as formas): não sairia em ginásio nem em sorteios normais.`});
    if (p.especie && (p.especie.lendaria || p.especie.mitica) && !p.lendario) A.push({n: "info", t: `Na PokéAPI a espécie é ${p.especie.mitica ? "mítica" : "lendária"}, mas o jogo NÃO a trata como lendária (não está em LENDARIOS).`});
    const sp = p.sprites;
    if (sp.gifFrenteOk === false || sp.gifCostasOk === false) A.push({n: "atencao", t: `Sem GIF animado do Showdown (${[sp.gifFrenteOk === false && "frente", sp.gifCostasOk === false && "costas"].filter(Boolean).join(" e ")}); a batalha usaria a imagem parada${sp.estaticaFrente && sp.estaticaCostas ? "" : " (e ela também falta)"}.`});
    if (sp.arteOk === false || (!sp.arte && sp.arteOk === undefined)) A.push({n: "atencao", t: "Sem arte oficial para o catálogo."});
    p.jaNoCatalogo = nomesCat.has(chave(p.nomeCatalogo)) || nomesCat.has(chave(p.nomeApi));
    if (p.jaNoCatalogo) A.push({n: "info", t: "Já existe no catálogo informado."});
  }
  // comparação de transformações com a forma base
  const porSlug = Object.fromEntries(ok.map(p => [p.slug, p]));
  const transformacoes = [];
  for (const p of ok.filter(p => BASE_DA_TRANSFORMACAO[p.slug])) {
    const b = porSlug[BASE_DA_TRANSFORMACAO[p.slug]]; if (!b) continue;
    transformacoes.push({forma: p.rotulo, base: b.rotulo, tiposBase: b.tipos, tiposForma: p.tipos, base_: ["hp", "atk", "def", "spa", "spd", "spe"].map(k => [k, b[k], p[k]])});
  }
  return {geradoEm: new Date().toISOString(), pokemons: ok, falhas, golpes, habilidades, transformacoes, sprites};
}

// ---------------------------------------------------------------------------------------------------------------------------
// Relatórios
// ---------------------------------------------------------------------------------------------------------------------------
const celula = s => String(s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
const tabela = (cab, linhas) => linhas.length ? [`| ${cab.join(" | ")} |`, `|${cab.map(() => "---").join("|")}|`, ...linhas.map(l => `| ${l.map(celula).join(" | ")} |`)].join("\n") : "_nenhum_";
const ICONE = {erro: "⛔", motor: "🔧", atencao: "⚠️", info: "ℹ️"};

export function relatorioMd(R) {
  const P = R.pokemons, L = [];
  const comAlerta = n => P.filter(p => p.alertas.some(a => a.n === n)).length;
  L.push(`# Auditoria dos Pokémon novos`, "", `Gerado em ${R.geradoEm}. ${P.length} Pokémon lidos da PokéAPI${R.falhas.length ? `, **${R.falhas.length} não encontrados**` : ""}. Cada veredito de golpe e de habilidade usa o código real do jogo (\`conversor.js\` e \`habilidades.js\`).`, "");
  L.push(`**Resumo:** ⛔ ${comAlerta("erro")} que o importador recusaria · 🔧 ${comAlerta("motor")} com algo a fazer no motor · ⚠️ ${comAlerta("atencao")} com pontos de atenção.`, "");
  L.push(`## Visão geral`, "", tabela(["Pokémon", "Slug PokéAPI", "Nome no catálogo", "Tipos", "Total", "Habilidades", "Golpes ok/total", "Dano", "GIF", "Alertas"],
    P.map(p => [p.rotulo + (p.duvida ? " (?)" : "") + (p.transformacao ? " (transformação)" : ""), p.slug, p.nomeCatalogo, p.tipos.join("/"), p.total,
      p.habilidades.map(h => `${h.nome}${h.oculta ? "*" : ""} ${h.estado === "ok" ? "✔" : h.estado === "parcial" ? "◐" : h.estado === "nao" ? "⚠" : "∅"}`).join(", "),
      `${p.golpes.suportados}/${p.golpes.total}`, p.golpes.dano, p.sprites.gifFrenteOk === undefined ? "?" : p.sprites.gifFrenteOk && p.sprites.gifCostasOk ? "✔" : "✗",
      [...new Set(p.alertas.map(a => ICONE[a.n]))].join(" ")])), "", "_* = habilidade oculta · ✔ funciona · ◐ em parte · ⚠ sem efeito no motor · ∅ não se aplica ao jogo_", "");

  const hs = Object.values(R.habilidades).sort((a, b) => b.pokemons.length - a.pokemons.length);
  L.push(`## 1. Habilidades que o motor ainda não faz`, "", tabela(["Habilidade", "Quem tem", "O que faz (PokéAPI)"], hs.filter(h => h.estado === "nao").map(h => [h.nome, h.pokemons.join(", "), h.efeito || "—"])), "");
  const parc = hs.filter(h => ["parcial", "itens", "dupla", "pp", "na"].includes(h.estado));
  L.push(`Habilidades que existem mas não fazem efeito pleno aqui (parciais ou sem sentido neste jogo):`, "", tabela(["Habilidade", "Estado", "Quem tem", "Nota"], parc.map(h => [h.nome, h.texto, h.pokemons.join(", "), h.nota])), "");
  const mec = hs.filter(h => h.mecanica);
  L.push(`## 2. Mecânicas que vão além de "adicionar o Pokémon"`, "", tabela(["Habilidade/golpe", "Quem", "O que o motor teria que fazer"], [
    ...mec.map(h => [h.nome, h.pokemons.join(", "), h.mecanica]),
    ...Object.entries(MEC_GOLPE).map(([sl, t]) => [R.golpes[sl]?.nome || sl, P.filter(p => p.moves.includes(sl)).map(p => p.rotulo).join(", "), t]).filter(l => l[1])]), "");
  if (R.transformacoes.length) {
    L.push(`### Transformações em batalha: forma base × forma transformada`, "");
    for (const t of R.transformacoes) L.push(`**${t.base} → ${t.forma}** · tipos ${t.tiposBase.join("/")} → ${t.tiposForma.join("/")}`, "", tabela(["", "HP", "Atq", "Def", "AtqEsp", "DefEsp", "Vel"], [["base", ...t.base_.map(x => x[1])], ["transformada", ...t.base_.map(x => x[2])]]), "");
  }
  // golpes
  const usados = {};
  for (const p of P) for (const m of p.golpes.semSuporte) (usados[m.id] ||= {m, quem: [], nivel: []}).quem.push(p.rotulo), m.porNivel && usados[m.id].nivel.push(p.rotulo);
  const lista = Object.values(usados);
  const porMotivo = {}; for (const u of lista) (porMotivo[u.m.motivo] ||= []).push(u);
  L.push(`## 3. Golpes sem suporte no motor`, "", `${lista.length} golpes distintos entre os ${Object.keys(R.golpes).length} consultados. O jogo simplesmente não oferece esses golpes (não quebra), mas se o Pokémon os tem como característicos vale decidir se implementamos.`, "");
  L.push(`### Característicos (aprendidos por nível na geração mais recente)`, "", tabela(["Golpe", "Motivo", "Poder", "Quem aprende por nível"], lista.filter(u => u.nivel.length).sort((a, b) => b.nivel.length - a.nivel.length).map(u => [u.m.nome, u.m.motivo, u.m.poder ?? "—", u.nivel.join(", ")])), "");
  L.push(`### Todos, por motivo`, "");
  for (const [motivo, us] of Object.entries(porMotivo).sort((a, b) => b[1].length - a[1].length)) L.push(`- **${motivo}** (${us.length}): ${us.sort((a, b) => b.quem.length - a.quem.length).map(u => `${u.m.nome} [${u.quem.length}]`).join(", ")}`);
  L.push("", "_[n] = quantos Pokémon da lista aprendem o golpe._", "");
  // nomes e lendários
  L.push(`## 4. Nomes, lendários e catálogo`, "", tabela(["Pokémon", "Nome no catálogo", "Digitar no importador", "Slug do nome bate?", "Lendário no jogo?", "Missão?", "Espécie na PokéAPI", "Já no catálogo?"],
    P.map(p => [p.rotulo, p.nomeCatalogo, p.nomeCatalogo, p.nomeBateComSlug ? "✔" : `✗ (${p.slugDoNome} ≠ ${p.nomeApi})`, p.lendario ? "SIM" : "não", p.missao ? "SIM" : "não",
      p.especie ? (p.especie.mitica ? "mítica" : p.especie.lendaria ? "lendária" : "comum") : "?", p.jaNoCatalogo ? "sim" : "não"])), "");
  // sprites
  const semGif = P.filter(p => p.sprites.gifFrenteOk === false || p.sprites.gifCostasOk === false);
  L.push(`## 5. Imagens`, "", semGif.length ? tabela(["Pokémon", "GIF frente", "GIF costas", "Arte oficial", "Imagem parada frente/costas"], semGif.map(p => [p.rotulo, p.sprites.gifFrenteOk, p.sprites.gifCostasOk, p.sprites.arteOk, `${p.sprites.estaticaFrente}/${p.sprites.estaticaCostas}`])) : "Todos têm GIF animado (ou as imagens não foram conferidas).", "");
  // por Pokémon
  L.push(`## 6. Detalhes por Pokémon`, "");
  for (const p of P) {
    L.push(`### ${p.rotulo}${p.duvida ? " (?)" : ""}${p.transformacao ? " — transformação em batalha" : ""}  \`${p.slug}\` #${p.id}`, "",
      `${p.tipos.join("/")} · HP ${p.hp} Atq ${p.atk} Def ${p.def} AtqEsp ${p.spa} DefEsp ${p.spd} Vel ${p.spe} (total ${p.total}) · ${p.altura / 10} m · ${p.peso / 10} kg`, "",
      `- **Habilidades:** ${p.habilidades.map(h => `${h.nome}${h.oculta ? " (oculta)" : ""} — ${h.texto}`).join("; ")}`,
      `- **Golpes:** ${p.golpes.suportados} suportados de ${p.golpes.total} (${p.golpes.dano} de dano). Padrão que o importador montaria: ${p.golpes.padrao.join(", ") || "**nenhum**"}`);
    if (p.megas.length) L.push(`- **Megas:** ${p.megas.map(m => `${m.slug} (${m.tipos.join("/")}${m.habilidade ? `, ${m.habilidade.nome} ${m.habilidade.estado === "ok" ? "✔" : "⚠"}` : ""})`).join("; ")}`);
    if (p.especie) L.push(`- **Espécie:** formas ${p.especie.formas.join(", ")}${p.especie.difGenero ? " · tem diferenças de gênero" : ""}${p.especie.trocaForma ? " · troca de forma" : ""} · ${p.especie.geracao || ""}`);
    for (const a of p.alertas) L.push(`- ${ICONE[a.n]} ${a.t}`);
    L.push("");
  }
  if (R.falhas.length) L.push(`## Não encontrados na PokéAPI`, "", ...R.falhas.map(f => `- **${f.rotulo}** (\`${f.slug}\`): ${f.erro}.${f.sugestoes?.length ? " Formas que a espécie tem: " + f.sugestoes.join(", ") : ""}`), "");
  return L.join("\n");
}

export function planilhas(R) {
  const pokes = csv(["Pokémon", "Slug", "Nome no catálogo", "Tipos", "HP", "Atq", "Def", "AtqEsp", "DefEsp", "Vel", "Habilidades", "Golpes suportados", "Golpes total", "Golpes de dano", "Importável", "Lendário no jogo", "GIF ok", "Alertas"],
    R.pokemons.map(p => [p.rotulo, p.slug, p.nomeCatalogo, p.tipos.join("/"), p.hp, p.atk, p.def, p.spa, p.spd, p.spe, p.habilidades.map(h => `${h.nome} [${h.estado}]`).join(", "), p.golpes.suportados, p.golpes.total, p.golpes.dano, p.importavel ? "sim" : "NÃO", p.lendario ? "sim" : "não",
      p.sprites.gifFrenteOk === undefined ? "?" : p.sprites.gifFrenteOk && p.sprites.gifCostasOk ? "sim" : "NÃO", p.alertas.map(a => a.t).join(" | ")]));
  const quem = {}; for (const p of R.pokemons) for (const sl of p.moves) (quem[sl] ||= []).push(p.rotulo + (p.porNivel.includes(sl) ? "*" : ""));
  const golpes = csv(["Golpe", "Slug", "Suportado", "Motivo", "Tipo", "Categoria", "Poder", "Precisão", "Quantos Pokémon", "Quem (* = por nível)"],
    Object.entries(R.golpes).sort((a, b) => Number(a[1].suportado) - Number(b[1].suportado) || a[0].localeCompare(b[0])).map(([sl, m]) => [m.nome, sl, m.suportado ? "sim" : "NÃO", m.motivo || "", m.tipo || "", m.cat || "", m.poder ?? "", m.precisao ?? "", (quem[sl] || []).length, (quem[sl] || []).join(", ")]));
  const habs = csv(["Habilidade", "Estado no motor", "Nota", "O que faz (PokéAPI)", "Quem tem"], Object.values(R.habilidades).map(h => [h.nome, h.texto, h.nota, h.efeito || "", h.pokemons.join(", ")]));
  return {pokes, golpes, habs};
}

// ---------------------------------------------------------------------------------------------------------------------------
// Linha de comando
// ---------------------------------------------------------------------------------------------------------------------------
async function principal(argv) {
  const args = argv.slice(2);
  if (args.includes("--ajuda") || args.includes("--help") || args.includes("-h")) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 11).map(l => l.replace(/^\/\/ ?/, "")).join("\n")); return; }
  const op = {refazer: false, sprites: true, saida: "auditoria", catalogo: null}, pos = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--refazer") op.refazer = true;
    else if (args[i] === "--sem-sprites") op.sprites = false;
    else if (args[i] === "--saida") op.saida = args[++i];
    else if (args[i] === "--catalogo") op.catalogo = args[++i];
    else pos.push(args[i]);
  }
  let lista;
  if (!pos.length) lista = lerLista(LISTA);
  else if (pos.length === 1 && fs.existsSync(pos[0])) lista = lerLista(fs.readFileSync(pos[0], "utf8"));
  else lista = lerLista(pos.join("\n"));
  let catalogo = null;
  const cand = op.catalogo || path.join(AQUI, "simulacao", "dados.json");
  if (fs.existsSync(cand)) { try { const j = JSON.parse(fs.readFileSync(cand, "utf8")); catalogo = Array.isArray(j) ? j : j.pokemons; console.log(`Catálogo de referência: ${cand} (${catalogo.length} Pokémon)`); } catch(e) { console.log("Não consegui ler o catálogo de referência: " + e.message); } }
  if (typeof fetch !== "function") { console.error("Precisa do Node 18 ou mais novo (comando: node --version)."); process.exit(1); }
  const api = criarApi({cacheDir: path.join(AQUI, ".cache-auditoria"), refazer: op.refazer});
  const R = await auditar({lista, api, sprites: op.sprites, catalogo, log: m => console.log(m)});
  const dir = path.resolve(AQUI, op.saida); fs.mkdirSync(dir, {recursive: true});
  const pl = planilhas(R);
  fs.writeFileSync(path.join(dir, "auditoria.md"), relatorioMd(R));
  fs.writeFileSync(path.join(dir, "auditoria.json"), JSON.stringify(R, null, 1));
  fs.writeFileSync(path.join(dir, "pokemons.csv"), pl.pokes); fs.writeFileSync(path.join(dir, "golpes.csv"), pl.golpes); fs.writeFileSync(path.join(dir, "habilidades.csv"), pl.habs);
  console.log(`\nPronto! ${R.pokemons.length} Pokémon auditados${R.falhas.length ? `, ${R.falhas.length} não encontrados (${R.falhas.map(f => f.slug).join(", ")})` : ""}.\nArquivos em ${dir}:\n  auditoria.md  (leia este primeiro)\n  auditoria.json (todos os dados)\n  pokemons.csv · golpes.csv · habilidades.csv (abrem no Excel)`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) principal(process.argv).catch(e => { console.error("\nErro: " + (e.stack || e)); process.exit(1); });
