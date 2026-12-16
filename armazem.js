// Armazém local de documentos do jogo (IndexedDB; memória como alternativa quando o navegador não tem). Chave = caminho: "usuarios/ash", "salas/0ABCD", "meta/ash".
// exclusivo(fn) deixa uma operação de cada vez, mesmo entre abas abertas (Web Locks), para duas telas não gravarem por cima uma da outra.
const BANCO = "pbb_dados", LOJA = "docs", mem = new Map();
let abrindo = null, usarMem = typeof indexedDB === "undefined";
const copia = v => v == null ? v : structuredClone(v);

function abrir() {
  return abrindo ||= new Promise((ok, erro) => {
    try { const r = indexedDB.open(BANCO, 1); r.onupgradeneeded = () => r.result.createObjectStore(LOJA); r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error); }
    catch(e) { erro(e); }
  }).catch(() => { usarMem = true; return null; }); // navegador sem IndexedDB (aba anônima antiga...): guarda só enquanto a página estiver aberta
}
const banco = async () => usarMem ? null : await abrir();
export const persistente = async () => !!(await banco());

export async function ler(caminho) {
  const db = await banco();
  if (!db) return copia(mem.get(caminho));
  return new Promise((ok, erro) => { const t = db.transaction(LOJA, "readonly"), r = t.objectStore(LOJA).get(caminho); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => erro(t.error); });
}
// escritas: [[caminho, dados | null (apaga)], ...] — todas juntas ou nenhuma
export async function gravar(escritas) {
  const db = await banco();
  if (!db) { for (const [c, d] of escritas) d == null ? mem.delete(c) : mem.set(c, copia(d)); return; }
  await new Promise((ok, erro) => {
    const t = db.transaction(LOJA, "readwrite"), s = t.objectStore(LOJA);
    for (const [c, d] of escritas) d == null ? s.delete(c) : s.put(copia(d), c);
    t.oncomplete = ok; t.onerror = t.onabort = () => erro(t.error);
  });
}
export async function listar(prefixo) { // caminhos que começam com o prefixo
  const db = await banco();
  if (!db) return [...mem.keys()].filter(k => k.startsWith(prefixo)).sort();
  return new Promise((ok, erro) => {
    const t = db.transaction(LOJA, "readonly"), r = t.objectStore(LOJA).getAllKeys(IDBKeyRange.bound(prefixo, prefixo + "\uffff"));
    t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => erro(t.error);
  });
}

let fila = Promise.resolve();
export function exclusivo(fn) {
  if (!usarMem && typeof navigator !== "undefined" && navigator.locks?.request) return navigator.locks.request("pbb-dados", fn);
  const p = fila.then(fn, fn); fila = p.catch(() => {}); return p;
}

// ----- avisos de mudança (para "ouvir" uma sala ou conta no aparelho; vale também entre abas) -----
const ouvintes = new Map();
let canal = null;
const disparar = c => ouvintes.get(c)?.forEach(cb => { try { cb(); } catch(e) { console.error(e); } });
try { canal = new BroadcastChannel("pbb-dados"); canal.onmessage = e => disparar(e.data); canal.unref?.(); } catch(e) {}
export function observar(caminho, cb) {
  if (!ouvintes.has(caminho)) ouvintes.set(caminho, new Set());
  ouvintes.get(caminho).add(cb);
  return () => ouvintes.get(caminho)?.delete(cb);
}
export function avisar(caminhos) { for (const c of caminhos) { disparar(c); try { canal?.postMessage(c); } catch(e) {} } }

// Salas locais (bot, torre, raid) já vencidas: apaga para não acumular
export async function limparSalasLocais(agora = Date.now()) {
  let n = 0;
  for (const c of await listar("salas/")) {
    const d = await ler(c), fim = d?.expiraEm?.seconds ? d.expiraEm.seconds * 1000 : 0;
    if (!d || (fim && fim < agora)) { await gravar([[c, null]]); n++; }
  }
  return n;
}
