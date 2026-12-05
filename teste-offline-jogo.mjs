// Jogo inteiro SEM internet + sincronização (rodar com: node teste-offline-jogo.mjs)
// Cria sala contra o bot, joga, usa poção, recebe o resultado, captura e depois sincroniza com um servidor de mentira.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const ok = t => console.log("ok - " + t);

// ---- ambiente de navegador de mentira ----
const store = new Map();
globalThis.localStorage = {getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k)};
globalThis.location = {search: "", protocol: "https:", hostname: "localhost"};
let onLine = false;
Object.defineProperty(globalThis, "navigator", {value: {get onLine() { return onLine; }}, configurable: true});

const armazem = await import("./armazem.js");
const {gravarCache} = await import("./cache.js");
const sinc = await import("./sincronia.js");
const U = await import("./usuarios.js");
const S = await import("./salas.js");
const {precisaTrocar} = await import("./motor.js");

// servidor de mentira (um documento por conta) + ranking
const docs = {}, ranking = {}; let perderResposta = false, leituras = 0, escritas = 0;
Object.assign(sinc.servidor, {
  async transacao(chave, fn) {
    const atual = docs[chave] ? structuredClone(docs[chave]) : null; let gravado = null; leituras++;
    const r = await fn(atual, M => { gravado = structuredClone(M); });
    if (gravado) { docs[chave] = gravado; escritas++; if (perderResposta) throw new Error("rede caiu antes da resposta"); }
    return r;
  },
  async ler(chave) { leituras++; return docs[chave] ? structuredClone(docs[chave]) : null; },
  async ranking(chave, d) { ranking[chave] = d; }
});

// ---- catálogo e conta ----
const T = ["Normal", "Fire", "Water", "Grass", "Electric", "Ground", "Flying", "Ice", "Rock"];
const mk = i => ({id: String(i + 1), nome: "Mon" + i, tipos: [T[i % 9]], hp: 60 + i % 30, atk: 70, def: 70, spa: 70, spd: 70, spe: 50 + i * 3 % 50, mv: [], nivel: 50,
  aprende: [0, 1, 2, 3].map(j => ({nome: `Mv${i}_${j}`, tipo: T[(i + j) % 9], cat: j % 2 ? "fisico" : "especial", poder: 70, precisao: 100, prioridade: 0})), megas: []});
const cat = Array.from({length: 60}, (_, i) => mk(i));
await gravarCache("catalogo", cat);

const conta = {nick: "Ash", senha: createHash("sha256").update("ash:senha1").digest("hex"), builds: {}, pokemons: {p1: {esp: "1", ivs: {}, shiny: false}, p2: {esp: "2", ivs: {}, shiny: false}},
  vitorias: 4, pocoes: 2, revives: 0, xp: 80, zcristais: 0, times: [], capturas: []};
await sinc.semear("ash", structuredClone(conta));
docs.ash = structuredClone(conta);                 // o servidor tem a mesma conta
localStorage.setItem("pbb_user", JSON.stringify({nick: "Ash", chave: "ash"}));
const lerConta = async () => await armazem.ler("usuarios/ash");

// ---- 1) offline: login, criar conta e sala com outro jogador ----
assert.equal((await U.entrarConta("Ash", "senha1")).chave, "ash");
await assert.rejects(U.entrarConta("Ash", "errada"), /incorretos/);
await assert.rejects(U.entrarConta("Misty", "senha1"), /ainda não foi aberta/);
await assert.rejects(U.criarConta("Novo", "senha1"), /precisa de internet/);
await assert.rejects(S.criarSala(false), /Sem internet/);
ok("sem internet: entra com a cópia da conta; criar conta e sala com outro jogador avisam que precisam de internet");

// ---- 2) offline: batalha contra o bot do começo ao fim ----
const codigo = await S.criarSala(true, "facil");
assert.match(codigo, /^0[A-Z2-9]{4}$/);
assert.ok(await S.lerSala(codigo));
await S.entrar(codigo, "1");
const equipe = cat.slice(0, 3).map(p => ({...p, mv: p.aprende, ivs: {}, nivel: 50, shiny: false, ...(process.env.FRACO ? {hp: 20, atk: 10, spa: 10, def: 10, spd: 10} : {hp: 400, atk: 250, spa: 250, def: 150, spd: 150})})); // FRACO=1 força a derrota
await S.confirmarEquipe(codigo, "1", equipe, {});
let s = await S.lerSala(codigo); assert.equal(s.fase, "batalha"); assert.ok(s.bot);
ok(`sala contra o bot criada e iniciada no aparelho (${codigo})`);

let usouPocao = false, rodadas = 0;
while (rodadas++ < 400) {
  s = await S.lerSala(codigo); if (s.fase === "fim") break;
  const J = s.j["1"];
  if (precisaTrocar(J)) { await S.trocaForcada(codigo, "1", J.equipe.findIndex((p, i) => p.hpAtual > 0 && i !== J.ativo)); continue; }
  const ferido = J.equipe.findIndex(p => p.hpAtual > 0 && p.hpAtual < p.hp);
  if (!usouPocao && ferido >= 0) { // poção: gasta 1 do estoque da conta na mesma transação da sala
    const antes = (await lerConta()).pocoes;
    await S.escolher(codigo, "1", {tipo: "pocao", idx: ferido}); usouPocao = true;
    assert.equal((await lerConta()).pocoes, antes - 1);
    continue;
  }
  await S.escolher(codigo, "1", {tipo: "golpe", idx: Math.floor(Math.random() * J.equipe[J.ativo].mv.length)});
}
s = await S.lerSala(codigo); assert.equal(s.fase, "fim", "a batalha terminou");
ok(`batalha jogada até o fim sem internet em ${rodadas} jogadas${usouPocao ? " (com poção)" : ""}`);

// ---- 3) resultado, XP e captura ----
const antes = await lerConta();
assert.equal(await S.contabilizarResultado(codigo, "1"), true);
assert.equal(await S.contabilizarResultado(codigo, "1"), false, "o resultado só conta uma vez");
const depois = await lerConta(), venceu = s.vencedor === "1";
assert.ok(depois.xp > antes.xp);
if (venceu) { assert.equal(depois.vitorias, antes.vitorias + 1); assert.equal(depois.pocoes, antes.pocoes + 1); assert.ok(depois.capturas.some(c => c.sala === codigo)); }
assert.equal(ranking.ash, undefined, "offline o ranking não é gravado agora");
ok(`resultado contado uma vez (${venceu ? "vitória: +1 vitória, +1 poção, captura liberada" : "derrota: só XP"})`);
if (venceu) {
  const cap = await U.prepararCaptura("ash", null, codigo); assert.equal(cap.tipo, "bot");
  let r, n = 0; do { r = await U.tentarCaptura("ash", codigo); } while (r.resultado === "escapou" && ++n < 300);
  if (r.resultado === "capturou") assert.ok((await lerConta()).pokemons[r.pokemon.id]);
  assert.ok(!(await lerConta()).capturas.some(c => c.sala === codigo));
  ok(`captura resolvida offline (${r.resultado})`);
}
const novoP = await U.adicionarPokemon("ash", "5"); const apelido = await U.renomearPokemon("ash", novoP.id, "Fofo");
assert.equal((await U.lerPokemons("ash"))[novoP.id].apelido, "Fofo");
await U.salvarBuild("ash", "p1", ["Mv0_0", "Mv0_1"]);
await U.darCristais("ash", 2);
ok("Pokémon novo, apelido, build e cristais gravados no aparelho");

// ---- 4) a conta tem alterações pendentes; nada foi para o servidor ----
assert.deepEqual(await sinc.contasPendentes(), ["ash"]);
assert.deepEqual(docs.ash, conta); assert.equal(escritas, 0);
ok("alterações ficam pendentes e o servidor continua como estava");

// ---- 5) volta a internet; outro aparelho tinha mexido na conta nesse meio-tempo ----
const localAntes = await lerConta();
docs.ash.vitorias += 3; docs.ash.pocoes += 1; docs.ash.xp += 60; docs.ash.pokemons.pOutro = {esp: "9", ivs: {}, shiny: false}; // outro aparelho: 3 vitórias, +1 poção, +60 XP e um Pokémon
onLine = true;
const r1 = await sinc.sincronizarConta("ash"); assert.equal(r1.ok, true); assert.equal(r1.enviou, true);
const srv = docs.ash, loc = await lerConta();
assert.equal(srv.vitorias, conta.vitorias + 3 + (localAntes.vitorias - conta.vitorias));          // vitórias dos dois aparelhos somadas
assert.equal(srv.xp, conta.xp + 60 + (localAntes.xp - conta.xp));
assert.equal(srv.zcristais, 2);
assert.ok(srv.pokemons.pOutro && srv.pokemons[novoP.id].apelido === "Fofo" && srv.pokemons.p1 && srv.pokemons.p2);
assert.deepEqual(srv.builds.p1, ["Mv0_0", "Mv0_1"]);
assert.deepEqual(loc, srv, "a cópia do aparelho fica igual ao servidor");
assert.deepEqual(await sinc.contasPendentes(), []);
if (srv.vitorias > 0) assert.equal(ranking.ash.vitorias, srv.vitorias);
ok("sincronizou: somou as vitórias/XP dos dois aparelhos, juntou os Pokémon e atualizou o ranking");

// ---- 6) resposta perdida: o servidor gravou mas o aparelho não soube; não pode contar em dobro ----
await U.darCristais("ash", 5); await U.renomearPokemon("ash", "p1", "Pika");
perderResposta = true;
const r2 = await sinc.sincronizarConta("ash"); assert.equal(r2.ok, false);
assert.equal(docs.ash.zcristais, 7, "o servidor recebeu"); assert.deepEqual(await sinc.contasPendentes(), ["ash"], "o aparelho ainda acha que falta enviar");
perderResposta = false;
const r3 = await sinc.sincronizarConta("ash"); assert.equal(r3.ok, true);
assert.equal(docs.ash.zcristais, 7, "não contou em dobro"); assert.equal((await lerConta()).zcristais, 7); assert.equal(docs.ash.pokemons.p1.apelido, "Pika");
assert.deepEqual(await sinc.contasPendentes(), []);
ok("resposta perdida: reconhece que o envio já tinha chegado e não conta em dobro");

// ---- 7) com internet, ler a conta traz o que outro aparelho fez ----
docs.ash.pokemons.pTroca = {esp: "11", ivs: {}, shiny: false};
await armazem.exclusivo(async () => armazem.gravar([["meta/ash", {...(await armazem.ler("meta/ash")), sync: 0}]])); // cópia "velha"
assert.ok((await U.lerPokemons("ash")).pTroca);
ok("com internet, ler a conta atualiza a cópia com o que outro aparelho mudou");

// ---- 7b) leituras do servidor com a conta em dia ----
{
  const l0 = leituras, e0 = escritas;
  for (let i = 0; i < 10; i++) { await U.lerPokemons("ash"); await U.lerStatus("ash"); }
  assert.equal(leituras, l0, "abrir telas com a conta em dia não lê o servidor");
  assert.equal((await U.entrarConta("Ash", "senha1")).chave, "ash"); assert.equal(leituras, l0, "entrar numa conta que o aparelho já conhece não lê o servidor");
  await U.darCristais("ash", 1); await U.renomearPokemon("ash", "p2", "Dois"); await U.darCristais("ash", 1); // três alterações online
  await U.lerPokemons("ash"); assert.equal(leituras, l0, "ler não dispara envio: as alterações esperam para ir juntas");
  await sinc.sincronizarPendentes();
  assert.equal(leituras - l0, 1); assert.equal(escritas - e0, 1); assert.equal(docs.ash.zcristais, 9);
  ok("conta: telas e login sem leitura; 3 alterações online = 1 leitura + 1 escrita");
}

// ---- 8) sem internet de novo: ainda joga; trocas avisam ----
onLine = false;
const torre = await S.criarSala(true, "normal", true);
assert.match(torre, /^0/); assert.ok((await S.lerSala(torre)).torre);
await assert.rejects(import("./trocasapi.js").then(m => m.listarTrocas("ash")), /Trocas precisam de internet/);
await S.sair(torre, "1").catch(() => {});
ok("torre também abre offline; trocas avisam que precisam de internet");

// ---- 9) salas locais antigas são apagadas ----
await armazem.gravar([["salas/0VELH", {fase: "fim", expiraEm: {seconds: 1, nanoseconds: 0}}]]);
assert.ok((await armazem.limparSalasLocais()) >= 1); assert.equal(await armazem.ler("salas/0VELH"), undefined);
ok("salas locais vencidas são apagadas");
console.log(`TUDO CERTO (jogo offline e sincronização) — servidor: ${leituras} leituras, ${escritas} escritas`);
process.exit(0);
