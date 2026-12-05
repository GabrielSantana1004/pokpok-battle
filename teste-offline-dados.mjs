// Teste da leitura de catálogo e golpes SEM internet (rodar com: node teste-offline-dados.mjs)
import assert from "node:assert/strict";
const ok = t => console.log("ok - " + t);
globalThis.location = {search: ""};
let onLine = false;
Object.defineProperty(globalThis, "navigator", {value: {get onLine() { return onLine; }}, configurable: true});

const {gravarCache} = await import("./cache.js");
const {listar} = await import("./firebase.js");
const {golpesDe} = await import("./golpesdb.js");

const real = Date.now, DEZ_DIAS = 10 * 24 * 3600 * 1000;
const guardarVelho = async (k, v) => { Date.now = () => real() - DEZ_DIAS; try { await gravarCache(k, v); } finally { Date.now = real; } }; // guardado há 10 dias: vencido para qualquer prazo normal

await guardarVelho("catalogo", [{id: "25", nome: "Pikachu"}]);
await guardarVelho("golpe:swords-dance", {poder: null, efeito: "+2 atq"});
await guardarVelho("golpe:tackle", null); // "não existe na coleção" também fica guardado

// sem internet: usa o catálogo guardado mesmo vencido (e devolve uma cópia)
const a = await listar(); assert.equal(a[0].nome, "Pikachu"); a[0].nome = "X"; assert.equal((await listar())[0].nome, "Pikachu");
ok("sem internet o catálogo guardado é usado, mesmo vencido, e vem como cópia");

const g = await golpesDe(["Swords Dance", "Tackle", "Golpe Que Nunca Foi Guardado"]);
assert.deepEqual(g, {"Swords Dance": {poder: null, efeito: "+2 atq"}});
ok("sem internet os golpes guardados valem (mesmo vencidos); os outros ficam sem efeito especial, sem erro e sem esperar a rede");

// sem internet e sem catálogo: erro claro em vez de ficar esperando
const {apagarCache} = await import("./cache.js"); await apagarCache("catalogo");
await assert.rejects(listar(), /pacote offline/);
ok("sem internet e sem catálogo baixado: mensagem clara");
console.log("TUDO CERTO (dados offline)");
process.exit(0); // o SDK do Firebase pode manter o processo aberto
