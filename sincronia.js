// Sincronização da conta entre este aparelho e o Firestore.
// A conta mora no aparelho (armazem.js: "usuarios/<conta>") e o jogo sempre lê e grava lá, com ou sem internet. Quando há internet, esta sincronização:
//   1. lê a conta no servidor; 2. funde (mesclar.js) o que ESTE aparelho mudou desde a última sincronização com o que o servidor tem agora; 3. grava no servidor.
// "meta/<conta>" guarda a base (a conta como estava na última sincronização) e se há alterações a enviar.
import "./firebase.js";
import * as SDK from "./vendor/firebase-sdk.js";
import * as armazem from "./armazem.js";
import { mesclar, iguais } from "./mesclar.js";
import { xpDe } from "./nivel.js";

// O servidor, num só lugar (os testes trocam por um de mentira)
export const servidor = {
  transacao: (chave, fn) => SDK.runTransaction(SDK.getFirestore(), async tx => {
    const r = SDK.doc(SDK.getFirestore(), "usuarios", chave), s = await tx.get(r);
    return fn(s.exists() ? s.data() : null, M => tx.set(r, M));
  }),
  ler: async chave => { const s = await SDK.getDoc(SDK.doc(SDK.getFirestore(), "usuarios", chave)); return s.exists() ? s.data() : null; },
  ranking: (chave, dados) => SDK.setDoc(SDK.doc(SDK.getFirestore(), "ranking", chave), dados)
};

const online = () => !(typeof navigator !== "undefined" && navigator.onLine === false);
const copia = v => v == null ? v : structuredClone(v);
const novoV = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const CAM = c => "usuarios/" + c, META = c => "meta/" + c;
export const lerReplica = chave => armazem.ler(CAM(chave));

// Primeira cópia da conta neste aparelho (conta criada agora, ou baixada no login)
export const semear = (chave, dados) => armazem.exclusivo(() => armazem.gravar([[CAM(chave), dados], [META(chave), {base: copia(dados), pendente: null, sujo: false, sync: Date.now()}]]));

// Aplica na cópia local o que o servidor devolveu. Se o jogador mexeu na conta enquanto o envio acontecia, essas mudanças são refeitas por cima (mesma fusão).
async function fecharLocal(chave, A0, M) {
  await armazem.exclusivo(async () => {
    const A1 = await armazem.ler(CAM(chave));
    const local = A1 && A0 && !iguais(A1, A0) ? mesclar(A0, A1, M) : M;
    await armazem.gravar([[CAM(chave), local], [META(chave), {base: copia(M), pendente: null, sujo: !iguais(local, M), sync: Date.now()}]]);
  });
  armazem.avisar([CAM(chave)]);
}

async function executar(chave) {
  const [meta0, A0] = await armazem.exclusivo(async () => [await armazem.ler(META(chave)), await armazem.ler(CAM(chave))]);
  const meta = meta0 || {base: null, pendente: null, sujo: false, sync: 0};
  if (meta.pendente) { // um envio anterior ficou sem resposta: ele chegou ao servidor ou não? (o servidor guarda a lista dos últimos envios em _hist)
    const S = await servidor.ler(chave);
    if (S && (S._hist || []).includes(meta.pendente.v)) { await fecharLocal(chave, meta.pendente.A0, meta.pendente.M); return executar(chave); } // chegou: não envia de novo (não conta em dobro)
    await armazem.exclusivo(async () => armazem.gravar([[META(chave), {...((await armazem.ler(META(chave))) || meta), pendente: null}]])); // não chegou
    return executar(chave);
  }
  const r = await servidor.transacao(chave, async (S, gravar) => {
    if (!S) return {semConta: true};
    if (!A0 || !meta.base) return {M: S, enviou: false};            // cópia nova: só baixa
    const M = mesclar(meta.base, A0, S);
    if (iguais(M, S)) return {M: S, enviou: false};
    const v = novoV(); M._hist = [...(S._hist || []), v].slice(-8);
    await armazem.gravar([[META(chave), {...meta, pendente: {v, M: copia(M), A0: copia(A0)}}]]); // anota ANTES de enviar
    gravar(M);
    return {M, enviou: true};
  });
  if (r.semConta) return {ok: false, motivo: "sem-conta"};
  await fecharLocal(chave, A0, r.M);
  if (r.enviou && (r.M.vitorias || 0) > 0) { // ranking público: refeito a partir da conta já fundida
    try { await servidor.ranking(chave, {nick: r.M.nick || chave, vitorias: r.M.vitorias || 0, xp: xpDe(r.M)}); } catch(e) { console.warn("Ranking não atualizado:", e.message); }
  }
  return {ok: true, enviou: r.enviou};
}

const andamento = new Map();
export function sincronizarConta(chave) {
  if (!online()) return Promise.resolve({ok: false, motivo: "offline"});
  if (andamento.has(chave)) return andamento.get(chave);
  const p = executar(chave).catch(erro => { console.warn("Sincronização falhou:", erro?.message || erro); return {ok: false, motivo: "erro", erro}; })
    .finally(() => { andamento.delete(chave); mostrar(); });
  andamento.set(chave, p); mostrar();
  return p;
}
export async function contasPendentes() { // contas com alterações ainda não enviadas
  const r = [];
  for (const c of await armazem.listar("meta/")) { const m = await armazem.ler(c); if (m?.sujo || m?.pendente) r.push(c.slice(5)); }
  return r;
}
export async function sincronizarPendentes() {
  if (!online()) return [];
  return Promise.all((await contasPendentes()).map(sincronizarConta));
}

// Antes de ler a conta: com internet, traz o que mudou em outro aparelho, mas só se a cópia deste aparelho tem mais de "idadeMax" (30 min) ou ainda não existe.
// (Quem joga em um aparelho só quase nunca tem o que puxar; trocas e partidas com outro jogador já puxam a conta na hora.) Alterações pendentes NÃO são enviadas aqui:
// isso é feito por agendar()/iniciar(), juntando várias alterações num envio só. A leitura nunca fica presa à rede: passado o tempo, usa a cópia local.
const espera = ms => new Promise(r => { const t = setTimeout(r, ms); t.unref?.(); });
export async function garantirReplica(chave, idadeMax = 30 * 60 * 1000) {
  if (!online()) return;
  const [meta, A] = await Promise.all([armazem.ler(META(chave)), armazem.ler(CAM(chave))]);
  if (A && meta && !meta.pendente && Date.now() - (meta.sync || 0) < idadeMax) return;
  await Promise.race([sincronizarConta(chave), espera(A ? 4000 : 10000)]);
}
// Login: deixa a cópia desta conta pronta e atualizada neste aparelho
export async function trazerConta(chave) {
  await sincronizarConta(chave);
  if (!(await lerReplica(chave))) throw new Error("Não consegui baixar a sua conta para este aparelho. Confira a internet e tente de novo.");
}

const timers = new Map();
export function agendar(chave, ms = 20000) { // depois de gravar no aparelho: envia em 20 s (várias gravações seguidas viram um envio só = 1 leitura e 1 escrita no servidor)
  clearTimeout(timers.get(chave));
  if (!online()) { mostrar(); return; }
  const t = setTimeout(() => { timers.delete(chave); sincronizarConta(chave); }, ms); t.unref?.(); timers.set(chave, t);
  mostrar();
}

// ----- indicador no menu: ☁️ sincronizado · 🔄 sincronizando · 🕓 a enviar · ✈️ offline -----
export async function estado() {
  const pend = (await contasPendentes()).length;
  if (andamento.size) return {tipo: "sincronizando", texto: "🔄 Sincronizando…", pend};
  if (!online()) return {tipo: "offline", texto: pend ? "✈️ Offline · alterações guardadas" : "✈️ Offline", pend};
  if (pend) return {tipo: "pendente", texto: "🕓 Alterações a enviar", pend};
  return {tipo: "ok", texto: "☁️ Sincronizado", pend};
}
async function mostrar() {
  try {
    const e = await estado();
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("pbb:sincronia", {detail: e}));
    const el = typeof document !== "undefined" && document.getElementById("nav-sync");
    if (el) { el.textContent = e.texto; el.dataset.estado = e.tipo; }
  } catch(err) {}
}
const contaLogada = () => { try { return JSON.parse(localStorage.getItem("pbb_user"))?.chave || null; } catch(e) { return null; } };
let iniciado = false;
export function iniciar() {
  if (iniciado || typeof window === "undefined") return; iniciado = true;
  const nav = document.getElementById("nav");
  if (nav && !document.getElementById("nav-sync")) { // o indicador só aparece para quem está logado
    const b = document.createElement("button"); b.id = "nav-sync"; b.className = "nav-sync"; b.type = "button"; b.title = "Toque para sincronizar agora";
    b.onclick = () => ciclo(true); nav.appendChild(b);
  }
  // Envia o que estiver pendente e, só se a cópia da conta tiver mais de 30 min (ou "forcar"), puxa o que mudou no servidor. Conta em dia e sem alterações = nenhuma leitura.
  const ciclo = async (forcar = false) => {
    if (!online()) { mostrar(); return; }
    const chave = contaLogada();
    await sincronizarPendentes();
    if (!chave) return;
    const m = await armazem.ler(META(chave));
    if (forcar || !m?.sync || Date.now() - m.sync > 30 * 60 * 1000) await sincronizarConta(chave);
  };
  addEventListener("online", () => ciclo()); addEventListener("offline", mostrar);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") ciclo(); else sincronizarPendentes(); }); // ao sair do app, tenta enviar o que ficou pendente
  setInterval(() => ciclo(), 60000);
  armazem.limparSalasLocais().catch(() => {});
  ciclo(); mostrar();
}
