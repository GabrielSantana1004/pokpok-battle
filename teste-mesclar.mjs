// Teste da fusão offline/online da conta (rodar com: node teste-mesclar.mjs)
import assert from "node:assert/strict";
import { mesclar, iguais } from "./mesclar.js";
const ok = t => console.log("ok - " + t);
const poke = (esp, extra = {}) => ({esp, ivs: {hp: 20}, shiny: false, ...extra});
const base = {nick: "Ash", senha: "h", vitorias: 5, pocoes: 3, revives: 0, xp: 100, zcristais: 1, caixasAbertas: 0, inicial: "1",
  pokemons: {p1: poke("1"), p2: poke("4"), p3: poke("7", {apelido: "Tortuga"})}, builds: {p1: ["A", "B"]}, niveis: {p1: 51}, itens: {a: 2},
  itensEq: {}, habilidades: {}, missoes: {}, times: [{id: "t1", nome: "Time 1", ids: ["p1"]}], capturas: [], raidCapturados: ["150"], permissoes: {}};

// 1) nada mudou aqui: o resultado é exatamente o servidor (mesmo que outro aparelho tenha mudado)
{ const S = {...base, vitorias: 9, pokemons: {...base.pokemons, p9: poke("25")}};
  assert.deepEqual(mesclar(base, base, S), S); ok("sem mudanças locais, vale o servidor"); }

// 2) contadores: soma da diferença, sem perder o que o outro aparelho fez
{ const A = {...base, vitorias: 6, pocoes: 4, xp: 120};              // vitória offline: +1 vitória, +1 poção, +20 XP
  const S = {...base, vitorias: 8, pocoes: 1, xp: 160};              // outro aparelho: +3 vitórias, gastou 2 poções
  const M = mesclar(base, A, S);
  assert.equal(M.vitorias, 9); assert.equal(M.pocoes, 2); assert.equal(M.xp, 180); ok("contadores somam as diferenças dos dois lados"); }
{ const A = {...base, pocoes: 0}, S = {...base, pocoes: 1};          // os dois gastaram a última poção: nunca fica negativo
  assert.equal(mesclar(base, A, S).pocoes, 0); ok("contador nunca fica negativo"); }
{ const b = {vitorias: 7}, A = {vitorias: 8, xp: 160}, S = {vitorias: 7}; // conta antiga: XP calculado das vitórias (7 x 20 = 140)
  assert.equal(mesclar(b, A, S).xp, 160); assert.equal(mesclar(b, A, {vitorias: 9}).xp, 200); /* servidor já valia 180 (9 x 20) + 20 feitos aqui */ ok("XP de conta antiga (sem campo xp) é comparado pelo valor efetivo"); }

// 3) Pokémon: cada id sozinho
{ const A = {...base, pokemons: {p1: base.pokemons.p1, p3: poke("7", {apelido: "Bulba"}), p5: poke("25")}};   // aqui: renomeou p3, capturou p5, soltou p2
  const S = {...base, pokemons: {...base.pokemons, p6: poke("133"), p1: poke("1", {apelido: "Nos2"})}};      // servidor: ganhou p6 e renomeou p1
  const M = mesclar(base, A, S);
  assert.deepEqual(Object.keys(M.pokemons).sort(), ["p1", "p3", "p5", "p6"]);
  assert.equal(M.pokemons.p3.apelido, "Bulba"); assert.equal(M.pokemons.p1.apelido, "Nos2"); assert.ok(!M.pokemons.p2);
  ok("Pokémon: capturas dos dois lados ficam, mudança só de um lado vale, apagado aqui some"); }
{ const S = {...base, pokemons: {p1: base.pokemons.p1}};            // troca feita no servidor: p2 e p3 saíram; aqui ninguém mexeu neles
  const A = {...base, vitorias: 6};
  const M = mesclar(base, A, S); assert.deepEqual(Object.keys(M.pokemons), ["p1"]); assert.equal(M.vitorias, 6); ok("Pokémon trocado pelo servidor não volta"); }

// 4) itens, níveis, listas
{ const A = {...base, itens: {a: 1, b: 1}, niveis: {p1: 52, p2: 51}}, S = {...base, itens: {a: 5}, niveis: {p1: 53}};
  const M = mesclar(base, A, S);
  assert.deepEqual(M.itens, {a: 4, b: 1}); assert.deepEqual(M.niveis, {p1: 53, p2: 51}); ok("itens somam a diferença, nível nunca desce"); }
{ const A = {...base, raidCapturados: ["150", "151"], capturas: [{tipo: "bot", esp: "4", sala: "0AAAA"}]}, S = {...base, raidCapturados: ["150", "249"], capturas: [{tipo: "bot", esp: "7", sala: "XYZ12"}]};
  const M = mesclar(base, A, S);
  assert.deepEqual(M.raidCapturados.sort(), ["150", "151", "249"]); assert.deepEqual(M.capturas.map(c => c.sala).sort(), ["0AAAA", "XYZ12"]); ok("raidCapturados une; capturas pendentes dos dois lados ficam"); }
{ const b = {...base, capturas: [{tipo: "bot", esp: "4", sala: "0AAAA"}]}, A = {...b, capturas: []}, S = {...b, capturas: [...b.capturas, {tipo: "bot", esp: "7", sala: "0BBBB"}]};
  assert.deepEqual(mesclar(b, A, S).capturas.map(c => c.sala), ["0BBBB"]); ok("captura concluída aqui sai da lista, a nova do servidor fica"); }
{ const A = {...base, times: [{id: "t2", nome: "B", ids: []}, {id: "t1", nome: "Time 1", ids: ["p1"]}]};  // reordenou e criou
  assert.deepEqual(mesclar(base, A, base).times.map(t => t.id), ["t2", "t1"]); ok("times: servidor não mexeu, vale a ordem daqui"); }

// 5) valores únicos e permissões
{ const A = {...base, raidAtual: {esp: "150", shiny: false}, permissoes: {shinyLivre: true}}, S = {...base, raidAtual: {esp: "249"}};
  const M = mesclar(base, A, S); assert.deepEqual(M.raidAtual, {esp: "150", shiny: false}); assert.equal(M.permissoes.shinyLivre, true);
  { const b = {...base, raidAtual: {esp: "150"}}; assert.equal(mesclar(b, {...b, raidAtual: null}, {...b, raidAtual: {esp: "1"}}).raidAtual, null); } ok("valor único mexido nos dois lados: vale o daqui; permissão dada pelo admin passa"); }
{ const S = {...base, permissoes: {shinyLivre: true}, _hist: ["x"]}; assert.deepEqual(mesclar(base, {...base, vitorias: 6}, S).permissoes, {shinyLivre: true});
  assert.deepEqual(mesclar(base, {...base, _hist: ["y"], vitorias: 6}, S)._hist, ["x"]); ok("campos de controle (_hist) são sempre do servidor"); }

// 6) propriedades
{ const A = {...base, vitorias: 6, pokemons: {...base.pokemons, p5: poke("25")}}, S = {...base, vitorias: 7};
  const M = mesclar(base, A, S);
  assert.ok(iguais(mesclar(M, M, M), M)); assert.equal(mesclar(base, A, S).vitorias, 8); assert.ok(!iguais(base, A)); assert.ok(iguais({a: 1, b: undefined}, {a: 1})); ok("fusão estável (M com M é M) e comparação ignora undefined"); }
{ const A = {...base, vitorias: 6}; const M = mesclar(base, A, base); assert.equal(base.vitorias, 5); assert.equal(A.vitorias, 6); M.pokemons.x = 1; assert.ok(!base.pokemons.x); ok("não altera os documentos recebidos"); }
console.log("TUDO CERTO (fusão de contas)");
