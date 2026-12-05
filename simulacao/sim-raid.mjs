// Simulador da Raid: usa o código REAL do jogo (salas.js, motor.js, bot) com dados reais da PokéAPI.
// Rode de dentro da pasta simulacao/:  node sim-raid.mjs .. [batalhas-por-chefe] [nivel] [chefes separados por vírgula] [categorias]
// ex.: node sim-raid.mjs .. 6 50   |   node sim-raid.mjs .. 8 100 Zapdos,Dialga dedicada,generica   |   DETALHE=1 mostra a vitória por chefe, DEBUG=1 narra cada rodada
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";
const PROJ = path.resolve(process.argv[2] || ".."), N = +(process.argv[3] || 4), NIVEL = +(process.argv[4] || 50);
const SO_CHEFES = (process.argv[5] || "").split(",").filter(Boolean), CATS = (process.argv[6] || "aleatoria,generica,parcial,dedicada").split(",");
const imp = f => import(pathToFileURL(path.join(PROJ, f)).href);

const store = new Map();
globalThis.localStorage = {getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k)};
globalThis.location = {search: ""};
Object.defineProperty(globalThis, "navigator", {value: {onLine: false}, configurable: true});

const {gravarCache} = await imp("cache.js"), armazem = await imp("armazem.js"), S = await imp("salas.js"), {converterGolpe} = await imp("conversor.js");
const {slugGolpe} = await imp("golpesapi.js"), {danoEsperado, notasGolpes} = await imp("botia.js"), {precisaTrocar, ativoDe} = await imp("motor.js");
const {multTipo} = await imp("common.js"), {golpesDeChefe} = await imp("bot.js"), {RAID, LIMITE_ITENS_RAID} = await imp("raid.js").then(m => ({RAID: m.RAID, LIMITE_ITENS_RAID: m.LIMITE_ITENS_RAID}));
const {habilidadeEscolhida} = await imp("habilidades.js");

// ---------- dados reais -> catálogo do jogo (mesmo caminho do "Sincronizar golpes") ----------
const D = JSON.parse(fs.readFileSync(new URL("./dados.json", import.meta.url)));
const cap = s => s.split("-").map(w => w[0].toUpperCase() + w.slice(1)).join("-"), cap1 = s => s[0].toUpperCase() + s.slice(1);
const mapa = {}, docPorApi = {};
for (const [k, api] of Object.entries(D.golpes)) {
  if (api.meta?.category?.name) api.meta.category.name = api.meta.category.name.replace(/^(damage)-(raise|lower|ailment|heal)$/, "$1+$2"); // o repositório api-data escreve com hífen; a PokéAPI real (que o jogo usa) com "+"
  const doc = converterGolpe(api); if (!doc.suportado) continue;
  docPorApi[k] = doc; mapa[doc.nome] = doc; await gravarCache("golpe:" + slugGolpe(doc.nome), doc);
}
const catalogo = D.pokemons.map(p => ({id: String(p.id), nome: p.boss ? p.nome : cap(p.nome), tipos: p.tipos.map(cap1), hp: p.hp, atk: p.atk, def: p.def, spa: p.spa, spd: p.spd, spe: p.spe, megas: [],
  habilidades: p.habilidades.map(h => ({id: h.id, nome: h.nome, oculta: h.oculta})),
  aprende: p.aprende.filter(n => docPorApi[n]).map(n => { const d = docPorApi[n]; return {nome: d.nome, tipo: d.tipo, cat: d.cat, poder: d.poder, precisao: d.precisao, prioridade: d.prioridade || 0}; })}))
  .filter(p => p.aprende.length >= 4);
await gravarCache("catalogo", catalogo);
const bosses = catalogo.filter((p, i) => D.pokemons.find(x => String(x.id) === p.id)?.boss);
const pool = catalogo.filter(p => !bosses.includes(p));
localStorage.setItem("pbb_user", JSON.stringify({nick: "Sim", chave: "sim"}));

// ---------- montagem de equipes ----------
const sorteia = a => a[Math.floor(Math.random() * a.length)], emb = a => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
const efT = (tipoAtk, tipos) => tipos.reduce((a, t) => a * multTipo(tipoAtk, t), 1);
const FEIO = new Set(["recarga", "carga", "explodir", "furia", "falhaSe", "requisito", "danofixo", "perdeTipo", "glaive", "futuro", "atkAlvo", "usaDef", "poderPorHp", "poderPorEstagios", "poderPorGolpes"]);
const dmgMoves = p => p.aprende.filter(m => m.poder > 0 && m.cat !== "status" && !(mapa[m.nome]?.efeitos || []).some(e => FEIO.has(e.t)));
const forca = (p, m, tiposAlvo) => m.poder * ((m.precisao ?? 100) / 100) * (p.tipos.includes(m.tipo) ? 1.5 : 1) * (m.cat === "fisico" ? p.atk : p.spa) / 100 * (tiposAlvo ? efT(m.tipo, tiposAlvo) : 1);
function melhores(p, tiposAlvo) { // 4 golpes de dano: os mais fortes, tipos diferentes
  const c = dmgMoves(p).map(m => ({m, n: forca(p, m, tiposAlvo)})).sort((a, b) => b.n - a.n), r = [];
  for (const x of c) if (r.length < 4 && !r.some(y => y.tipo === x.m.tipo)) r.push(x.m);
  for (const x of c) if (r.length < 4 && !r.includes(x.m)) r.push(x.m);
  return r;
}
const setup = p => { // melhor golpe de preparação para o lado forte do Pokémon (Swords Dance, Nasty Plot, Calm Mind, Dragon Dance...)
  const stat = p.atk >= p.spa ? "atk" : "spa", forte = Math.max(p.atk, p.spa);
  if (forte < 80) return null;
  const c = p.aprende.filter(m => m.cat === "status").map(m => ({m, n: (mapa[m.nome]?.efeitos || []).filter(e => e.t === "estagio" && e.alvo === "self" && e.stat === stat && e.n > 0).reduce((a, e) => a + e.n, 0)})).filter(x => x.n >= 1).sort((a, b) => b.n - a.n);
  return c[0]?.m || null;
};
const mkEquipe = (lista, tiposAlvo, comSetup = false) => lista.map(p => { let mv = melhores(p, tiposAlvo); const st = comSetup ? setup(p) : null; if (st) mv = [...mv.slice(0, 3), st]; return {...p, mv, ivs: null, nivel: NIVEL, shiny: false, habilidade: habilidadeEscolhida(p, {}), item: null}; });
const aleatoria = () => emb(pool).slice(0, 6).map(p => ({...p, mv: emb(dmgMoves(p)).slice(0, 4), ivs: null, nivel: NIVEL, shiny: false, habilidade: habilidadeEscolhida(p, {}), item: null}));
const generica = () => mkEquipe(emb(pool).slice(0, 6), null);
async function movesDoChefe(b) { const m2 = {}; const mv = await golpesDeChefe({...b, atk: b.atk, spa: b.spa}, m2); return mv || []; }
async function dedicada(b, k = 6) { // os k melhores contra ESTE chefe (ataque super efetivo + resistência aos golpes dele + resistência física/especial)
  const bm = await movesDoChefe(b), pesos = bm.map(m => m.poder * (b.tipos.includes(m.tipo) ? 1.5 : 1) * ((m.precisao ?? 100) / 100)), somaP = pesos.reduce((a, c) => a + c, 0) || 1;
  const pont = pool.map(p => {
    const off = Math.max(0, ...dmgMoves(p).map(m => forca(p, m, b.tipos)));
    const efs = bm.map(m => efT(m.tipo, p.tipos)), rec = 0.7 * Math.max(...efs) + 0.3 * (bm.reduce((a, m, i) => a + pesos[i] * efs[i], 0) / somaP); // o chefe escolhe o golpe que mais machuca: pesa o pior caso
    const fis = bm.reduce((a, m, i) => a + (m.cat === "fisico" ? pesos[i] : 0), 0) / somaP, bulk = p.hp * (fis * p.def + (1 - fis) * p.spd);
    return {p, n: off / Math.pow(0.1 + rec, 1.5) * Math.sqrt(bulk) / 100};
  }).sort((a, b2) => b2.n - a.n);
  const esc = []; for (const x of pont) { if (esc.length < k) esc.push(x.p); }
  return {equipe: mkEquipe(esc, b.tipos, !process.env.SEM_SETUP), golpesChefe: bm};
}

// ---------- jogador (humano razoável) ----------
const inc = (P, D2) => Math.max(0, ...D2.mv.map(m => danoEsperado(D2, P, m)));
const off = (P, D2) => Math.max(0, ...P.mv.map(m => danoEsperado(P, D2, m)));
function decidir(s, uso) {
  const J = s.j["1"], A = ativoDe(J), B = ativoDe(s.j["2"]), vivos = J.equipe.map((p, i) => i).filter(i => J.equipe[i].hpAtual > 0);
  const dB = inc(A, B), nota = P => off(P, B) * Math.min(2, P.hpAtual / Math.max(1, inc(P, B)));
  const ruim = nota(A) < 0.6 * Math.max(...vivos.map(i => nota(J.equipe[i])));
  const puro = uso.itens < LIMITE_ITENS_RAID, ganhoPocao = Math.min(A.hp / 2, A.hp - A.hpAtual);
  // Poção só se cura mais do que o chefe tira numa rodada e o Pokémon ainda está de pé depois do golpe; no máximo 8 por batalha (jogador razoável)
  if (puro && uso.pocao < 8 && A.hpAtual < 0.45 * A.hp && ganhoPocao > 1.2 * dB && A.hpAtual > dB * 0.5) { uso.itens++; uso.pocao++; return {tipo: "pocao", idx: J.ativo}; }
  const caido = J.equipe.map((p, i) => i).filter(i => J.equipe[i].hpAtual <= 0);
  // Reviver: só 4 por batalha, e só se o Pokémon revivido (com metade do HP) é bom contra este chefe
  if (puro && caido.length && uso.rev < 4 && vivos.length <= 3) {
    const nr = i => nota({...J.equipe[i], hpAtual: J.equipe[i].hp / 2}), melhor = caido.sort((a, b) => nr(b) - nr(a))[0];
    if (nr(melhor) > 0.8 * nota(A)) { uso.itens++; uso.rev++; return {tipo: "reviver", idx: melhor}; }
  }
  if (ruim && vivos.length > 1 && s.rodada - (uso.ultTroca || -9) > 2) { const outro = vivos.filter(i => i !== J.ativo).sort((a, b) => nota(J.equipe[b]) - nota(J.equipe[a]))[0]; if (nota(J.equipe[outro]) > 1.5 * nota(A)) { uso.ultTroca = s.rodada; return {tipo: "troca", idx: outro}; } }
  const notas = notasGolpes(s, "1"); return {tipo: "golpe", idx: notas.sort((a, b) => b.nota - a.nota)[0].i};
}
async function batalhar(boss, equipe) {
  const conta = {nick: "Sim", senha: "x", pokemons: {}, builds: {}, pocoes: 99, revives: 99, vitorias: 0, xp: 0, capturas: [], raidCapturados: [], raidAtual: {esp: boss.id, shiny: false, item: null}};
  await armazem.gravar([["usuarios/sim", conta], ["meta/sim", {base: null, pendente: null, sujo: false, sync: Date.now()}]]);
  const cod = await S.criarSala(true, "normal", false, true);
  await S.entrar(cod, "1"); await S.confirmarEquipe(cod, "1", equipe, mapa);
  const uso = {itens: 0, pocao: 0, rev: 0, dmgSE: 0, dmgOutro: 0}; let r = 0, s;
  for (; r < 600; r++) {
    s = await S.lerSala(cod); if (s.fase === "fim") break;
    const J = s.j["1"];
    if (precisaTrocar(J)) { const B = ativoDe(s.j["2"]), cand = J.equipe.map((p, i) => i).filter(i => J.equipe[i].hpAtual > 0 && i !== J.ativo).sort((a, b) => off(J.equipe[b], B) / Math.max(1, inc(J.equipe[b], B)) - off(J.equipe[a], B) / Math.max(1, inc(J.equipe[a], B))); await S.trocaForcada(cod, "1", cand[0]); continue; }
    const esc = decidir(s, uso); await S.escolher(cod, "1", esc);
    { const s3 = await S.lerSala(cod); for (const l of s3.log.slice(-8)) { const m = l.match(/\(J1\) usou .*?: (\d+) de dano em (?!.*Jogador)/); if (m && !/\(J2\)/.test(l)) { if (/Super efetivo/.test(l)) uso.dmgSE += +m[1]; else uso.dmgOutro += +m[1]; } } }
    if (process.env.DEBUG) { const s2 = await S.lerSala(cod), A2 = ativoDe(s2.j["1"]), B2 = ativoDe(s2.j["2"]); console.log(`R${s2.rodada} ${JSON.stringify(esc)} | ${A2.nome} ${A2.hpAtual}/${A2.hp} (atk${A2.est.atk},def${A2.est.def}) | chefe ${B2.nome} ${B2.hpAtual}/${B2.hp} atk${B2.est.atk} spa${B2.est.spa} | ${(s2.log.slice(-3)).join(" || ").slice(0, 330)}`); }
  }
  s = await S.lerSala(cod); const vivos = s.j["1"].equipe.filter(p => p.hpAtual > 0).length, bossHp = s.j["2"].equipe[0].hpAtual / s.j["2"].equipe[0].hp;
  await S.sair(cod, "1").catch(() => {});
  return {venceu: s.vencedor === "1", rodadas: s.rodada, vivos, bossHp, itens: uso.itens, dmgSE: uso.dmgSE, dmgOutro: uso.dmgOutro};
}

// ---------- experimento ----------
if (process.env.LISTAR_CHEFES) { for (const b of bosses) { const mv = await movesDoChefe(b); console.log(b.nome.padEnd(11), b.tipos.join("/").padEnd(14), `atk${b.atk} spa${b.spa}`.padEnd(14), mv.map(m => `${m.nome}(${m.poder}${(mapa[m.nome]?.efeitos || []).map(e => e.t).filter(t => !['estagio','condicao','recuar','crit','dreno'].includes(t)).map(t => ':' + t).join('')})`).join(" ")); } process.exit(0); }
const lista = SO_CHEFES.length ? bosses.filter(b => SO_CHEFES.includes(b.nome)) : bosses;
const res = Object.fromEntries(CATS.map(c => [c, []]));
const t0 = Date.now();
for (const b of lista) {
  const ded = CATS.some(c => c === "dedicada" || c === "parcial") ? await dedicada(b) : null;
  for (let i = 0; i < N; i++) for (const c of CATS) {
    let eq;
    if (c === "aleatoria") eq = aleatoria(); else if (c === "generica") eq = generica();
    else if (c === "dedicada") eq = ded.equipe;
    else { const g = generica(); eq = [...ded.equipe.slice(0, 3), ...g.slice(0, 3)]; }
    const r = await batalhar(b, eq); r.chefe = b.nome; res[c].push(r);
  }
}
const pct = (a, f) => a.length ? Math.round(100 * a.filter(f).length / a.length) : 0, med = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0;
console.log(`nível ${NIVEL} · ${lista.length} chefes × ${N} batalhas · ${((Date.now() - t0) / 1000).toFixed(0)} s · RAID ${JSON.stringify({hp: (await imp("raid.js")).HP_RAID, itens: RAID.itens, inicio: RAID.inicio, tempo: RAID.tempo})}`);
for (const c of CATS) console.log(`${c.padEnd(10)} vitória ${String(pct(res[c], r => r.venceu)).padStart(3)}% · rodadas ${String(med(res[c].map(r => r.rodadas))).padStart(3)} · sobreviventes ${(res[c].reduce((a, r) => a + r.vivos, 0) / res[c].length).toFixed(1)} · HP do chefe ao fim ${med(res[c].map(r => r.bossHp * 100))}%`);
for (const c of CATS) { const t = res[c].reduce((a, r) => a + r.dmgSE + r.dmgOutro, 0) || 1; console.log(`  ${c}: ${Math.round(100 * res[c].reduce((a, r) => a + r.dmgSE, 0) / t)}% do dano ao chefe vem de golpes super efetivos`); }
if (process.env.DETALHE) for (const b of lista) console.log(b.nome.padEnd(12), CATS.map(c => c + " " + pct(res[c].filter(r => r.chefe === b.nome), r => r.venceu) + "%").join(" · "));
fs.writeFileSync(process.env.SAIDA || "/tmp/sim-out.json", JSON.stringify(res));
process.exit(0);
