// Registra o service worker (app instalável + funcionamento sem internet) e avisa o resto do jogo quando a conexão muda.
// Service workers só funcionam em https (ou localhost): abrir o arquivo direto do disco não instala nada, mas o jogo continua funcionando como antes.
export const online = () => navigator.onLine;
// Outras partes do jogo podem ouvir: window.addEventListener("pbb:conexao", e => e.detail.online)
const avisar = () => window.dispatchEvent(new CustomEvent("pbb:conexao", {detail: {online: navigator.onLine}}));
addEventListener("online", avisar); addEventListener("offline", avisar);

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
  addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").then(reg => {
      reg.addEventListener("updatefound", () => { // versão nova baixada: vale na próxima abertura do app
        const novo = reg.installing;
        novo?.addEventListener("statechange", () => { if (novo.state === "installed" && navigator.serviceWorker.controller) window.dispatchEvent(new CustomEvent("pbb:atualizado")); });
      });
    }).catch(() => {});
  });
}

// Quem está logado tem a conta guardada no aparelho: liga a sincronização com o servidor (sincronia.js; carrega só quando precisa)
addEventListener("load", () => { try { if (localStorage.getItem("pbb_user")) import("./sincronia.js").then(m => m.iniciar()).catch(() => {}); } catch(e) {} });
