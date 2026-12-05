// Versão do catálogo e dos golpes: um documento minúsculo, "config/versao" ({catalogo, golpes}, números), que o app atualiza sempre que o catálogo ou os golpes são editados.
// Cada aparelho guarda catálogo e golpes e só os lê de novo quando a versão mudou: confere a versão no máximo 1 vez a cada 12 h (1 leitura) em vez de reler tudo (300+ leituras).
// Se as regras do Firestore não deixarem ler "config", cai para o prazo antigo (reler o catálogo a cada 24 h).
import * as SDK from "./vendor/firebase-sdk.js";
import { lerCache, gravarCache, apagarCache } from "./cache.js";

const VERIFICAR_A_CADA = 12 * 60 * 60 * 1000;
export const fonte = { // o servidor, num só lugar (os testes trocam por um de mentira)
  ler: async db => { const s = await SDK.getDoc(SDK.doc(db, "config", "versao")), d = s.exists() ? s.data() : {}; return {catalogo: d.catalogo || 0, golpes: d.golpes || 0}; },
  escrever: (db, campo, valor) => SDK.setDoc(SDK.doc(db, "config", "versao"), {[campo]: valor}, {merge: true})
};
const semRede = () => typeof navigator !== "undefined" && navigator.onLine === false;

let lendo = null;
// → {catalogo, golpes} ou null (sem internet, ou sem como saber). forcar = ignora o que foi conferido há pouco.
export async function lerVersao(db, {forcar = false} = {}) {
  if (semRede()) { const c = await lerCache("versao-remota", Infinity); return c && !c.erro ? c : null; }
  if (!forcar) { const c = await lerCache("versao-remota", VERIFICAR_A_CADA); if (c) return c.erro ? null : c; }
  lendo ||= (async () => {
    try { const v = await fonte.ler(db); await gravarCache("versao-remota", v); return v; }
    catch(e) { await gravarCache("versao-remota", {erro: true}); return null; } // não insiste por 12 h
  })().finally(() => { lendo = null; });
  return lendo;
}

// Avisa os outros aparelhos de que o catálogo ("catalogo") ou os golpes ("golpes") mudaram. Este aparelho já fica em dia com a nova versão.
// Várias edições seguidas (ex.: atualizar 300 Pokémon) viram uma escrita no começo e outra no fim.
const ultimo = new Map(), depois = new Map();
export function marcarVersao(db, campo) {
  const gravar = async () => {
    const v = Date.now(); ultimo.set(campo, v);
    try { await fonte.escrever(db, campo, v); await apagarCache("versao-remota"); await gravarCache("versao-do-" + campo, v); }
    catch(e) { console.warn("Não consegui marcar a versão de " + campo + ":", e.message); }
  };
  if (Date.now() - (ultimo.get(campo) || 0) > 1500) return gravar();
  clearTimeout(depois.get(campo)); const t = setTimeout(gravar, 1500); t.unref?.(); depois.set(campo, t);
  return Promise.resolve();
}
