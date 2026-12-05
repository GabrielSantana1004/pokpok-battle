// Quantas leituras do Firestore o jogo faz (rodar com: node teste-leituras.mjs)
import assert from "node:assert/strict";
const ok = t => console.log("ok - " + t);
const store = new Map();
globalThis.localStorage = {getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k)};
globalThis.location = {search: ""};
let onLine = true;
Object.defineProperty(globalThis, "navigator", {value: {get onLine() { return onLine; }}, configurable: true});
const real = Date.now; let deslocamento = 0; Date.now = () => real() + deslocamento;
const avancar = h => { deslocamento += h * 3600 * 1000; };

const FB = await import("./firebase.js"), VER = await import("./versao.js"), GOL = await import("./golpesdb.js"), RK = await import("./rankingapi.js");
const {slugGolpe} = await import("./golpesapi.js");

// ---- servidor de mentira que conta as leituras ----
const c = {catalogo: 0, versao: 0, golpe: 0, colecao: 0, ranking: 0, escritaVersao: 0};
let remota = {catalogo: 5, golpes: 3}, versaoNegada = false;
let catalogoRemoto = [{id: "a", nome: "Abra", hp: 25, stats: {atk: 20, def: 15}}, {id: "b", nome: "Bulbasaur", hp: 45}, {id: "c", nome: "Charmander", hp: 39}];
const golpesRemotos = {"swords-dance": {id: "swords-dance", efeito: "+2 atq"}, "recover": {id: "recover", efeito: "cura"}};
VER.fonte.ler = async () => { c.versao++; if (versaoNegada) throw new Error("permission-denied"); return {...remota}; };
VER.fonte.escrever = async (db, campo, valor) => { c.escritaVersao++; remota = {...remota, [campo]: valor}; };
FB.fonte.catalogo = async () => { c.catalogo++; return structuredClone(catalogoRemoto); };
let seq = 0;
FB.fonte.gravar = async (id, dados) => { id ||= "novo" + (++seq); const i = catalogoRemoto.findIndex(p => p.id === id); if (i >= 0) catalogoRemoto[i] = {...catalogoRemoto[i], ...dados}; else catalogoRemoto.push({id, ...dados}); return id; };
FB.fonte.apagar = async id => { catalogoRemoto = catalogoRemoto.filter(p => p.id !== id); };
GOL.fonte.golpe = async n => { c.golpe++; return structuredClone(golpesRemotos[slugGolpe(n)] ?? null); };
GOL.fonte.colecao = async () => { c.colecao++; return Object.values(golpesRemotos).map(g => structuredClone(g)); };
RK.fonte.top = async () => { c.ranking++; return [{chave: "ash", nick: "Ash", vitorias: 9}]; };
const copia = () => ({...c});

// ---- catálogo ----
{
  const l = await FB.listar(); assert.equal(l.length, 3);
  assert.deepEqual([c.catalogo, c.versao], [1, 1]);
  for (let i = 0; i < 50; i++) await FB.listar();
  assert.deepEqual([c.catalogo, c.versao], [1, 1]); ok("catálogo: 1 leitura inicial; 50 aberturas seguidas não leem nada");
  assert.equal((await FB.obter("b")).nome, "Bulbasaur"); assert.equal(c.catalogo, 1); ok("obter(id) usa o catálogo guardado (0 leituras)");
  avancar(13); await FB.listar();
  assert.deepEqual([c.catalogo, c.versao], [1, 2]); ok("13 h depois: só confere a versão (1 leitura), o catálogo não é relido");
  remota.catalogo = 6; catalogoRemoto[0] = {...catalogoRemoto[0], hp: 99}; avancar(13);
  assert.equal((await FB.listar()).find(p => p.id === "a").hp, 99);
  assert.deepEqual([c.catalogo, c.versao], [2, 3]); ok("versão nova no servidor: o catálogo é relido uma vez e vem atualizado");
  await FB.listar(); assert.equal(c.catalogo, 2);
}
// ---- edição pelo admin ----
{
  const antes = copia();
  await FB.salvar({nome: "Abra", hp: 30}, "a");                                   // edita
  const cat = await FB.listar();
  assert.equal(cat.find(p => p.id === "a").hp, 30); assert.equal(cat.find(p => p.id === "a").stats.atk, 20, "campos que o formulário não envia são mantidos");
  assert.equal(c.catalogo, antes.catalogo, "editar não relê o catálogo"); assert.equal(c.escritaVersao, antes.escritaVersao + 1);
  await FB.salvar({nome: "Zubat", hp: 40}); await FB.salvar({nome: "Zigzagoon", hp: 38});  // duas seguidas: a segunda espera o fim da janela
  assert.equal(c.escritaVersao, antes.escritaVersao + 1);
  await new Promise(r => setTimeout(r, 1700)); assert.equal(c.escritaVersao, antes.escritaVersao + 2, "edições seguidas viram 2 escritas de versão");
  assert.deepEqual((await FB.listar()).map(p => p.nome), ["Abra", "Bulbasaur", "Charmander", "Zigzagoon", "Zubat"]);
  await FB.remover("c"); assert.ok(!(await FB.listar()).some(p => p.id === "c"));
  assert.equal(c.catalogo, antes.catalogo); ok("admin: editar/criar/remover atualiza a cópia local sem reler e avisa os outros aparelhos pela versão");
  avancar(13); const v0 = c.versao; await FB.listar(); assert.equal(c.catalogo, antes.catalogo, "o próprio aparelho que editou já está em dia"); assert.equal(c.versao, v0 + 1);
}
// ---- atualizar à força ----
{ const a = c.catalogo; await FB.listar(true); assert.equal(c.catalogo, a + 1); ok("listar(true) (botão/?atualizar) lê de verdade"); }
// ---- sem permissão para ler a versão: cai para 24 h ----
{
  versaoNegada = true; avancar(13);                       // a versão guardada venceu (12 h) e agora a leitura é negada
  const antes = copia(); await FB.listar(); await FB.listar(); await FB.listar();
  assert.equal(c.catalogo, antes.catalogo, "catálogo baixado há 13 h (menos de 24 h): não relê"); assert.equal(c.versao, antes.versao + 1, "tentou a versão uma vez e não insiste");
  avancar(12); await FB.listar(); assert.equal(c.catalogo, antes.catalogo + 1, "passou de 24 h: relê o catálogo");
  versaoNegada = false; ok("sem acesso ao documento de versão: relê o catálogo a cada 24 h, sem insistir na versão");
}

// ---- golpes ----
{
  avancar(13);
  const a = copia(); let m = await GOL.golpesDe(["Swords Dance", "Tackle", "Quick Attack"]);
  assert.deepEqual(Object.keys(m), ["Swords Dance"]); assert.equal(c.golpe - a.golpe, 3);
  m = await GOL.golpesDe(["Swords Dance", "Tackle", "Quick Attack"]); assert.equal(c.golpe - a.golpe, 3, "segunda batalha: 0 leituras (os que não existem também ficam guardados)");
  avancar(48); await GOL.golpesDe(["Swords Dance", "Tackle"]); assert.equal(c.golpe - a.golpe, 3, "48 h depois continua sem ler");
  remota.golpes = 4; golpesRemotos.recover.efeito = "cura 50%"; avancar(13);
  m = await GOL.golpesDe(["Recover", "Tackle"]); assert.equal(m.Recover.efeito, "cura 50%"); assert.equal(c.golpe - a.golpe, 5, "versão nova: refaz a leitura dos golpes usados (2)");
  ok("golpes: cada um é lido uma vez e guardado sem prazo; só relê se a versão dos golpes mudar");
}
{ // pacote: coleção inteira
  const a = copia();
  assert.equal(await GOL.golpesEmDia(), false);
  assert.equal(await GOL.baixarColecaoGolpes(), 2); assert.equal(c.colecao - a.colecao, 1);
  assert.equal(await GOL.golpesEmDia(), true);
  const g = c.golpe; await GOL.golpesDe(["Nunca Vi Esse Golpe", "Recover"]); assert.equal(c.golpe, g, "com a coleção baixada, golpe que não existe nem é consultado");
  remota.golpes = 5; assert.equal(await GOL.golpesEmDia(), false);
  ok("pacote: com a coleção baixada, nenhuma leitura por golpe; 'em dia' = 1 leitura de versão");
}
// ---- ranking ----
{
  const a = c.ranking; await RK.lerRanking(); await RK.lerRanking(); await RK.lerRanking(); assert.equal(c.ranking - a, 1);
  avancar(0.1); await RK.lerRanking(); assert.equal(c.ranking - a, 2);
  onLine = false; const r = await RK.lerRanking(); assert.equal(r.antigo, true); assert.equal(r.lista[0].nick, "Ash"); onLine = true;
  RK.fonte.top = async () => { throw new Error("rede"); }; avancar(0.1); assert.equal((await RK.lerRanking()).antigo, true);
  ok("ranking: guardado por 5 min (visitas seguidas = 1 leitura de 50), e sem rede mostra o último visto");
}
console.log("TUDO CERTO (leituras do Firestore)");
process.exit(0);
