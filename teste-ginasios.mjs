// Modo Ginásios (rodar com: node teste-ginasios.mjs). FRACO=1 testa a derrota.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const ok = t => console.log("ok - " + t);
const store = new Map();
globalThis.localStorage = {getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k)};
globalThis.location = {search: "", protocol: "https:", hostname: "localhost"};
Object.defineProperty(globalThis, "navigator", {value: {onLine: false}, configurable: true});
const armazem = await import("./armazem.js"), {gravarCache} = await import("./cache.js"), sinc = await import("./sincronia.js");
const U = await import("./usuarios.js"), S = await import("./salas.js"), G = await import("./ginasios.js"), {precisaTrocar} = await import("./motor.js");
const {mesclar} = await import("./mesclar.js"), {TIPOS} = await import("./common.js"), {ehLendario} = await import("./pokemons.js");

// ---- funções puras ----
assert.equal(G.GINASIOS.length, 18);
assert.equal(G.tipoDoGinasio("Fire"), "Fire");
assert.throws(() => G.tipoDoGinasio("Banana"), /desconhecido/);
for (let i = 0; i < 50; i++) assert.ok(G.GINASIOS.includes(G.tipoDoGinasio(G.GINASIO_ALEATORIO)));
assert.equal(G.tipoDoGinasio(G.GINASIO_ALEATORIO, () => 0.99, t => t === "Fairy"), "Fairy");
assert.deepEqual(Object.keys(G.vitoriasPorTipo({Fire: 2})), TIPOS); assert.equal(G.vitoriasPorTipo({Fire: 2}).Fire, 2); assert.equal(G.vitoriasPorTipo(null).Water, 0);
assert.equal(G.somarVitoria({Fire: 2}, "Fire").Fire, 3);
ok("tipos, sorteio e contadores");

// ---- catálogo com os 18 tipos (alguns duplos) e alguns lendários ----
const mk = (i, nome, tipos) => ({id: String(i + 1), nome, tipos, hp: 60, atk: 70, def: 70, spa: 70, spd: 70, spe: 50, mv: [], nivel: 50,
  aprende: [0, 1, 2, 3].map(j => ({nome: `Mv${i}_${j}`, tipo: TIPOS[(i + j) % 18], cat: j % 2 ? "fisico" : "especial", poder: 70, precisao: 100, prioridade: 0})), megas: []});
const cat = [];
TIPOS.forEach((t, k) => { for (let n = 0; n < 8; n++) cat.push(mk(cat.length, `${t}Mon${n}`, n % 3 === 0 ? [t, TIPOS[(k + 5) % 18]] : n % 3 === 1 ? [TIPOS[(k + 7) % 18], t] : [t])); });
cat.push(mk(cat.length, "Mewtwo", ["Psychic"]), mk(cat.length, "Lugia", ["Psychic", "Flying"]), mk(cat.length, "Kyogre", ["Water"])); // lendários: nunca no ginásio
await gravarCache("catalogo", cat);

const conta = {nick: "Ash", senha: createHash("sha256").update("ash:senha1").digest("hex"), builds: {}, pokemons: {}, vitorias: 4, pocoes: 2, revives: 1, xp: 80, zcristais: 0, times: [], capturas: []};
await sinc.semear("ash", structuredClone(conta));
localStorage.setItem("pbb_user", JSON.stringify({nick: "Ash", chave: "ash"}));
const lerConta = async () => await armazem.ler("usuarios/ash");

assert.deepEqual(Object.values(await U.lerGinasios("ash")), Array(18).fill(0));
// ---- a equipe do ginásio: 6 do tipo, sem lendários, bot difícil, sala local ----
for (const tipo of TIPOS) {
  const c = await S.criarSala(true, "dificil", false, false, tipo), s = await S.lerSala(c);
  assert.match(c, /^0[A-Z2-9]{4}$/); assert.equal(s.ginasio.tipo, tipo); assert.equal(s.botNivel, "dificil"); assert.ok(!s.torre && !s.raid);
  const eq = s.j["2"].equipe; assert.equal(eq.length, 6);
  for (const p of eq) { assert.ok(p.tipos.includes(tipo), `${p.nome} tem o tipo ${tipo}`); assert.ok(!ehLendario(p.nome), `${p.nome} não é lendário`); }
  assert.equal(new Set(eq.map(p => p.id)).size, 6, "sem repetidos");
}
ok("18 ginásios: 6 Pokémon com o tipo do ginásio, nenhum lendário, bot difícil");
const sorteados = new Set();
for (let i = 0; i < 25; i++) { const s = await S.lerSala(await S.criarSala(true, "dificil", false, false, G.GINASIO_ALEATORIO)); assert.ok(TIPOS.includes(s.ginasio.tipo)); assert.ok(s.j["2"].equipe.every(p => p.tipos.includes(s.ginasio.tipo))); sorteados.add(s.ginasio.tipo); }
assert.ok(sorteados.size > 3);
await assert.rejects(S.criarSala(true, "dificil", false, false, "Banana"), /desconhecido/);
ok(`ginásio aleatório sorteia um tipo e monta a equipe dele (${sorteados.size} tipos vistos)`);

// ---- joga um ginásio inteiro ----
async function jogar(tipo) {
  const c = await S.criarSala(true, "dificil", false, false, tipo); await S.entrar(c, "1");
  const forte = !process.env.FRACO, eq = cat.slice(0, 3).map(p => ({...p, mv: p.aprende, ivs: {}, nivel: 50, shiny: false, ...(forte ? {hp: 4000, atk: 400, spa: 400, def: 400, spd: 400, spe: 400} : {hp: 20, atk: 10, spa: 10, def: 10, spd: 10})}));
  await S.confirmarEquipe(c, "1", eq, {});
  let s = await S.lerSala(c), r = 0; assert.equal(s.fase, "batalha");
  while (r++ < 600) { s = await S.lerSala(c); if (s.fase === "fim") break; const J = s.j["1"];
    if (precisaTrocar(J)) { await S.trocaForcada(c, "1", J.equipe.findIndex((p, i) => p.hpAtual > 0 && i !== J.ativo)); continue; }
    await S.escolher(c, "1", {tipo: "golpe", idx: Math.floor(Math.random() * J.equipe[J.ativo].mv.length)}); }
  s = await S.lerSala(c); assert.equal(s.fase, "fim"); return {c, s};
}
const a0 = await lerConta(), {c, s} = await jogar("Fire"), venceu = s.vencedor === "1";
assert.equal(await S.contabilizarResultado(c, "1"), true); assert.equal(await S.contabilizarResultado(c, "1"), false, "só conta uma vez");
const a1 = await lerConta(), fim = await S.lerSala(c);
assert.deepEqual(a1.capturas, [], "ginásio nunca libera captura"); assert.equal(fim.capturaGanha, undefined);
assert.equal(a1.vitorias, a0.vitorias, "não mexe nas vitórias do ranking");
if (venceu) {
  assert.equal(a1.xp, a0.xp + 120, "XP triplo (40 x 3)"); assert.equal(a1.pocoes, a0.pocoes + 1); assert.equal(a1.revives, a0.revives + 1);
  assert.equal(a1.ginasios.Fire, 1); assert.equal((await U.lerGinasios("ash")).Fire, 1); assert.equal((await U.lerGinasios("ash")).Water, 0);
  assert.equal(fim.ginasioPremio, true); assert.equal(fim.ginasio.vitorias, 1); assert.equal(fim.j["1"].resultado.xp, 120);
  ok("vitória: +120 XP, +1 poção, +1 Reviver, contador do tipo = 1, sem captura");
  const {c: c2, s: s2} = await jogar("Fire"); assert.equal(s2.vencedor, "1"); await S.contabilizarResultado(c2, "1");
  assert.equal((await U.lerGinasios("ash")).Fire, 2); assert.equal((await lerConta()).pocoes, a1.pocoes + 1);
  const {c: c3, s: s3} = await jogar(G.GINASIO_ALEATORIO); await S.contabilizarResultado(c3, "1");
  assert.equal((await U.lerGinasios("ash"))[s3.ginasio.tipo], s3.ginasio.tipo === "Fire" ? 3 : 1, "o aleatório conta para o tipo sorteado");
  ok("segunda vitória soma no mesmo tipo; aleatório soma no tipo sorteado");
} else {
  assert.equal(a1.xp, a0.xp + 5); assert.equal(a1.pocoes, a0.pocoes); assert.equal(a1.revives, a0.revives); assert.equal(a1.ginasios, undefined);
  ok("derrota: só +5 XP, nada de poção/Reviver/contador, sem captura");
}

// ---- sincronização: vitórias de ginásio de dois aparelhos se somam ----
const base = {ginasios: {Fire: 2, Water: 1}}, aqui = {ginasios: {Fire: 3, Water: 1, Grass: 1}}, srv = {ginasios: {Fire: 4, Water: 1}};
assert.deepEqual(mesclar(base, aqui, srv).ginasios, {Fire: 5, Water: 1, Grass: 1});
assert.deepEqual(mesclar({}, {ginasios: {Ice: 1}}, {}).ginasios, {Ice: 1});
ok("mesclar soma as vitórias de ginásio dos dois aparelhos");
