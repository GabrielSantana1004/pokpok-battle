// Fusão de três vias da conta: "base" (como a conta estava na última sincronização), "atual" (a cópia deste aparelho, com o que foi feito offline)
// e "servidor" (como está agora no Firestore, talvez mudada por outro aparelho). O resultado leva para o servidor SÓ o que este aparelho mudou
// em relação à base e mantém tudo o que o servidor mudou por outro lado. Função pura: sem navegador, sem Firebase (testada em teste-mesclar.mjs).
import { xpDe } from "./nivel.js";

const copia = v => v === undefined ? v : structuredClone(v);
const ordenar = v => Array.isArray(v) ? v.map(ordenar)
  : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => [k, ordenar(v[k])]))
  : v === undefined ? null : v;
export const iguais = (a, b) => JSON.stringify(ordenar(a)) === JSON.stringify(ordenar(b));

const SOMA = new Set(["vitorias", "pocoes", "revives", "zcristais", "caixasAbertas"]); // contadores: vale a diferença que este aparelho somou ou gastou
const UNIAO = new Set(["raidCapturados"]);                                              // listas que só crescem
const LISTA_POR = {capturas: "sala", times: "id"};                                      // listas de objetos, identificados por um campo
const MAPAS = new Set(["pokemons", "builds", "habilidades", "itensEq", "missoes", "permissoes", "itens", "niveis", "ginasios"]); // {id: valor}: cada id é tratado sozinho
const SO_SERVIDOR = new Set(["_hist"]);                                                 // controle da própria sincronização

function mesclarMapa(campo, b, a, s) {
  const B = b || {}, A = a || {}, R = {...(s || {})};
  for (const id of new Set([...Object.keys(B), ...Object.keys(A)])) {
    if (iguais(B[id], A[id])) continue;                    // este aparelho não mexeu: vale o servidor
    const va = A[id];
    if (va === undefined) { delete R[id]; continue; }      // apagado aqui
    if (campo === "itens" || campo === "ginasios") R[id] = Math.max(0, (R[id] || 0) + (va - (B[id] || 0))); // cópias de item e vitórias de ginásio: soma/gasto
    else if (campo === "niveis") R[id] = Math.max(R[id] || 0, va);                     // nível de Pokémon: nunca desce
    else R[id] = copia(va);
  }
  return R;
}
function mesclarLista(campo, b, a, s) {
  const por = LISTA_POR[campo], idx = l => new Map((l || []).map(x => [String(x?.[por]), x]));
  const B = idx(b), A = idx(a), R = idx(s);
  for (const id of new Set([...B.keys(), ...A.keys()])) {
    if (iguais(B.get(id), A.get(id))) continue;
    if (!A.has(id)) R.delete(id); else R.set(id, copia(A.get(id)));
  }
  return [...R.values()];
}

export function mesclar(base, atual, servidor) {
  const B = base || {}, A = atual || {}, S = servidor || {}, M = copia(S);
  for (const k of new Set([...Object.keys(B), ...Object.keys(A)])) {
    if (SO_SERVIDOR.has(k) || iguais(B[k], A[k])) continue;          // este aparelho não mexeu neste campo: vale o servidor
    const b = B[k], a = A[k], s = S[k];
    if (k === "xp") M.xp = Math.max(0, xpDe(S) + (xpDe(A) - xpDe(B))); // o XP pode ser calculado das vitórias em contas antigas: compara pelo valor efetivo
    else if (iguais(b, s)) { if (a === undefined) delete M[k]; else M[k] = copia(a); } // o servidor não mexeu: vale o que fiz
    else if (SOMA.has(k)) M[k] = Math.max(0, (s || 0) + ((a || 0) - (b || 0)));
    else if (UNIAO.has(k)) M[k] = [...new Set([...(s || []), ...(a || [])])];
    else if (LISTA_POR[k]) M[k] = mesclarLista(k, b, a, s);
    else if (MAPAS.has(k)) M[k] = mesclarMapa(k, b, a, s);
    else if (a === undefined) delete M[k];                            // os dois mexeram num valor único: vale o deste aparelho
    else M[k] = copia(a);
  }
  return M;
}
