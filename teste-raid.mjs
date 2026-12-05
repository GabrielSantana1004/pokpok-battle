// Raid: escudo do chefe, golpes do chefe e sorteio (inclusive: perdeu -> o chefe antigo pode voltar). Rode com  node teste-raid.mjs
import assert from "node:assert/strict";
const store = new Map();
globalThis.localStorage = {getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k)};
globalThis.location = {search: ""};
Object.defineProperty(globalThis, "navigator", {value: {onLine: false}, configurable: true});
const ok = t => console.log("ok - " + t);

const {RAID, chefeInicial, escolherChefe, chefesPossiveis} = await import("./raid.js");
const {copiaPokemon, resolverRodada, ativoDe, iniciarBatalha, precisaTrocar} = await import("./motor.js");
const {golpesDeChefe} = await import("./bot.js");
const {gravarCache} = await import("./cache.js");
const {slugGolpe} = await import("./golpesapi.js");
const armazem = await import("./armazem.js");
const {semear} = await import("./sincronia.js");
const S = await import("./salas.js");

// ---------- 1) escudo do chefe ----------
assert.equal(RAID.escudo, 0.5);
{ const b = {est: {atk: 0, spa: 0}}; chefeInicial(b); assert.equal(b.escudoNeutro, 0.5); assert.deepEqual([b.est.atk, b.est.spa], [-2, -2]);
  const velho = RAID.escudo; RAID.escudo = 1; const c = {est: {}}; chefeInicial(c); RAID.escudo = velho; assert.equal(c.escudoNeutro, undefined); ok("o chefe nasce com o escudo (e RAID.escudo = 1 desliga)"); }

const E = (t, o) => ({t, ...o});
const G = {};
for (const t of ["Water", "Normal", "Fire", "Grass"]) G[t] = {id: "m-" + t, nome: "Golpe " + t, tipo: t, cat: "fisico", poder: 80, precisao: 100, prioridade: 0, efeitos: [], suportado: true, versao: 2};
G.splash = {id: "splash", nome: "Splash", tipo: "Normal", cat: "status", poder: null, precisao: null, prioridade: 0, efeitos: [], suportado: true, versao: 2};
const mapa = Object.fromEntries(Object.values(G).map(g => [g.nome, g]));
const mv = g => ({nome: g.nome, tipo: g.tipo, cat: g.cat, poder: g.poder, precisao: g.precisao});
const pk = (nome, tipos, golpes, o = {}) => copiaPokemon({id: nome, nome, tipos, hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 80, nivel: 50, megas: [], habilidade: null, mv: golpes.map(mv), ...o}, mapa);
const fixo = (v, f) => { const o = Math.random; Math.random = () => v; try { return f(); } finally { Math.random = o; } };
function golpeNoChefe(tipoGolpe, escudo) { // dano que um golpe do tipo dado causa num chefe de tipo Fire
  const chefe = pk("Chefe", ["Fire"], [G.splash], {hp: 5000, spe: 10}); if (escudo) chefe.escudoNeutro = escudo;
  const s = {fase: "batalha", rodada: 1, log: [], vencedor: null, escolhas: {"1": null, "2": null}, campo: {}, j: {"1": {equipe: [pk("A", ["Normal"], [G[tipoGolpe]], {spe: 200}), pk("r", ["Normal"], [G.splash])], ativo: 0}, "2": {equipe: [chefe], ativo: 0}}};
  iniciarBatalha(s, s.log); s.escolhas = {"1": {tipo: "golpe", idx: 0}, "2": {tipo: "golpe", idx: 0}}; fixo(0.5, () => resolverRodada(s));
  return {dano: chefe.hp - chefe.hpAtual, log: s.log.join("\n")};
}
{ const ratio = t => golpeNoChefe(t, 0.5).dano / golpeNoChefe(t, 0).dano;
  assert.ok(Math.abs(ratio("Water") - 1) < 0.01, "super efetivo passa inteiro: " + ratio("Water"));
  assert.ok(Math.abs(ratio("Normal") - 0.5) < 0.05, "neutro cai pela metade: " + ratio("Normal"));
  assert.ok(Math.abs(ratio("Fire") - 0.5) < 0.05, "pouco efetivo também: " + ratio("Fire"));
  assert.match(golpeNoChefe("Normal", 0.5).log, /escudo do chefe/); assert.doesNotMatch(golpeNoChefe("Water", 0.5).log, /escudo do chefe/); assert.doesNotMatch(golpeNoChefe("Normal", 0).log, /escudo do chefe/);
  ok("escudo: super efetivo passa inteiro, neutro e pouco efetivo causam metade, e o log avisa só quando ele age"); }

// ---------- 2) golpes do chefe: nada que o enfraqueça, machuque ou faça perder turno ----------
{
  const fx = {
    overheat: [E("estagio", {stat: "spa", n: -2, alvo: "self", chance: 100})], "steel-beam": [E("recuo", {fracao: 0.5, base: "hp"})], poltergeist: [E("requisito", {se: "alvoTemItem"})],
    "hyper-beam": [E("recarga")], "future-sight": [E("futuro", {tipo: "Psychic", poder: 120, turnos: 3})], outrage: [E("furia")], eruption: [E("poderPorHp")], "double-edge": [E("recuo", {fracao: 0.33, base: "dano"})]};
  const ruins = [["Overheat", "Fire", 130, "overheat"], ["Steel Beam", "Steel", 140, "steel-beam"], ["Poltergeist", "Ghost", 110, "poltergeist"], ["Hyper Beam", "Normal", 150, "hyper-beam"], ["Future Sight", "Psychic", 120, "future-sight"], ["Outrage", "Dragon", 120, "outrage"], ["Eruption", "Fire", 150, "eruption"]];
  const bons = [["Fire Blast", "Fire", 110], ["Thunderbolt", "Electric", 90], ["Ice Beam", "Ice", 90], ["Earth Power", "Ground", 90], ["Shadow Claw", "Ghost", 70]];
  const aprende = [...ruins.map(([nome, tipo, poder]) => ({nome, tipo, cat: "especial", poder, precisao: 100, prioridade: 0})), ...bons.map(([nome, tipo, poder]) => ({nome, tipo, cat: "especial", poder, precisao: 100, prioridade: 0}))];
  for (const [nome, tipo, poder, id] of ruins) await gravarCache("golpe:" + slugGolpe(nome), {id: slugGolpe(nome), nome, tipo, cat: "especial", poder, precisao: 100, prioridade: 0, efeitos: fx[id], suportado: true, versao: 2});
  for (const [nome, tipo, poder] of bons) await gravarCache("golpe:" + slugGolpe(nome), {id: slugGolpe(nome), nome, tipo, cat: "especial", poder, precisao: 100, prioridade: 0, efeitos: [], suportado: true, versao: 2});
  const chefe = {id: "1", nome: "Chefe", tipos: ["Fire"], hp: 90, atk: 100, def: 90, spa: 130, spd: 90, spe: 90, megas: [], aprende};
  const m = {}, esc = await golpesDeChefe(chefe, m), nomes = esc.map(x => x.nome);
  assert.equal(nomes.length, 4); for (const [nome] of ruins) assert.ok(!nomes.includes(nome), nome + " não pode estar entre os golpes do chefe: " + nomes);
  assert.ok(nomes.includes("Fire Blast")); ok("golpes do chefe: sem Overheat, Steel Beam, Poltergeist, Hyper Beam, Future Sight, Outrage nem Eruption quando há opção melhor (" + nomes.join(", ") + ")");
}

// ---------- 3) sorteio do chefe: quem perdeu pode enfrentar o mesmo de novo ----------
const RAIDS = ["Zapdos", "Moltres", "Articuno", "Raikou", "Entei"];
const mk = (i, nome) => ({id: String(i + 1), nome, tipos: ["Normal"], hp: 60 + i, atk: 70, def: 70, spa: 70, spd: 70, spe: 50, megas: [], habilidades: [],
  aprende: [0, 1, 2, 3].map(j => ({nome: `Mv${i}_${j}`, tipo: "Normal", cat: j % 2 ? "fisico" : "especial", poder: 70, precisao: 100, prioridade: 0}))});
const cat = [...RAIDS.map((n, i) => mk(i, n)), ...Array.from({length: 10}, (_, i) => mk(10 + i, "Mon" + i))];
{
  const antigo = cat[0], conta = {tem: new Set(), capt: []}; // perdeu: não capturou nem ganhou a espécie
  assert.ok(chefesPossiveis(cat, conta.tem, conta.capt).some(p => p.id === antigo.id), "o chefe que venceu você continua entre os possíveis");
  const vistos = {}; for (let i = 0; i < 2000; i++) { const c = escolherChefe(cat, conta.tem, conta.capt); vistos[c.nome] = (vistos[c.nome] || 0) + 1; }
  assert.equal(Object.keys(vistos).length, 5, "os 5 chefes aparecem"); assert.ok(vistos.Zapdos > 2000 * 0.12 && vistos.Zapdos < 2000 * 0.28, "o chefe antigo volta com chance parecida com a dos outros: " + vistos.Zapdos);
  const capturado = {}; for (let i = 0; i < 500; i++) capturado[escolherChefe(cat, new Set(), ["1"]).nome] = 1; assert.ok(!capturado.Zapdos, "chefe já capturado nunca mais aparece");
  const tem = {}; for (let i = 0; i < 500; i++) tem[escolherChefe(cat, new Set(["1"]), []).nome] = 1; assert.ok(!tem.Zapdos, "espécie que a conta já tem não aparece");
  ok("sorteio: o chefe que venceu você pode voltar (" + Math.round(100 * vistos.Zapdos / 2000) + "% das vezes), mas nunca um já capturado ou já seu");
}

// ---------- 4) fluxo completo: perde a raid, o chefe é liberado e o antigo pode voltar ----------
await gravarCache("catalogo", cat);
const conta = {nick: "Sim", senha: "x", pokemons: {p1: {esp: "11", ivs: {}, shiny: false}}, builds: {}, pocoes: 0, revives: 0, vitorias: 0, xp: 0, capturas: [], raidCapturados: []};
localStorage.setItem("pbb_user", JSON.stringify({nick: "Sim", chave: "sim"}));
await semear("sim", structuredClone(conta));
const lerConta = () => armazem.ler("usuarios/sim"), limpar = async () => { const d = await lerConta(); await armazem.gravar([["usuarios/sim", {...d, raidAtual: null}]]); };
const a1 = await S.chefeDaRaid(), antigo = a1.esp; assert.ok(RAIDS.includes(a1.especie.nome));
assert.equal((await S.chefeDaRaid()).esp, antigo, "o chefe guardado não muda sozinho");
const cod = await S.criarSala(true, "normal", false, true);
await S.entrar(cod, "1");
await S.confirmarEquipe(cod, "1", [{...cat[10], mv: cat[10].aprende, ivs: {}, nivel: 50, shiny: false, hp: 20, atk: 10, spa: 10, def: 10, spd: 10}], {});
let s, rodadas = 0;
while (rodadas++ < 600) { s = await S.lerSala(cod); if (s.fase === "fim") break; const J = s.j["1"]; if (precisaTrocar(J)) break; await S.escolher(cod, "1", {tipo: "golpe", idx: 0}); }
s = await S.lerSala(cod); assert.equal(s.fase, "fim"); assert.equal(s.vencedor, "2", "o jogador perdeu para o chefe");
assert.equal(await S.contabilizarResultado(cod, "1"), true);
const depois = await lerConta(); assert.equal(depois.raidAtual, null, "perdeu: o chefe é liberado"); assert.deepEqual(depois.capturas, []); assert.deepEqual(depois.raidCapturados, []);
const novos = {}; for (let i = 0; i < 300; i++) { const a = await S.chefeDaRaid(); novos[a.esp] = (novos[a.esp] || 0) + 1; await limpar(); }
assert.ok(novos[antigo] >= 25, "o chefe que venceu o jogador voltou " + novos[antigo] + " vezes em 300 sorteios (esperado ~60)"); assert.equal(Object.keys(novos).length, 5);
ok(`perdeu a raid: o chefe é liberado e, em 300 novos sorteios, o antigo voltou ${novos[antigo]} vezes (todos os 5 chefes aparecem)`);
await armazem.gravar([["usuarios/sim", {...(await lerConta()), raidCapturados: [antigo], raidAtual: null}]]);
const depoisCapt = new Set(); for (let i = 0; i < 100; i++) { depoisCapt.add((await S.chefeDaRaid()).esp); await limpar(); } assert.ok(!depoisCapt.has(antigo), "capturado: nunca volta");
ok("depois de capturar o chefe, ele não volta mais");
console.log("TUDO CERTO (Raid)");
process.exit(0);
