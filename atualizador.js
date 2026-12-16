// Núcleo das páginas "Adicionar os Pokémon novos" (adicionar-novos.html) e "Atualizar tudo" (atualizar-tudo.html).
// Não fala com o Firebase: recebe `salvar` e a coleção de golpes (porId) de quem chama, então dá para testar com dados de mentira.
import { slug } from "./imagem.js";
import { valid } from "./common.js";
import { buscarMegas, buscarFormaBatalha } from "./megas.js";
import { lerHabilidadesApi } from "./habilidadesapi.js";
import { HAB_NAO_SE_APLICAM } from "./habilidades.js";

const API = "https://pokeapi.co/api/v2/";
const STATS = {hp: "hp", attack: "atk", defense: "def", "special-attack": "spa", "special-defense": "spd", speed: "spe"};
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const EVITAR = ["explosion", "self-destruct", "misty-explosion"]; // golpes que derrotam quem usa: não servem de golpe padrão
const dormir = ms => new Promise(r => setTimeout(r, ms));
export const ESPERA = {ms: 600}; // os testes zeram

// pede à PokéAPI e repete se a conexão falhar (404 = não existe, sem repetir)
async function pegar(url) {
  for (let t = 0; t < 4; t++) {
    try { const r = await fetch(url); if (r.ok || r.status === 404) return r; } catch(e) {}
    await dormir(ESPERA.ms * 2 ** t);
  }
  throw new Error("a PokéAPI não respondeu (" + url + ")");
}
export async function buscarPokemon(nome) {
  const s = slug(nome);
  let r = await pegar(API + "pokemon/" + s);
  if (!r.ok) { // espécies com várias formas: usa a forma padrão
    const e = await pegar(API + "pokemon-species/" + s), v = e.ok ? (await e.json()).varieties.find(v => v.is_default) : null;
    r = v ? await pegar(v.pokemon.url) : null;
  }
  if (!r || !r.ok) throw new Error("não encontrado na PokéAPI");
  return r.json();
}
export async function nomeOficial(d) { // mesmo critério do importar.js
  if (d.is_default) { try { const e = await (await pegar(d.species.url)).json(), n = e.names.find(x => x.language.name === "en")?.name; if (n) return n; } catch(e) {} }
  return d.name.split("-").map(cap).join(" ");
}
export const lerTipos = d => d.types.slice().sort((a, b) => a.slot - b.slot).map(t => cap(t.type.name));
export const lerBase = d => { const b = {}; for (const s of d.stats) b[STATS[s.stat.name]] = s.base_stat; return b; };

// Golpes que o Pokémon aprende E que o motor sabe fazer. porId = coleção "golpes" já sincronizada ({"nome-na-pokeapi": documento}).
export function golpesSuportados(d, porId) {
  const mapa = new Map();
  for (const sl of new Set(d.moves.map(m => m.move.name))) {
    const c = porId[sl];
    if (c?.suportado && c.nome) mapa.set(c.nome.toLowerCase(), {nome: c.nome, tipo: c.tipo, cat: c.cat, poder: c.poder ?? null, precisao: c.precisao ?? null, prioridade: c.prioridade || 0});
  }
  return [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome));
}
// os 4 golpes de dano com melhor nota (poder, bônus de mesmo tipo e precisão); sem nenhum (Ditto), os primeiros de status
export function golpesPadrao(aprende, tipos) {
  const nota = m => m.poder * (tipos.includes(m.tipo) ? 1.5 : 1) * (m.precisao ?? 100) / 100;
  const mv = aprende.filter(m => m.cat !== "status" && m.poder > 0 && !EVITAR.includes(m.nome.toLowerCase().replace(/ /g, "-"))).sort((a, b) => nota(b) - nota(a)).slice(0, 4);
  return mv.length ? mv : aprende.slice(0, 4);
}
// tira as habilidades que não fazem sentido neste jogo (nunca deixa o Pokémon sem habilidade)
export const habilidadesDoJogo = hs => { const ok = hs.filter(h => !HAB_NAO_SE_APLICAM.includes(h.id)); return ok.length ? ok : hs; };
async function habilidadesDasMegas(megas) {
  const saida = [];
  for (const m of megas) {
    let h = null;
    try { const r = await pegar(API + "pokemon/" + m.slug); if (r.ok) h = lerHabilidadesApi(await r.json())[0] || null; } catch(e) {}
    saida.push(h ? {...m, habilidade: {id: h.id, nome: h.nome}} : m);
  }
  return saida;
}

// Pokémon completo, no formato do catálogo: tipos, atributos, peso, golpes, megas (com habilidade), forma de batalha e habilidades.
export async function montarPokemon(d, oficial, porId) {
  const tipos = lerTipos(d), aprende = golpesSuportados(d, porId);
  const mega = await buscarMegas(oficial).catch(() => ({podeMega: false, megas: []}));
  const forma = await buscarFormaBatalha(d.name);
  return {nome: oficial, tipos, ...lerBase(d), peso: d.weight, mv: golpesPadrao(aprende, tipos), aprende, podeMega: !!mega.podeMega,
    megas: mega.megas?.length ? await habilidadesDasMegas(mega.megas) : [], ...forma, habilidades: habilidadesDoJogo(lerHabilidadesApi(d))};
}

// Atualiza um Pokémon que já está no catálogo SEM mexer no que foi cadastrado à mão: nome, tipos e atributos ficam como estão.
// Refaz: lista de golpes, peso, megas, forma de batalha e (só se faltarem) habilidades. Os golpes escolhidos ficam, menos os que o motor não faz mais.
export async function atualizarExistente(p, porId) {
  const d = await buscarPokemon(p.nome), novo = await montarPokemon(d, p.nome, porId);
  const por = new Map(novo.aprende.map(m => [m.nome.toLowerCase(), m]));
  const mv = (p.mv || []).map(m => por.get(m.nome.toLowerCase())).filter(Boolean), qtd = Math.max(1, (p.mv || []).length), avisos = [];
  for (const m of novo.mv) if (mv.length < qtd && !mv.some(x => x.nome === m.nome)) mv.push(m);
  const perdidos = (p.mv || []).filter(m => !por.has(m.nome.toLowerCase())).map(m => m.nome);
  if (perdidos.length) avisos.push(`golpe(s) que o motor não faz foram trocados: ${perdidos.join(", ")}`);
  const megas = novo.megas.length || !p.megas?.length ? novo.megas : p.megas; // se a consulta das megas falhou, fica o que já existia
  const campos = {aprende: novo.aprende, mv, peso: novo.peso, podeMega: megas.length ? true : !!novo.podeMega, megas, habilidades: p.habilidades?.length ? p.habilidades : novo.habilidades};
  if (novo.formaBatalha) campos.formaBatalha = novo.formaBatalha;
  const final = {...p, ...campos}, mudou = Object.keys(campos).some(k => JSON.stringify(campos[k]) !== JSON.stringify(p[k]));
  if (!valid(final)) avisos.push("ficou sem golpe de dano suportado");
  return {final, mudou, avisos};
}

export async function emParalelo(itens, n, fn) {
  const fila = [...itens.entries()], saida = new Array(itens.length);
  await Promise.all(Array.from({length: Math.min(n, itens.length)}, async () => { while (fila.length) { const [i, x] = fila.shift(); saida[i] = await fn(x, i); } }));
  return saida;
}
const emSerie = () => { let t = Promise.resolve(); return f => (t = t.then(f, f)); }; // as gravações no catálogo andam uma de cada vez

// O motor já sabe os golpes novos? (a coleção "golpes" precisa ser sincronizada depois de atualizar o conversor)
export const golpesEmDia = porId => !!(porId["metronome"]?.suportado && porId["transform"]?.suportado && porId["last-respects"]?.suportado);

export async function atualizarCatalogo({lista, porId, salvar, log = () => {}, paralelo = 4}) {
  const res = {atualizados: 0, iguais: 0, falhas: [], avisos: []}, serie = emSerie(); let feitos = 0;
  await emParalelo(lista, paralelo, async p => {
    try {
      const {final, mudou, avisos} = await atualizarExistente(p, porId);
      if (mudou) { await serie(() => salvar(final, p.id)); res.atualizados++; } else res.iguais++;
      res.avisos.push(...avisos.map(a => `${p.nome}: ${a}`));
    } catch(e) { res.falhas.push(`${p.nome} (${e.message})`); }
    if (++feitos % 10 === 0 || feitos === lista.length) log(`  ${feitos}/${lista.length} Pokémon`);
  });
  return res;
}

export async function adicionarNovos({itens, existentes, porId, salvar, log = () => {}, paralelo = 3}) {
  const res = {novos: [], ignorados: [], falhas: []}, serie = emSerie(), nomes = new Set(existentes.map(p => p.nome.toLowerCase())); let feitos = 0;
  await emParalelo(itens, paralelo, async it => {
    try {
      const d = await buscarPokemon(it.slug), oficial = await nomeOficial(d);
      if (nomes.has(oficial.toLowerCase())) { res.ignorados.push(oficial); log(`  ${oficial}: já estava no catálogo.`); }
      else {
        nomes.add(oficial.toLowerCase());
        const p = await montarPokemon(d, oficial, porId);
        if (!valid(p)) throw new Error("não há golpe suportado para montar o Pokémon");
        await serie(() => salvar(p, undefined));
        res.novos.push(oficial);
        log(`  ${oficial}: ${p.tipos.join("/")} · ${p.aprende.length} golpes (${p.mv.map(m => m.nome).join(", ")})${p.formaBatalha ? " · forma de batalha: " + p.formaBatalha.nome : ""}${p.megas.length ? " · " + p.megas.length + " mega(s)" : ""}`);
      }
    } catch(e) { res.falhas.push(`${it.rotulo} (${e.message})`); log(`  ${it.rotulo}: FALHOU (${e.message})`); }
    feitos++;
  });
  return res;
}
