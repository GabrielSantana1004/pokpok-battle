// Modo Ginásios: 18 ginásios (um por tipo) + 1 sorteio. Cada ginásio é uma batalha contra o bot difícil, com equipe de 6 Pokémon
// sorteados que têm o tipo do ginásio e não são lendários/míticos. Sem captura no final; vencer rende XP triplo, 1 Poção e 1 Reviver
// e soma 1 no contador de vitórias daquele tipo (conta: ginasios = {Fire: 3, ...}). Funções puras: sem Firebase nem navegador.
import { TIPOS } from "./common.js";

export const GINASIOS = TIPOS;               // os 18 tipos, na mesma ordem do resto do jogo
export const GINASIO_ALEATORIO = "aleatorio"; // 19ª opção: sorteia um dos 18
export const GINASIO_NIVEL = "dificil";      // mesma dificuldade do modo difícil contra o bot
export const GINASIO_XP_VEZES = 3;           // vitória rende 3x o XP da vitória difícil

export const ehGinasio = t => GINASIOS.includes(t);
export const sortearTipoGinasio = (rng = Math.random, tem = () => true) => { const l = GINASIOS.filter(tem); return l.length ? l[Math.floor(rng() * l.length)] : null; };
// "aleatorio" vira um dos 18 tipos (só os que "tem" aceita, ex.: que têm Pokémon no catálogo); um tipo válido fica como está; qualquer outra coisa é recusada
export function tipoDoGinasio(escolha, rng = Math.random, tem = () => true) {
  if (escolha === GINASIO_ALEATORIO) { const t = sortearTipoGinasio(rng, tem); if (!t) throw new Error("Nenhum ginásio disponível: o catálogo não tem Pokémon suficientes."); return t; }
  if (!ehGinasio(escolha)) throw new Error("Ginásio desconhecido.");
  return escolha;
}
// Pokémon que podem formar a equipe do ginásio: pelo menos um dos tipos igual ao do ginásio. (Os lendários já saem do catálogo antes, em salas.js.)
export const doTipo = (catalogo, tipo) => catalogo.filter(p => (p.tipos || []).includes(tipo));

// Contadores de vitória por tipo: sempre devolve os 18 tipos (0 quando nunca venceu)
export const vitoriasPorTipo = d => Object.fromEntries(GINASIOS.map(t => [t, Math.max(0, Math.floor(Number(d?.[t]) || 0))]));
export const somarVitoria = (d, tipo) => ({...(d || {}), [tipo]: vitoriasPorTipo(d)[tipo] + 1});

// Ícone de cada tipo no botão do ginásio
export const ICONE_TIPO = {Normal: "⚪", Fire: "🔥", Water: "💧", Electric: "⚡", Grass: "🌿", Ice: "❄️", Fighting: "🥊", Poison: "☠️", Ground: "⛰️",
  Flying: "🪽", Psychic: "🔮", Bug: "🐛", Rock: "🪨", Ghost: "👻", Dragon: "🐲", Dark: "🌑", Steel: "⚙️", Fairy: "🧚"};
