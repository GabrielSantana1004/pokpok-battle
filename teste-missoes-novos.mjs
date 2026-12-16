// Os 51 Pokémon novos nas Missões e na Raid (conferência de "Atualizar tudo"). Catálogo de mentira com os nomes que a PokéAPI dá.
import assert from "node:assert/strict";
import { conferirMissoes, acharNovo } from "./missoes-conferir.js";
import { NOVOS } from "./novos-pokemons.js";
import { MISSOES, requisitos, ehLendarioOuMitico } from "./missoes-dados.js";
import { chefesPossiveis } from "./raid.js";
import { ehLendario } from "./pokemons.js";
let n = 0; const t = (nome, f) => { f(); n++; console.log("ok -", nome); };

const TIPOS = { // tipos dos novos (só os que importam para as missões)
  "Raticate": ["Normal"], "Raticate Alola": ["Dark", "Normal"], "Fearow": ["Normal", "Flying"], "Sandslash Alola": ["Ice", "Steel"], "Raichu Alola": ["Electric", "Psychic"],
  "Ninetales Alola": ["Ice", "Fairy"], "Vileplume": ["Grass", "Poison"], "Arcanine Hisui": ["Fire", "Rock"], "Poliwrath": ["Water", "Fighting"], "Golem Alola": ["Rock", "Electric"],
  "Rapidash Galar": ["Psychic", "Fairy"], "Slowking Galar": ["Poison", "Psychic"], "Dewgong": ["Water", "Ice"], "Muk Alola": ["Poison", "Dark"], "Electrode Hisui": ["Electric", "Grass"],
  "Exeggutor Alola": ["Grass", "Dragon"], "Marowak Alola": ["Fire", "Ghost"], "Weezing Galar": ["Poison", "Fairy"], "Mr Mime Galar": ["Ice", "Psychic"],
  "Tauros Paldea Combat Breed": ["Fighting"], "Tauros Paldea Aqua Breed": ["Fighting", "Water"], "Tauros Paldea Blaze Breed": ["Fighting", "Fire"], "Ditto": ["Normal"],
  "Articuno Galar": ["Psychic", "Flying"], "Zapdos Galar": ["Fighting", "Flying"], "Moltres Galar": ["Dark", "Flying"], "Typhlosion": ["Fire"], "Typhlosion Hisui": ["Fire", "Ghost"],
  "Banette": ["Ghost"], "Rotom Heat": ["Electric", "Fire"], "Rotom Frost": ["Electric", "Ice"], "Rotom Wash": ["Electric", "Water"], "Rotom Fan": ["Electric", "Flying"], "Rotom Mow": ["Electric", "Grass"],
  "Lilligant": ["Grass"], "Lilligant Hisui": ["Grass", "Fighting"], "Darmanitan": ["Fire"], "Darmanitan Galar Standard": ["Ice"], "Zoroark Hisui": ["Normal", "Ghost"], "Stunfisk Galar": ["Ground", "Steel"],
  "Goodra Hisui": ["Steel", "Dragon"], "Decidueye Hisui": ["Grass", "Fighting"], "Avalugg Hisui": ["Ice", "Rock"], "Lycanroc Midnight": ["Rock"], "Lycanroc Dusk": ["Rock"], "Wishiwashi": ["Water"],
  "Toxtricity Low Key": ["Electric", "Poison"], "Basculegion Female": ["Water", "Ghost"], "Scream Tail": ["Fairy", "Psychic"], "Brute Bonnet": ["Grass", "Dark"], "Flutter Mane": ["Ghost", "Fairy"]
};
const nomes = Object.keys(TIPOS);
const cat = [...nomes.map((nome, i) => ({id: String(1000 + i), nome, tipos: TIPOS[nome], mv: [1]})),
  {id: "1", nome: "Charmander", tipos: ["Fire"], mv: [1]}, {id: "2", nome: "Zapdos", tipos: ["Electric", "Flying"], mv: [1]}, {id: "3", nome: "Registeel", tipos: ["Steel"], mv: [1]},
  {id: "4", nome: "Eternatus", tipos: ["Poison", "Dragon"], mv: [1]}, {id: "5", nome: "Koraidon", tipos: ["Fighting", "Dragon"], mv: [1]}, {id: "6", nome: "Pecharunt", tipos: ["Poison", "Ghost"], mv: [1]}];

t("a lista tem 51 Pokémon e todos são achados no catálogo (inclusive Darmanitan e Wishiwashi pelas formas padrão)", () => {
  assert.equal(NOVOS.length, 51); assert.equal(nomes.length, 51);
  for (const x of NOVOS) assert.ok(acharNovo(cat, x.slug), x.slug + " não achado");
});
t("só as 3 aves de Galar são lendárias; nenhum outro dos 51 é tratado como lendário", () => {
  const leg = nomes.filter(ehLendarioOuMitico); assert.deepEqual(leg.sort(), ["Articuno Galar", "Moltres Galar", "Zapdos Galar"]);
});
t("as 3 aves de Galar são chefes possíveis da Raid", () => {
  const r = chefesPossiveis(cat).map(p => p.nome); for (const n of ["Articuno Galar", "Zapdos Galar", "Moltres Galar"]) assert.ok(r.includes(n), n);
  assert.ok(!r.includes("Scream Tail") && !r.includes("Flutter Mane"));
});
t("os outros 48 entram em pelo menos uma missão de tipo", () => {
  const tipos = MISSOES.filter(m => m.grupo === "tipos"), req = new Set(tipos.flatMap(m => requisitos(m, cat).map(p => p.nome)));
  for (const n of nomes) if (!ehLendario(n)) assert.ok(req.has(n), n + " fora das missões de tipo");
  for (const n of ["Articuno Galar", "Zapdos Galar", "Moltres Galar"]) assert.ok(!req.has(n), n + " é da Raid, não de missão de tipo");
});
t("Paradoxo do passado: Scream Tail, Brute Bonnet e Flutter Mane", () => {
  const m = MISSOES.find(x => x.id === "koraidon"), req = requisitos(m, cat).map(p => p.nome).sort(); assert.deepEqual(req, ["Brute Bonnet", "Flutter Mane", "Scream Tail"]);
});
t("Herói de Galar pega as formas de Galar (inclusive Darmanitan de Galar e as aves) e Pokédex pega todos", () => {
  const g = requisitos(MISSOES.find(x => x.id === "eternatus"), cat).map(p => p.nome);
  for (const n of ["Rapidash Galar", "Slowking Galar", "Weezing Galar", "Mr Mime Galar", "Stunfisk Galar", "Darmanitan Galar Standard", "Articuno Galar", "Zapdos Galar", "Moltres Galar"]) assert.ok(g.includes(n), n);
  assert.ok(!g.includes("Typhlosion Hisui"));
  assert.equal(requisitos(MISSOES.find(x => x.id === "arceus"), cat).length, cat.length); // Arceus não está neste catálogo de teste
});
t("conferirMissoes: sem avisos com o catálogo completo, e avisa o que falta quando o catálogo está pela metade", () => {
  const r = conferirMissoes(cat, NOVOS); assert.equal(r.novosNoCatalogo, 51); assert.ok(r.linhas.some(l => l.startsWith("Raid") && l.includes("Zapdos Galar")));
  assert.ok(r.linhas.some(l => l.includes("Ecos do passado") && l.includes("Flutter Mane")));
  assert.ok(!r.avisos.some(a => /não entrou|lendário|fora das missões/.test(a)), r.avisos.join(" | "));
  const meio = conferirMissoes(cat.filter(p => p.nome !== "Ditto"), NOVOS); assert.ok(meio.avisos.some(a => a.includes("Ainda não estão no catálogo") && a.includes("Ditto")));
});
console.log(`TUDO CERTO (${n} grupos: missões e Raid com os novos)`);
