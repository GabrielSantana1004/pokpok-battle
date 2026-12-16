// Camada de dados do jogo: tem a "cara" do SDK do Firestore (doc, getDoc, setDoc, updateDoc, runTransaction, onSnapshot) mas decide sozinha onde cada documento mora:
//  · usuarios/<conta>        → cópia no aparelho (armazem.js), sincronizada com o Firestore por sincronia.js: funciona com ou sem internet
//  · salas/0xxxx             → salas contra bot, torre e raid (o código começa com "0"): ficam só no aparelho
//  · tudo o mais (salas com outro jogador, ranking, trocas...) → Firestore, só com internet
import "./firebase.js"; // inicializa o app com o seu firebaseConfig
import * as SDK from "./vendor/firebase-sdk.js";
import * as armazem from "./armazem.js";
import * as sincronia from "./sincronia.js";

export const Timestamp = SDK.Timestamp;
export const remoto = SDK; // o SDK puro, para o que precisa falar direto com o servidor (criar conta, conferir senha...)
const copia = v => v == null ? v : structuredClone(v);
const offline = () => typeof navigator !== "undefined" && navigator.onLine === false;
const semInternet = () => new Error("Sem internet. Salas com outros jogadores e trocas precisam de conexão; contra o bot, torre e raid dá para jogar offline.");
class Remoto extends Error {} // sinal interno: esta transação mexe em algo que só existe no servidor

export const ehSalaLocal = id => typeof id === "string" && id[0] === "0"; // códigos online nunca têm "0" (veja LETRAS em salas.js)
const tipoDe = (col, id) => col === "usuarios" ? "replica" : col === "salas" && ehSalaLocal(id) ? "local" : "servidor";
export const getFirestore = () => ({dados: true});
export const doc = (db, col, id) => ({col, id, caminho: `${col}/${id}`, tipo: tipoDe(col, id)});
const sdkRef = r => SDK.doc(SDK.getFirestore(), r.col, r.id);
const snap = (ref, d) => ({id: ref.id, ref, exists: () => d != null, data: () => copia(d) ?? undefined});

// ----- edição de documentos (campos com ponto, como no Firestore: "pokemons.p1.apelido") -----
export function aplicarPatch(dados, patch) {
  const r = copia(dados) ?? {};
  for (const [caminho, valor] of Object.entries(patch)) {
    const partes = caminho.split("."), ultimo = partes.pop(); let o = r;
    for (const p of partes) { if (o[p] == null || typeof o[p] !== "object") o[p] = {}; o = o[p]; }
    o[ultimo] = copia(valor);
  }
  return r;
}
export function mesclarProfundo(a, b) {
  const r = copia(a) ?? {};
  for (const [k, v] of Object.entries(b)) r[k] = v && typeof v === "object" && !Array.isArray(v) && r[k] && typeof r[k] === "object" && !Array.isArray(r[k]) ? mesclarProfundo(r[k], v) : copia(v);
  return r;
}

// ----- transações -----
async function transacaoLocal(fn) {
  const {resultado, caminhos, contas} = await armazem.exclusivo(async () => {
    const lidos = new Map(), ops = [];
    const carregar = async c => { if (!lidos.has(c)) lidos.set(c, (await armazem.ler(c)) ?? null); return lidos.get(c); };
    const local = r => { if (r.tipo === "servidor") throw new Remoto(); };
    const tx = {
      get: async r => { local(r); return snap(r, await carregar(r.caminho)); },
      set: (r, dados, opcoes) => { local(r); ops.push({op: opcoes?.merge ? "mesclar" : "set", r, dados: copia(dados)}); return tx; },
      update: (r, patch) => { local(r); ops.push({op: "update", r, patch: copia(patch)}); return tx; },
      delete: r => { local(r); ops.push({op: "delete", r}); return tx; }
    };
    const resultado = await fn(tx);
    const finais = new Map();
    for (const o of ops) { // as gravações só valem aqui, depois que a função terminou sem erro (tudo ou nada)
      const c = o.r.caminho, atual = finais.has(c) ? finais.get(c) : await carregar(c);
      if (o.op === "set") finais.set(c, o.dados);
      else if (o.op === "mesclar") finais.set(c, mesclarProfundo(atual ?? {}, o.dados));
      else if (o.op === "delete") finais.set(c, null);
      else { if (atual == null) throw new Error(`Documento não encontrado: ${c}`); finais.set(c, aplicarPatch(atual, o.patch)); }
    }
    const escritas = [...finais], contas = new Set();
    for (const [c] of finais) if (c.startsWith("usuarios/")) contas.add(c.slice(9));
    for (const chave of contas) { const m = (await armazem.ler("meta/" + chave)) || {base: null, pendente: null, sync: 0}; escritas.push(["meta/" + chave, {...m, sujo: true}]); }
    if (escritas.length) await armazem.gravar(escritas);
    return {resultado, caminhos: escritas.map(e => e[0]), contas};
  });
  armazem.avisar(caminhos);
  contas.forEach(chave => sincronia.agendar(chave)); // manda para o servidor quando houver internet
  return resultado;
}

async function transacaoServidor(fn) {
  if (offline()) throw semInternet();
  await sincronia.sincronizarPendentes().catch(() => {}); // antes de mexer no servidor, envia o que foi feito offline (poções gastas, itens...)
  const tocadas = new Set();
  const resultado = await SDK.runTransaction(SDK.getFirestore(), async sdkTx => {
    tocadas.clear();
    const marca = r => { if (r.tipo === "replica") tocadas.add(r.id); };
    const tx = {
      get: r => { marca(r); return sdkTx.get(sdkRef(r)); },
      set: (r, d, o) => { marca(r); o ? sdkTx.set(sdkRef(r), d, o) : sdkTx.set(sdkRef(r), d); return tx; },
      update: (r, p) => { marca(r); sdkTx.update(sdkRef(r), p); return tx; },
      delete: r => { marca(r); sdkTx.delete(sdkRef(r)); return tx; }
    };
    return fn(tx);
  });
  for (const chave of tocadas) await sincronia.sincronizarConta(chave).catch(() => {}); // traz para o aparelho o que o servidor mudou
  return resultado;
}

// Tenta no aparelho; se a transação mexe em algo que só existe no servidor (sala com outro jogador), refaz no servidor
export async function runTransaction(db, fn) {
  try { return await transacaoLocal(fn); }
  catch(e) { if (!(e instanceof Remoto)) throw e; }
  return transacaoServidor(fn);
}

// ----- leitura e gravação simples -----
export async function getDoc(ref) {
  if (ref.tipo === "servidor") { if (offline()) throw semInternet(); return SDK.getDoc(sdkRef(ref)); }
  if (ref.tipo === "replica") await sincronia.garantirReplica(ref.id); // com internet, traz o que mudou em outro aparelho (no máximo a cada 30 s)
  return snap(ref, await armazem.ler(ref.caminho));
}
export async function setDoc(ref, dados, opcoes) {
  if (ref.tipo === "servidor") {
    if (offline()) { if (ref.col === "ranking") return; throw semInternet(); } // o ranking é refeito pela sincronização quando a internet volta
    return opcoes ? SDK.setDoc(sdkRef(ref), dados, opcoes) : SDK.setDoc(sdkRef(ref), dados);
  }
  await transacaoLocal(async tx => { tx.set(ref, dados, opcoes); });
}
export async function updateDoc(ref, patch) {
  if (ref.tipo === "servidor") { if (offline()) throw semInternet(); return SDK.updateDoc(sdkRef(ref), patch); }
  await transacaoLocal(async tx => { tx.update(ref, patch); });
}
export async function deleteDoc(ref) {
  if (ref.tipo === "servidor") { if (offline()) throw semInternet(); return SDK.deleteDoc(sdkRef(ref)); }
  await transacaoLocal(async tx => { tx.delete(ref); });
}
export function onSnapshot(ref, cb, erro) {
  if (ref.tipo === "servidor") return SDK.onSnapshot(sdkRef(ref), cb, erro);
  const entregar = async () => cb(snap(ref, await armazem.ler(ref.caminho)));
  const parar = armazem.observar(ref.caminho, entregar);
  entregar();
  return parar;
}
