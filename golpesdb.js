// Leitura da coleção "golpes" do Firebase (golpes de status e seus efeitos)
import "./firebase.js"; // inicializa o app com o seu firebaseConfig
import { getFirestore, doc, getDoc, collection, getDocs } from "./vendor/firebase-sdk.js";
import { slugGolpe } from "./golpesapi.js";
import { lerCache, gravarCache, apagarCache } from "./cache.js";
import { lerVersao } from "./versao.js";
const db = getFirestore();
const COMPLETO = "golpes-completo"; // marca de que a coleção inteira foi baixada (pacote offline): o que não está guardado simplesmente não existe

export const fonte = { // o servidor, num só lugar (os testes trocam por um de mentira)
  golpe: async nome => { const s = await getDoc(doc(db, "golpes", slugGolpe(nome))); return s.exists() ? s.data() : null; },
  colecao: async () => (await getDocs(collection(db, "golpes"))).docs.map(d => ({id: d.id, ...d.data()}))
};
const semRede = () => typeof navigator !== "undefined" && navigator.onLine === false;

// Os golpes ficam guardados SEM prazo e só são lidos de novo se a versão deles (versao.js) mudar. A conferência é no máximo 1 leitura a cada 12 h.
async function conferirVersao() {
  if (semRede()) return;
  const v = await lerVersao(db); if (!v) return;
  const minha = await lerCache("versao-dos-golpes", Infinity);
  if (minha === v.golpes) return;
  if (minha !== undefined) { await apagarCache("golpe:"); await apagarCache(COMPLETO); } // os golpes mudaram no servidor: o que estava guardado não vale mais
  await gravarCache("versao-dos-golpes", v.golpes);
}

// Devolve { "Nome do golpe": dados } só para os que existem na coleção.
// Cada golpe é lido uma vez e fica guardado (inclusive "não existe": a maioria dos golpes de dano não está na coleção). Com o pacote offline a coleção inteira já está guardada: nenhuma leitura.
// Sem internet vale o que está guardado; o que não está é tratado como golpe sem efeito especial.
export async function golpesDe(nomes) {
  await conferirVersao();
  const mapa = {}, faltam = [], completo = await lerCache(COMPLETO, Infinity), sem = semRede();
  await Promise.all([...new Set(nomes)].map(async n => {
    const c = await lerCache("golpe:" + slugGolpe(n), Infinity);
    if (c === undefined) { if (!sem && !completo) faltam.push(n); } else if (c) mapa[n] = c;
  }));
  try {
    await Promise.all(faltam.map(async n => {
      const d = await fonte.golpe(n);
      if (d) mapa[n] = d;
      await gravarCache("golpe:" + slugGolpe(n), d);
    }));
  } catch(e) { // rede ruim: tenta o que estiver guardado
    const semDado = [];
    for (const n of faltam) {
      if (n in mapa) continue;
      const v = await lerCache("golpe:" + slugGolpe(n), Infinity);
      if (v) mapa[n] = v; else if (v === undefined) semDado.push(n);
    }
    if (semDado.length) throw new Error("Não consegui ler a coleção de golpes. Confira as regras do Firestore (coleção golpes).");
  }
  return mapa;
}

// Pacote offline: os golpes já estão em dia? (1 leitura, a da versão) Se sim, não precisa baixar a coleção de novo.
export async function golpesEmDia() {
  const v = await lerVersao(db, {forcar: true});
  return !!v && !!(await lerCache(COMPLETO, Infinity)) && (await lerCache("versao-dos-golpes", Infinity)) === v.golpes;
}
// Baixa a coleção inteira (1 leitura por golpe) e guarda; devolve quantos golpes são.
export async function baixarColecaoGolpes() {
  const v = await lerVersao(db, {forcar: true}), docs = await fonte.colecao();
  await apagarCache("golpe:");
  for (const {id, ...dados} of docs) await gravarCache("golpe:" + id, dados);
  await gravarCache(COMPLETO, true);
  if (v) await gravarCache("versao-dos-golpes", v.golpes);
  return docs.length;
}
