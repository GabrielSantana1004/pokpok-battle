// Ranking (top 50): cada visita lia 50 documentos. Agora o resultado fica guardado por 5 minutos; sem internet mostra o último que foi visto.
import "./firebase.js"; // inicializa o app com o seu firebaseConfig
import { getFirestore, collection, query, orderBy, limit, getDocs } from "./vendor/firebase-sdk.js";
import { lerCache, gravarCache } from "./cache.js";
const TTL = 5 * 60 * 1000;
export const fonte = {
  top: async () => (await getDocs(query(collection(getFirestore(), "ranking"), orderBy("vitorias", "desc"), limit(50)))).docs.map(d => ({chave: d.id, ...d.data()}))
};
// → {lista, antigo}: antigo = true quando é o último ranking guardado (sem internet ou com a rede falhando)
export async function lerRanking() {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    const c = await lerCache("ranking", Infinity);
    if (c) return {lista: c, antigo: true};
    throw new Error("Sem internet e o ranking ainda não foi aberto neste aparelho.");
  }
  const novo = await lerCache("ranking", TTL); if (novo) return {lista: novo, antigo: false};
  try { const lista = await fonte.top(); await gravarCache("ranking", lista); return {lista, antigo: false}; }
  catch(e) { const velho = await lerCache("ranking", Infinity); if (velho) return {lista: velho, antigo: true}; throw e; }
}
