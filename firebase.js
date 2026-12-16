import { initializeApp } from "./vendor/firebase-sdk.js";
import { getFirestore, collection, getDocs, doc, addDoc, setDoc, deleteDoc }
  from "./vendor/firebase-sdk.js";
import { lerCache, gravarCache, apagarCache } from "./cache.js";
import { lerVersao, marcarVersao } from "./versao.js";

// COLE AQUI o firebaseConfig do seu projeto
// (Firebase Console > Configurações do projeto > Seus apps > App da Web)
const firebaseConfig = {
  apiKey: "AIzaSyCmAXdsYcTcc9A1FEqHIs9DN7FUyjVhxn0",
  authDomain: "pokpok-batle.firebaseapp.com",
  projectId: "pokpok-batle",
  storageBucket: "pokpok-batle.firebasestorage.app",
  messagingSenderId: "936852786881",
  appId: "1:936852786881:web:4b0dd01618e96a8a1dce40",
  measurementId: "G-H05X3LH3BX"
};

const db = getFirestore(initializeApp(firebaseConfig));
const col = collection(db, "pokemons");

// O catálogo é lido inteiro (1 leitura por Pokémon), então fica guardado no aparelho SEM prazo e só é lido de novo quando a versão dele (versao.js) mudou
// ou quando alguém pede (botão "Atualizar pacote offline" ou ?atualizar na URL, ex.: catalogo.html?atualizar). Editar/importar/remover aqui atualiza a cópia deste aparelho
// sem reler nada e avisa os outros aparelhos pela versão.
const SEM_VERSAO_TTL = 24 * 60 * 60 * 1000; // se não der para consultar a versão: relê o catálogo a cada 24 h
const mesclarProfundo = (a, b) => { const r = {...a}; for (const [k, v] of Object.entries(b)) r[k] = v && typeof v === "object" && !Array.isArray(v) && r[k] && typeof r[k] === "object" && !Array.isArray(r[k]) ? mesclarProfundo(r[k], v) : v; return r; };
const porNome = (a, b) => a.nome.localeCompare(b.nome);
export const fonte = { // o servidor, num só lugar (os testes trocam por um de mentira)
  catalogo: async () => (await getDocs(col)).docs.map(d => ({id: d.id, ...d.data()})),
  gravar: async (id, dados) => { if (id) { await setDoc(doc(db, "pokemons", id), dados, {merge: true}); return id; } return (await addDoc(col, dados)).id; }, // merge: mantém campos que o formulário não conhece (ex.: aprende)
  apagar: id => deleteDoc(doc(db, "pokemons", id))
};
let lendo = null;
const semRede = () => typeof navigator !== "undefined" && navigator.onLine === false;
// forcar = true lê do Firestore mesmo que a versão não tenha mudado (usado quando alguém pede para atualizar).
// Sem internet usa o catálogo guardado; com rede ruim, também.
export async function listar(forcar = false) {
  if (semRede()) {
    const c = await lerCache("catalogo", Infinity); if (c) return c;
    throw new Error("Sem internet e o catálogo ainda não foi baixado neste aparelho. Conecte-se uma vez e baixe o pacote offline no lobby.");
  }
  const manual = forcar || (typeof location !== "undefined" && /[?&]atualizar\b/.test(location.search));
  const guardado = manual ? undefined : await lerCache("catalogo", Infinity);
  let versao = null;
  if (guardado) {
    versao = await lerVersao(db); // no máximo 1 leitura a cada 12 h
    const minha = await lerCache("versao-do-catalogo", Infinity);
    if (versao && minha === undefined) { await gravarCache("versao-do-catalogo", versao.catalogo); return guardado; } // cópia de antes do controle de versão: considera em dia
    if (versao && minha === versao.catalogo) return guardado;                                                           // nada mudou: nenhuma leitura do catálogo
    if (!versao && await lerCache("catalogo", SEM_VERSAO_TTL)) return guardado;
  } else versao = await lerVersao(db, {forcar: true}); // a versão é lida ANTES do catálogo: se mudar no meio, a próxima conferência percebe
  lendo ||= (async () => {
    try {
      const lista = (await fonte.catalogo()).sort(porNome);
      if (lista.length) { await gravarCache("catalogo", lista); if (versao) await gravarCache("versao-do-catalogo", versao.catalogo); } // catálogo vazio não é guardado: o primeiro import aparece na hora
      return lista;
    } catch(e) {
      const velho = forcar ? undefined : await lerCache("catalogo", Infinity); // rede ruim: usa o que está guardado
      if (velho) return velho;
      throw e;
    }
  })().finally(() => { lendo = null; });
  return structuredClone(await lendo);
}
export async function obter(id) { return (await listar()).find(p => p.id === id) || null; } // do catálogo guardado: não lê o Firestore

async function atualizarLocal(id, dados) { // mantém a cópia deste aparelho igual ao que foi gravado, sem reler 300 documentos
  const c = await lerCache("catalogo", Infinity); if (!c) return;
  const i = c.findIndex(p => p.id === id);
  if (dados === null) { if (i >= 0) c.splice(i, 1); } else if (i >= 0) c[i] = {...mesclarProfundo(c[i], dados), id}; else c.push({id, ...dados});
  await gravarCache("catalogo", c.sort(porNome));
}
export async function salvar(p, id) {
  const {id: _ignorar, ...dados} = p;
  id = await fonte.gravar(id, dados);
  await atualizarLocal(id, dados); await marcarVersao(db, "catalogo");
  return id;
}
export async function remover(id) { await fonte.apagar(id); await atualizarLocal(id, null); await marcarVersao(db, "catalogo"); }

// Exemplos para popular o catálogo vazio (botão na página do catálogo)
export const EXEMPLOS = [
  {nome:"Garchomp", tipos:["Dragon","Ground"], hp:108, atk:130, def:95, spa:80, spd:85, spe:102,
   mv:[{nome:"Earthquake",tipo:"Ground",cat:"fisico"},{nome:"Dragon Claw",tipo:"Dragon",cat:"fisico"},
       {nome:"Stone Edge",tipo:"Rock",cat:"fisico"},{nome:"Swords Dance",tipo:"Normal",cat:"status"}]},
  {nome:"Charizard", tipos:["Fire","Flying"], hp:78, atk:84, def:78, spa:109, spd:85, spe:100,
   mv:[{nome:"Flamethrower",tipo:"Fire",cat:"especial"},{nome:"Air Slash",tipo:"Flying",cat:"especial"},
       {nome:"Dragon Pulse",tipo:"Dragon",cat:"especial"},{nome:"Roost",tipo:"Flying",cat:"status"}]},
  {nome:"Blastoise", tipos:["Water"], hp:79, atk:83, def:100, spa:85, spd:105, spe:78,
   mv:[{nome:"Hydro Pump",tipo:"Water",cat:"especial"},{nome:"Ice Beam",tipo:"Ice",cat:"especial"},
       {nome:"Flash Cannon",tipo:"Steel",cat:"especial"},{nome:"Earthquake",tipo:"Ground",cat:"fisico"}]}
];
