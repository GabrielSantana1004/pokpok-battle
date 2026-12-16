// Pacote offline: baixa para o aparelho tudo o que o jogo lê da internet durante uma partida
// (catálogo, golpes, dados e imagens dos Pokémon). As imagens ficam no cache do service worker (sw.js); o resto, no IndexedDB (cache.js).
import { listar } from "./firebase.js";
import { getFirestore } from "./vendor/firebase-sdk.js";
import { lerVersao } from "./versao.js";
import { golpesEmDia, baixarColecaoGolpes } from "./golpesdb.js";
import { spritesDe } from "./imagem.js";
import { executarPacote } from "./pacote-nucleo.js";

const CHAVE = "pbb_pacote";
export const estadoPacote = () => { try { return JSON.parse(localStorage.getItem(CHAVE)); } catch(e) { return null; } };

export async function baixarPacote(opcoes, progresso) {
  if (navigator.onLine === false) throw new Error("Sem internet. Conecte-se para baixar o pacote offline.");
  if (!("serviceWorker" in navigator)) throw new Error("Este navegador não suporta o modo offline.");
  await navigator.serviceWorker.ready.catch(() => {});
  if (!navigator.serviceWorker.controller) throw new Error("O modo offline ainda não foi ativado neste aparelho. Recarregue a página uma vez (o jogo precisa estar em https) e tente de novo.");
  try { await navigator.storage?.persist?.(); } catch(e) {} // pede ao navegador para não apagar o pacote quando faltar espaço
  const antes = estadoPacote();
  return executarPacote({
    // só lê o catálogo e os golpes de novo se a versão mudou (1 leitura para conferir); senão, só completa o que faltar das imagens
    catalogo: async () => { await lerVersao(getFirestore(), {forcar: true}); return listar(); },
    golpes: async () => (await golpesEmDia()) ? null : baixarColecaoGolpes(),
    sprites: spritesDe,
    baixar: async url => { const r = await fetch(url); if (!r.ok) return false; await r.arrayBuffer(); return true; }, // o service worker guarda a resposta
    agora: Date.now,
    registrar: r => localStorage.setItem(CHAVE, JSON.stringify({...r, golpes: r.golpes ?? antes?.golpes ?? 0}))
  }, opcoes, progresso);
}

export async function espacoUsadoMB() {
  try { const e = await navigator.storage.estimate(); return Math.round(e.usage / 1048576); } catch(e) { return null; }
}
