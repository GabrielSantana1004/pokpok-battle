// Regras da batalha (funções puras: recebem o estado da sala e o alteram).
// Visão geral do estado (tudo cabe no documento da sala):
//   s.campo            {clima:{t,n}|null, terreno:{t,n}|null, sala:n}      clima: chuva sol areia granizo neve
//   s.j[k].lado        armadilhas (rocha, espinhos, venenosa, teia), telas (reflect, luz, veu, vento, protecaoStatus, nevoa), desejo, futuro
//   s.j[k].equipe[i]   hpAtual, cond, conf, tox, sonoRest, est{} e vol{} (efeitos "voláteis": substituto, semente, preso, protegido...)
//   s.j[k].pivo        true quando o jogador precisa escolher um Pokémon para entrar (U-turn, Baton Pass)
import { REGRAS, statsFinais, calcularDano } from "./regras.js";
import { multTipo } from "./common.js";
import { golpeZ } from "./zmoves.js";
import { itemCtx, itemId, multStatItem, danoItemMult, extensao, ehBaga, BAGA_TIPO, GEMA_TIPO, BAGA_ESPERA, ehEscolha, itemPorId } from "./itens.js";
import { habCtx, contatoDe, ehVento, ehSom, ehSoco, habId, multStat, imuneHab, tipoAte, quebraHabilidade, poderMult, efeitoSecundario, danoFinalMult, precisaoHab, bonusPrioridade, bloqueiaCond, bloqueiaQueda, imuneIntimidacao, temContato, CLIMA_HAB, TERRENO_HAB } from "./habilidades.js";

export const adv = k => k === "1" ? "2" : "1";
export const ativoDe = j => j.equipe[j.ativo];
export const vivos = j => j.equipe.map((p, i) => p.hpAtual > 0 ? i : -1).filter(i => i >= 0);
export const precisaTrocar = j => !!j && j.equipe.length > 0 &&
  ((ativoDe(j).hpAtual <= 0 && vivos(j).length > 0) || (!!j.pivo && vivos(j).some(i => i !== j.ativo)));
// preso (Wrap, Mean Look, Ingrain...) não pode trocar, a menos que seja do tipo Ghost
export const podeTrocar = (P, O = null) => { // O = Pokémon adversário em campo (Shadow Tag e Magnet Pull prendem)
  const v = P.vol || {};
  if (P.tipos.includes("Ghost") || P.item?.id === "shed-shell") return true;
  const hO = O && O.hpAtual > 0 ? habId(O) : null;
  if ((hO === "shadow-tag" && habId(P) !== "shadow-tag") || (hO === "magnet-pull" && P.tipos.includes("Steel"))) return false;
  return !(v.preso > 0 || v.naoFugir || v.enraizado);
};

const NOME_STAT = {atk: "Ataque", def: "Defesa", spa: "Atq. Esp.", spd: "Def. Esp.", spe: "Velocidade", prec: "Precisão", eva: "Evasão"};
const NOME_COND = {paralisia: "paralisado", queimadura: "queimado", veneno: "envenenado", "veneno-grave": "muito envenenado", sono: "dormindo", congelamento: "congelado"};
export const nomeStat = k => NOME_STAT[k] || k;
export const nomeCond = c => NOME_COND[c] || c;
export const NOME_CLIMA = {chuva: "Chuva", sol: "Sol forte", areia: "Tempestade de areia", granizo: "Granizo", neve: "Neve"};
export const NOME_TERRENO = {eletrico: "Terreno Elétrico", grama: "Terreno de Grama", nevoa: "Terreno de Névoa", psiquico: "Terreno Psíquico"};
export const NOME_VOL = {substituto: "substituto", semente: "semeado", preso: "preso", naoFugir: "sem fuga", provocar: "provocado", encore: "encore", disable: "bloqueado",
  tormento: "atormentado", foco: "concentrado", mira: "mirando", bocejo: "sonolento", aquaring: "anel de água", enraizado: "enraizado", maldicao: "amaldiçoado",
  pesadelo: "pesadelo", perish: "perish", destino: "laço do destino", carga: "preparando golpe", invul: "fora de alcance", recarga: "recarregando", furia: "em fúria", protegido: "protegido"};
const NOME_TELA = {reflect: "Reflect", luz: "Light Screen", veu: "Aurora Veil", vento: "Tailwind", protecaoStatus: "Safeguard", nevoa: "Mist"};
const NOME_ARM = {rocha: "Stealth Rock", espinhos: "Spikes", venenosa: "Toxic Spikes", teia: "Sticky Web"};
export const nomeTela = k => NOME_TELA[k] || k;
export const nomeArmadilha = k => NOME_ARM[k] || k;

export const resumoEfeitos = ef => (ef || []).map(e => {
  const q = e.alvo === "self" ? "em si" : "no alvo", ch = e.chance != null && e.chance < 100 ? ` (${e.chance}%)` : "";
  switch (e.t) {
    case "estagio": return `${e.stat === "aleatorio" ? "atributo aleatório" : NOME_STAT[e.stat]} ${e.n > 0 ? "+" : ""}${e.n} ${q}${ch}`;
    case "condicao": return `${e.condicao === "confusao" ? "confusão" : NOME_COND[e.condicao] || e.condicao} ${q}${ch}`;
    case "cura": return `cura ${Math.round(e.fracao * 100)}% do HP`;
    case "curarCond": return e.equipe ? "cura as condições da equipe" : "cura a própria condição";
    case "recuar": return `pode fazer recuar${ch}`;
    case "dreno": return `drena ${Math.round(e.fracao * 100)}% do dano`;
    case "recuo": return `recuo de ${Math.round(e.fracao * 100)}%`;
    case "multi": return `${e.min}-${e.max} golpes`;
    case "clima": return `clima: ${NOME_CLIMA[e.clima]}`;
    case "terreno": return NOME_TERRENO[e.terreno];
    case "sala": return "Trick Room";
    case "armadilha": return NOME_ARM[e.a];
    case "tela": return NOME_TELA[e.tela];
    case "protecao": return e.endure ? "sobrevive com 1 de HP" : "protege neste turno";
    case "troca": return e.modo === "forcar" ? "força a troca do alvo" : e.modo === "passar" ? "troca e passa os atributos" : "troca de Pokémon";
    case "poderPorGolpes": return `poder ${e.base} +${e.por} a cada golpe recebido (máx. ${e.base + e.por * e.max})`;
    case "carga": return "2 turnos";
    case "recarga": return "recarrega no turno seguinte";
    case "volatil": return `efeito: ${e.v}`;
    default: return "";
  }
}).filter(Boolean).join(", ");

const estadoInicial = () => ({est: {atk: 0, def: 0, spa: 0, spd: 0, spe: 0, prec: 0, eva: 0}, cond: null, sonoRest: 0, tox: 1, conf: 0, vol: {}});

// Forma de batalha do catálogo ({slug, nome, tipos, atk…spe}): guarda os atributos-base em "base" para a Torre poder recalcular o nível
const formaCopia = (p, R) => { const f = p.formaBatalha, b = {hp: f.hp || p.hp, atk: f.atk, def: f.def, spa: f.spa, spd: f.spd, spe: f.spe}, g = statsFinais({...b, ivs: p.ivs}, R);
  return {slug: f.slug, nome: f.nome || null, tipos: f.tipos, atk: g.atk, def: g.def, spa: g.spa, spd: g.spd, spe: g.spe, base: b}; };
// Cópia congelada que fica na sala: atributos FINAIS (no nível da batalha) e dados completos dos golpes.
// "mapa" traz os golpes da coleção "golpes" (versão 2: todos os golpes, com seus efeitos).
export function copiaPokemon(p, mapa = {}) {
  const nivel = Math.min(REGRAS.nivelMax, Math.max(1, Math.floor(p.nivel || REGRAS.nivel))), R = {...REGRAS, nivel}; // nível do Pokémon (padrão 50)
  const s = statsFinais(p, R);
  return {id: p.id, nome: p.nome, tipos: p.tipos, nivel, ivs: p.ivs || null, peso: p.peso > 0 ? p.peso : null, // peso em hectogramas da PokéAPI (Low Kick, Grass Knot, Heavy Slam, Heat Crash)
    shiny: !!p.shiny, habilidade: p.habilidade ? {id: p.habilidade.id, nome: p.habilidade.nome} : /^shedinja$/i.test(p.nome || "") ? {id: "wonder-guard", nome: "Wonder Guard"} : null, item: p.item ? {id: p.item.id, nome: p.item.nome} : null, itemUsado: null, ...s,
    megas: (p.megas || []).map(m => { const f = statsFinais({...m, hp: m.hp || p.hp, ivs: p.ivs}, R); return {nome: m.nome, slug: m.slug, tipos: m.tipos, habilidade: m.habilidade ? {id: m.habilidade.id, nome: m.habilidade.nome} : null, atk: f.atk, def: f.def, spa: f.spa, spd: f.spd, spe: f.spe}; }), // formas mega, já no nível da batalha
    base: {hp: p.hp, atk: p.atk, def: p.def, spa: p.spa, spd: p.spd, spe: p.spe},
    forma: p.formaBatalha ? formaCopia(p, R) : null, // forma que a habilidade ativa em batalha (Zen Mode, Schooling), já no nível da batalha
    mv: p.mv.map(m => {
      const g = mapa[m.nome];
      if (g && g.versao >= 2) {
        if (!g.suportado) throw new Error(`O golpe ${m.nome} (${p.nome}) ainda não funciona na batalha: ${g.motivo}.`);
        return {id: g.id, nome: g.nome, tipo: g.tipo, cat: g.cat, poder: g.poder ?? null, precisao: g.precisao ?? null, prioridade: g.prioridade || 0,
          efeitos: g.efeitos || [], alvoTipo: g.alvoTipo ?? null, nota: g.nota || null};
      }
      if (m.cat === "status" || g?.cat === "status") { // golpes de status no formato antigo
        if (!g) throw new Error(`O golpe de status ${m.nome} (${p.nome}) não está na coleção de golpes.`);
        if (!g.suportado) throw new Error(`O golpe ${m.nome} (${p.nome}) ainda não funciona na batalha: ${g.motivo}.`);
        return {id: g.id, nome: g.nome, tipo: g.tipo, cat: "status", poder: null, precisao: g.precisao ?? null, prioridade: g.prioridade || 0, efeitos: g.efeitos || [], nota: g.nota || null};
      }
      if (!(m.poder > 0))
        throw new Error(`O golpe ${m.nome} (${p.nome}) ainda não tem poder cadastrado. Rode "Sincronizar golpes" (sincronizar.html).`);
      return {id: g?.id || null, nome: m.nome, tipo: m.tipo, cat: m.cat, poder: m.poder ?? null, precisao: m.precisao ?? null, prioridade: m.prioridade || 0, efeitos: []};
    }),
    golpesRecebidos: 0, // Rage Fist: golpes de dano direto levados na batalha (não zera ao trocar nem ao desmaiar)
    hpAtual: s.hp, ...estadoInicial()};
}

// ----- dados, estágios e atalhos -----
const d6 = () => 1 + Math.floor(Math.random() * 6);
const percentil = () => { const v = Math.floor(Math.random() * 10) * 10 + Math.floor(Math.random() * 10); return v === 0 ? 100 : v; }; // 2 dados de 10 faces
const sorteio = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const mult = (n, b) => n >= 0 ? (b + n) / b : b / (b - n);   // estágios: b=2 (atributos) ou b=3 (precisão e evasão)
const est = (p, k) => p.est?.[k] || 0;
const efetivo = (p, k, n = est(p, k)) => Math.floor(p[k] * mult(n, 2));
export const velocidade = p => Math.floor(efetivo(p, "spe") * (p.cond === "paralisia" ? 0.5 : 1));
const bonitoHab = id => id.split("-").map(w => w[0].toUpperCase() + w.slice(1)).join(" ");
const quem = (P, k) => `${P.nome} (J${k})`;
const vol = P => P.vol || (P.vol = {});
const campoDe = s => s.campo || (s.campo = {clima: null, terreno: null, sala: 0});
const ladoDe = (s, k) => s.j[k].lado || (s.j[k].lado = {rocha: false, espinhos: 0, venenosa: 0, teia: false, reflect: 0, luz: 0, veu: 0, vento: 0, protecaoStatus: 0, nevoa: 0, desejo: null, futuro: null});
// habilidade em vigor: o Mold Breaker (e parecidas) ignora a habilidade do alvo durante o golpe
let QUEBRA_ALVO = null;
let ATK = null; // quem está agindo agora (Mirror Armor reflete para ele; Corrosion usa a habilidade dele)
const hab = P => P === QUEBRA_ALVO ? null : habId(P);
const semClima = s => ["1", "2"].some(k => { const P = s.j?.[k]?.equipe?.[s.j[k].ativo]; return P?.hpAtual > 0 && ["cloud-nine", "air-lock"].includes(habId(P)); });
const clima = s => semClima(s) ? null : (s.campo?.clima?.t || null);
const terreno = s => s.campo?.terreno?.t || null;
const climaDe = (s, A) => habId(A) === "mega-sol" ? "sol" : clima(s); // Mega Sol: os golpes de quem tem agem como se houvesse sol
let GRAVIDADE = false; // Gravity: todos ficam no chão (o motor liga e desliga junto com o campo)
const aterrado = P => GRAVIDADE ? !vol(P).invul : !P.tipos.includes("Flying") && hab(P) !== "levitate" && hab(P) !== "eelevate" && itemId(P) !== "air-balloon" && !vol(P).invul && !(vol(P).levita > 0) && !(vol(P).telecinese > 0);
const ef = (m, t) => (m.efeitos || []).find(e => e.t === t);
const efs = (m, t) => (m.efeitos || []).filter(e => e.t === t);
const envDe = s => ({clima: clima(s), terreno: terreno(s)});
const msd = (s, P, stat) => (P === QUEBRA_ALVO ? 1 : multStat(P, stat, envDe(s))) * multStatItem(P, stat); // multiplicador de atributo pela habilidade e pelo item
const velEm = (s, k) => Math.floor(velocidade(ativoDe(s.j[k])) * multStat(ativoDe(s.j[k]), "spe", envDe(s)) * multStatItem(ativoDe(s.j[k]), "spe")) * (ladoDe(s, k).vento > 0 ? 2 : 1);
const derrotado = (P, L) => { if (P.hpAtual === 0) L.push(`${P.nome} foi derrotado!`); };
const perder = (P, v) => { const r = Math.max(0, Math.min(P.hpAtual, v)); P.hpAtual -= r; if (r > 0) vol(P).feridoTurno = true; return r; }; // feridoTurno: Assurance
const curarHp = (P, v) => { if (vol(P).curaBloq > 0) return 0; /* Heal Block */ const antes = P.hpAtual; P.hpAtual = Math.min(P.hp, P.hpAtual + Math.max(0, v)); return P.hpAtual - antes; };

// ----- itens segurados: gastar (o item some só desta batalha) -----
function gastarItem(P, L, texto) {
  const i = P.item; if (!i) return;
  P.item = null; P.itemUsado = i.id; if (ehBaga(i.id)) P.comeuBaga = true; if (ehBaga(i.id) && habId(P) === "cud-chew") P.mastiga = {id: i.id, n: 2}; // Cud Chew: come de novo no fim do turno seguinte
  L.push(texto || `${P.nome} usou ${i.nome}!`);
  if (ehBaga(i.id) && habId(P) === "cheek-pouch" && P.hpAtual > 0 && P.hpAtual < P.hp) L.push(`${P.nome} recuperou ${curarHp(P, Math.floor(P.hp / 3))} de HP (Cheek Pouch).`);
}
const roubar = (de, para, L, quem) => { const i = de.item; para.item = i; de.item = null; de.itemUsado = i.id; L.push(`${quem} roubou ${i.nome} de ${de.nome}!`); };

// ----- pode agir nesta rodada? -----
function podeAgir(A, k, L, m) {
  const n = quem(A, k), V = vol(A);
  if (A.cond === "sono") {
    if (A.sonoRest > 0) { A.sonoRest--; if (m && (m.id === "snore" || m.id === "sleep-talk")) return true; L.push(`${n} está dormindo.`); return false; }
    A.cond = null; L.push(`${n} acordou!`);
  }
  if (A.cond === "congelamento") {
    const fogo = m && (m.tipo === "Fire" || ["scald", "steam-eruption", "scorching-sands"].includes(m.id));
    if (fogo || percentil() <= 20) { A.cond = null; L.push(`${n} descongelou!`); }
    else { L.push(`${n} está congelado e não conseguiu agir!`); return false; }
  }
  if (V.recuar) { L.push(`${n} recuou e não conseguiu agir!`); if (habId(A) === "steadfast") { L.push(`${A.nome}: Steadfast!`); mudarEstagio(A, {stat: "spe", n: 1}, L); } return false; }
  if (A.cond === "paralisia" && percentil() <= 25) { L.push(`${n} está paralisado e não conseguiu agir!`); return false; }
  if (A.conf > 0) {
    A.conf--;
    if (A.conf === 0) L.push(`${n} saiu da confusão!`);
    else {
      L.push(`${n} está confuso.`);
      if (percentil() <= 33) { // se machuca: golpe sem tipo, poder 40, sem crítico nem variação
        const d = Math.floor(Math.floor(Math.floor(2 * (A.nivel || REGRAS.nivel) / 5 + 2) * 40 * efetivo(A, "atk") / efetivo(A, "def")) / 50) + 2;
        perder(A, d);
        L.push(`${n} se machucou de tanta confusão: ${d} de dano.${A.hpAtual === 0 ? " " + A.nome + " foi derrotado!" : ""}`);
        return false;
      }
    }
  }
  return true;
}

// ----- efeitos de estágio, condição e cura -----
const MUDOU = n => Math.abs(n) >= 3 ? " drasticamente" : Math.abs(n) === 2 ? " bastante" : "";
// op = o efeito vem do adversário (Clear Body, Hyper Cutter, Competitive e Defiant só reagem a isso)
function mudarEstagio(P, e, L, op = false) {
  const h = hab(P);
  let n = e.n; if (h === "contrary") n = -n; else if (h === "simple") n *= 2;
  let stat = e.stat;
  if (stat === "aleatorio") {
    const livres = ["atk", "def", "spa", "spd", "spe", "prec", "eva"].filter(x => est(P, x) < 6);
    if (!livres.length) { L.push("Nada mudou."); return; }
    stat = livres[Math.floor(Math.random() * livres.length)];
  }
  if (op && n < 0 && h === "mirror-armor" && ATK && ATK !== P && ATK.hpAtual > 0 && habId(ATK) !== "mirror-armor") { L.push(`${P.nome}: Mirror Armor! A queda foi refletida para ${ATK.nome}.`); mudarEstagio(ATK, {stat, n: e.n}, L, true); return; }
  if (op && n < 0 && itemId(P) === "clear-amulet") { L.push(`${P.nome}: Clear Amulet impede a queda de ${NOME_STAT[stat]}!`); return; }
  if (op && n < 0 && bloqueiaQueda(h, stat)) { L.push(`${P.nome}: ${P.habilidade.nome} impede a queda de ${NOME_STAT[stat]}!`); return; }
  const antes = est(P, stat), novo = Math.max(-6, Math.min(6, antes + n));
  if (novo === antes) { L.push(`${NOME_STAT[stat]} de ${P.nome} não pode ${n > 0 ? "subir" : "descer"} mais!`); return; }
  P.est[stat] = novo;
  L.push(`${NOME_STAT[stat]} de ${P.nome} ${n > 0 ? "subiu" : "caiu"}${MUDOU(n)}!`);
  if (op && n < 0 && itemId(P) === "eject-pack") vol(P).ejetar = true;
  if (op && n < 0 && (h === "competitive" || h === "defiant")) { L.push(`${P.nome}: ${P.habilidade.nome}!`); mudarEstagio(P, {stat: h === "defiant" ? "atk" : "spa", n: 2}, L); }
}
const IMUNE = {queimadura: t => t.includes("Fire"), paralisia: t => t.includes("Electric"), congelamento: t => t.includes("Ice"),
  veneno: t => t.includes("Poison") || t.includes("Steel"), "veneno-grave": t => t.includes("Poison") || t.includes("Steel")};
const PO = new Set(["spore", "sleep-powder", "stun-spore", "poison-powder", "cotton-spore"]); // golpes de pó não afetam o tipo Grass
const TEXTO_COND = {paralisia: "ficou paralisado", queimadura: "se queimou", veneno: "foi envenenado", "veneno-grave": "foi gravemente envenenado", sono: "adormeceu", congelamento: "congelou"};
// k = dono do Pokémon que recebe a condição; propria = o golpe afeta quem o usou (ignora telas e terrenos de proteção)
function condicao(s, k, P, c, m, L, propria = false) {
  if (c === "sono" && ["1", "2"].some(kk => ativoDe(s.j[kk])?.vol?.alarido)) { L.push(`${P.nome} não consegue dormir com o barulho!`); return false; } // Uproar
  if (bloqueiaCond(hab(P), c, clima(s))) { L.push(`${P.nome}: ${P.habilidade.nome} impede isso!`); return false; }
  if (c === "confusao") {
    if (!propria && (ladoDe(s, k).protecaoStatus > 0 || (terreno(s) === "nevoa" && aterrado(P)))) { L.push(`${P.nome} está protegido contra isso.`); return false; }
    if (P.conf > 0) { L.push(`${P.nome} já está confuso!`); return false; }
    P.conf = 2 + Math.floor(Math.random() * 4); L.push(`${P.nome} ficou confuso!`); return true;
  }
  if (P.cond) { L.push(`Não teve efeito: ${P.nome} já tem uma condição.`); return false; }
  const corrosivo = ATK && habId(ATK) === "corrosion" && (c === "veneno" || c === "veneno-grave"); // Corrosion envenena Steel e Poison
  if ((IMUNE[c]?.(P.tipos) && !corrosivo) || (PO.has(m?.id) && (P.tipos.includes("Grass") || itemId(P) === "safety-goggles")) || (m?.id === "thunder-wave" && P.tipos.includes("Ground"))) {
    L.push(`Não afeta ${P.nome}.`); return false;
  }
  if (!propria) {
    if (ladoDe(s, k).protecaoStatus > 0) { L.push(`${P.nome} está protegido pelo Safeguard.`); return false; }
    if (terreno(s) === "nevoa" && aterrado(P)) { L.push(`O Terreno de Névoa protege ${P.nome}.`); return false; }
    if (c === "sono" && terreno(s) === "eletrico" && aterrado(P)) { L.push(`O Terreno Elétrico impede ${P.nome} de dormir.`); return false; }
  }
  if (c === "congelamento" && clima(s) === "sol") { L.push(`O sol forte impede o congelamento.`); return false; }
  const puppeteer = ATK && ATK !== P && habId(ATK) === "poison-puppeteer" && (c === "veneno" || c === "veneno-grave");
  P.cond = c;
  if (c === "sono") { P.sonoRest = 1 + Math.floor(Math.random() * 3); if (habId(P) === "early-bird") P.sonoRest = Math.max(1, Math.floor(P.sonoRest / 2)); } // Early Bird: dorme metade
  if (c === "veneno-grave") P.tox = 1;
  L.push(`${P.nome} ${TEXTO_COND[c]}!`);
  if (!propria && ["queimadura", "paralisia", "veneno", "veneno-grave"].includes(c) && habId(P) === "synchronize") { // Synchronize devolve a condição
    const kO = adv(k), O = ativoDe(s.j[kO]);
    if (O.hpAtual > 0 && !O.cond) { L.push(`${P.nome}: Synchronize!`); condicao(s, kO, O, c, null, L, true); }
  }
  if (puppeteer && P.hpAtual > 0) { L.push(`${ATK.nome}: Poison Puppeteer!`); condicao(s, k, P, "confusao", null, L, true); }
  return true;
}
function curar(P, fracao, L) {
  if (vol(P).curaBloq > 0) { L.push(`${P.nome} não pode se curar (Heal Block)!`); return; }
  if (P.hpAtual >= P.hp) { L.push(`${P.nome} já está com o HP cheio!`); return; }
  L.push(`${P.nome} recuperou ${curarHp(P, Math.floor(P.hp * fracao))} de HP.`);
}

// ----- dano em um alvo (substituto, Endure) -----
// Rage Fist: cada golpe de dano direto que acerta o Pokémon conta (mesmo sem tirar HP); o que o substituto absorve não conta. Dano de confusão e dano indireto também não.
const contarGolpe = (D, tinhaSub) => { if (!tinhaSub) D.golpesRecebidos = Math.min(99, (D.golpesRecebidos || 0) + 1); };
function danoNoAlvo(D, valor, L, {ignoraSub = false, cat = null, deixa1 = false} = {}) {
  const V = vol(D);
  if (V.subst > 0 && !ignoraSub) {
    const real = Math.min(V.subst, valor); V.subst -= real;
    if (V.subst <= 0) { V.subst = 0; L.push(`O substituto de ${D.nome} foi destruído!`); } else L.push(`O substituto de ${D.nome} absorveu o dano.`);
    return 0;
  }
  let v = valor;
  if (deixa1 && v >= D.hpAtual && D.hpAtual > 1) { v = D.hpAtual - 1; L.push(`${D.nome} aguentou o golpe com 1 de HP!`); } // False Swipe
  const sturdy = hab(D) === "sturdy" && D.hpAtual === D.hp;
  if (v >= D.hpAtual && D.hpAtual > 1) {
    const faixa = itemId(D) === "focus-sash" && D.hpAtual === D.hp, banda = itemId(D) === "focus-band" && percentil() <= 10;
    if (V.endure || sturdy || faixa || banda) {
      v = D.hpAtual - 1;
      if (V.endure) L.push(`${D.nome} aguentou o golpe com 1 de HP!`);
      else if (sturdy) L.push(`${D.nome} aguentou o golpe com 1 de HP graças ao Sturdy!`);
      else { L.push(`${D.nome} aguentou o golpe com 1 de HP graças ao ${D.item.nome}!`); if (faixa) { D.item = null; D.itemUsado = "focus-sash"; } }
    }
  }
  const perdido = perder(D, v);
  if (perdido > 0) V.levouDano = {cat, dano: perdido};
  if (perdido > 0 && V.bide) V.bide.acc += perdido; // Bide guarda o dano recebido
  return perdido;
}

// Stance Change (Aegislash): Blade Forme troca Atk<->Def e AtkEsp<->DefEsp; Zen Mode (Darmanitan): abaixo de metade do HP vira Psychic com Atk<->AtkEsp e Def/DefEsp +nível
const trocaLamina = P => { [P.atk, P.def] = [P.def, P.atk]; [P.spa, P.spd] = [P.spd, P.spa]; P.lamina = !P.lamina; };
// ----- formas de batalha: Zen Mode (Darmanitan) e Schooling (Wishiwashi) usam a forma REAL do catálogo (P.forma: tipos e atributos próprios) -----
export const travaDeGolpe = A => ehEscolha(itemId(A)) || habId(A) === "gorilla-tactics"; // Choice Band/Specs/Scarf e Gorilla Tactics: preso ao primeiro golpe até sair de campo
const imgDe = q => q.imgForma || q.slugMega || q.nome; // nome/slug com que a tela busca a imagem (a forma, a mega ou, no Ditto transformado, o alvo)
function entrarForma(P, hab) {
  const f = P.forma;
  P.formaOrig = {tipos: P.tipos, atk: P.atk, def: P.def, spa: P.spa, spd: P.spd, spe: P.spe};
  P.tipos = [...f.tipos]; Object.assign(P, {atk: f.atk, def: f.def, spa: f.spa, spd: f.spd, spe: f.spe});
  P.emForma = hab; P.imgForma = f.slug;
}
function sairForma(P) { Object.assign(P, P.formaOrig); delete P.formaOrig; delete P.emForma; delete P.imgForma; }
// Aproximação antiga do Zen Mode (Pokémon do catálogo SEM forma de batalha cadastrada): troca Atq por AtqEsp, soma o nível na defesa e acrescenta Psychic
function zenAntigoDesfaz(P) { [P.atk, P.spa] = [P.spa, P.atk]; P.def -= P.nivel; P.spd -= P.nivel; if (P.zenTipo) P.tipos = P.tipos.filter(t => t !== "Psychic"); P.zen = false; delete P.zenTipo; }
function zenAntigo(P, L) {
  if (!P.zen && P.hpAtual * 2 <= P.hp) { P.zen = true; [P.atk, P.spa] = [P.spa, P.atk]; P.def += P.nivel; P.spd += P.nivel; if (!P.tipos.includes("Psychic")) { P.tipos = [...P.tipos, "Psychic"]; P.zenTipo = true; } L.push(`${P.nome}: Zen Mode! Entrou em transe.`); }
  else if (P.zen && P.hpAtual * 2 > P.hp) { zenAntigoDesfaz(P); L.push(`${P.nome} saiu do transe.`); }
}
// quando = "golpe" (depois de levar um golpe: só o Zen Mode), "entrada" (ao entrar em campo: só o Schooling) ou "fim" (fim da rodada: os dois)
// Zen Mode: forma Zen com metade do HP ou menos. Schooling: forma School com nível 20+ e mais de 1/4 do HP. Quem perde a habilidade (Neutralizing Gas) volta ao normal.
function formaPorHp(P, L, quando) {
  if (P.hpAtual <= 0 || P.transformado) return; // o Ditto transformado não troca de forma
  const h = habId(P);
  if (P.emForma && h !== P.emForma) { sairForma(P); L.push(`${P.nome} voltou à forma normal.`); return; }
  if (h === "zen-mode" && quando !== "entrada") {
    if (!P.forma) { zenAntigo(P, L); return; }
    if (!P.emForma && P.hpAtual * 2 <= P.hp) { entrarForma(P, h); L.push(`${P.nome}: Zen Mode! Entrou em transe.`); }
    else if (P.emForma && P.hpAtual * 2 > P.hp) { sairForma(P); L.push(`${P.nome} saiu do transe.`); }
  } else if (h === "schooling" && P.forma && quando !== "golpe") {
    const cardume = (P.nivel || 0) >= 20 && P.hpAtual * 4 > P.hp;
    if (cardume && !P.emForma) { entrarForma(P, h); L.push(`${P.nome}: Schooling! Formou um cardume.`); }
    else if (!cardume && P.emForma) { sairForma(P); L.push(`${P.nome}: o cardume se desfez.`); }
  }
}
// ----- Transform / Imposter: copia tipos, atributos (menos o HP), estágios, habilidade, golpes e a aparência do alvo; desfaz ao sair de campo -----
function transformar(A, D) { // false = falhou (um dos dois já transformado, alvo com substituto ou derrotado)
  if (A.transformado || D.transformado || vol(D).subst > 0 || D.hpAtual <= 0) return false;
  A.transformado = {tipos: A.tipos, atk: A.atk, def: A.def, spa: A.spa, spd: A.spd, spe: A.spe, habilidade: A.habilidade, mv: A.mv, img: A.imgForma || null};
  A.tipos = [...D.tipos]; Object.assign(A, {atk: D.atk, def: D.def, spa: D.spa, spd: D.spd, spe: D.spe});
  A.est = {...D.est}; A.habilidade = D.habilidade ? {...D.habilidade} : null; A.mv = JSON.parse(JSON.stringify(D.mv)); A.imgForma = imgDe(D);
  vol(A).escolha = null; // a trava do Choice apontava para um golpe da lista antiga
  return true;
}
function desfazTransform(P) {
  const o = P.transformado; if (!o) return;
  Object.assign(P, {tipos: o.tipos, atk: o.atk, def: o.def, spa: o.spa, spd: o.spd, spe: o.spe, habilidade: o.habilidade, mv: o.mv});
  if (o.img) P.imgForma = o.img; else delete P.imgForma;
  delete P.transformado;
}
function desfazFormas(P) { // ao sair de campo (ou ser substituído depois de derrotado)
  for (const o of (P.mimicOrig || []).reverse()) P.mv[o.idx] = o.mv; delete P.mimicOrig; // Mimic
  if (P.statsOrig) { Object.assign(P, P.statsOrig); delete P.statsOrig; } // Power Split, Guard Split, Speed Swap, Power Shift
  if (P.tiposBase) { P.tipos = P.tiposBase; delete P.tiposBase; } // Soak, Reflect Type
  if (P.habOriginal) { P.habilidade = P.habOriginal; delete P.habOriginal; } // Skill Swap, Role Play, Entrainment, Worry Seed
  if (P.tiposOrig) { P.tipos = P.tiposOrig; delete P.tiposOrig; } // Mimicry
  delete P.mastiga; // Cud Chew
  desfazTransform(P);
  if (P.emForma) sairForma(P);
  if (P.zen) zenAntigoDesfaz(P);
}
const gasOn = s => ["1", "2"].some(k => { const P = ativoDe(s.j[k]); return P && P.hpAtual > 0 && P.habilidade?.id === "neutralizing-gas"; });
const comGas = (s, f) => { const antes = habCtx.gas, antesI = itemCtx.sala; GRAVIDADE = (s.campo?.gravidade || 0) > 0; habCtx.gas = gasOn(s); itemCtx.sala = s.campo?.quarto?.t === "magic"; try { return f(); } finally { habCtx.gas = antes; itemCtx.sala = antesI; } };
const deltaAtivo = s => ["1", "2"].some(k => { const P = ativoDe(s.j[k]); return P && P.hpAtual > 0 && habId(P) === "delta-stream"; });

// ----- saída e entrada em campo -----
export function sair(s, k) { // ao sair, perde estágios, confusão e efeitos voláteis (as condições ficam)
  const P = ativoDe(s.j[k]), O = ativoDe(s.j[adv(k)]), VO = vol(O);
  if (P.hpAtual > 0) { // Natural Cure cura a condição; Regenerator recupera 1/3 do HP
    if (habId(P) === "natural-cure" && P.cond) { P.cond = null; P.tox = 1; P.sonoRest = 0; }
    if (habId(P) === "regenerator") curarHp(P, Math.floor(P.hp / 3));
  }
  if (VO.presoPor === k) { delete VO.preso; delete VO.presoPor; }
  if (VO.naoFugirPor === k) { delete VO.naoFugir; delete VO.naoFugirPor; }
  if (P.habOriginal) { P.habilidade = P.habOriginal; delete P.habOriginal; } // Trace volta ao normal ao sair
  if (P.lamina) { trocaLamina(P); }
  desfazFormas(P);
  Object.assign(P, {est: estadoInicial().est, conf: 0, vol: {}});
  if (P.cond === "veneno-grave") P.tox = 1;
}
export function entrar(s, k, L) { // chamado depois que o novo Pokémon já é o ativo: aplica armadilhas de campo
  const J = s.j[k], P = ativoDe(J), V = vol(P), lado = ladoDe(s, k), n = quem(P, k);
  V.t = 0;
  const botas = itemId(P) === "heavy-duty-boots"; // ignora os perigos de campo
  if (J.passa) { // Baton Pass
    Object.assign(P.est, J.passa.est);
    for (const c of ["subst", "semente", "foco", "aquaring", "enraizado"]) if (J.passa[c]) V[c] = J.passa[c];
    delete J.passa; L.push(`${P.nome} recebeu os efeitos passados.`);
  }
  const dano = (d, de) => { perder(P, Math.max(1, d)); L.push(`${n} sofreu ${Math.max(1, d)} de dano ${de}.${P.hpAtual === 0 ? " " + P.nome + " foi derrotado!" : ""}`); };
  if (!botas && lado.rocha) { const m = P.tipos.reduce((a, t) => a * multTipo("Rock", t), 1); dano(Math.floor(P.hp * m / 8), "das pedras pontiagudas"); }
  if (!botas && P.hpAtual > 0 && lado.espinhos > 0 && aterrado(P)) dano(Math.floor(P.hp / ({1: 8, 2: 6, 3: 4}[lado.espinhos])), "dos espinhos");
  if (!botas && P.hpAtual > 0 && lado.venenosa > 0 && aterrado(P)) {
    if (P.tipos.includes("Poison")) { lado.venenosa = 0; L.push(`${P.nome} absorveu os espinhos venenosos.`); }
    else if (!P.tipos.includes("Steel") && !P.cond) condicao(s, k, P, lado.venenosa >= 2 ? "veneno-grave" : "veneno", null, L, true);
  }
  if (!botas && P.hpAtual > 0 && lado.teia && aterrado(P)) { L.push(`${P.nome} caiu na teia!`); mudarEstagio(P, {stat: "spe", n: -1}, L, true); }
  aoEntrar(s, k, L);
  verificarItens(s, L);
}
// habilidades que agem quando o Pokémon entra em campo (também usado ao megaevoluir e no começo da batalha)
function aoEntrar(s, k, L) { aoEntrarBase(s, k, L); mimetismo(s, L); }
function aoEntrarBase(s, k, L) {
  const P = ativoDe(s.j[k]), O = ativoDe(s.j[adv(k)]); if (!P || P.hpAtual <= 0 || !P.habilidade) return;
  formaPorHp(P, L, "entrada"); // Schooling: já entra em cardume
  const h = habId(P), c = campoDe(s), nome = P.habilidade.nome;
  if (h === "imposter") { // Ditto: copia o adversário ao entrar (a habilidade copiada não dispara nada)
    if (!P.transformado && O?.hpAtual > 0 && transformar(P, O)) L.push(`${P.nome}: Imposter! Transformou-se em ${O.nome}.`);
    return;
  }
  const cl = CLIMA_HAB[h], te = TERRENO_HAB[h];
  if (cl && c.clima?.t !== cl) { c.clima = {t: cl, n: 5 + extensao(P, "clima", cl)}; L.push(`${P.nome}: ${nome}! ${NOME_CLIMA[cl]} começou!`); }
  if (te && c.terreno?.t !== te) { c.terreno = {t: te, n: 5 + extensao(P, "terreno")}; L.push(`${P.nome}: ${nome}! ${NOME_TERRENO[te]} cobriu o campo!`); }
  if (h === "screen-cleaner") {
    let tirou = false;
    for (const kk of ["1", "2"]) { const l = ladoDe(s, kk); for (const t of ["reflect", "luz", "veu"]) if (l[t] > 0) { l[t] = 0; tirou = true; } }
    if (tirou) L.push(`${P.nome}: Screen Cleaner! Reflect, Light Screen e Aurora Veil sumiram.`);
  }
  if (h === "pressure") L.push(`${P.nome} está exercendo pressão!`);
  if (h === "dauntless-shield" && !P.entrouUnico) { P.entrouUnico = true; L.push(`${P.nome}: Dauntless Shield!`); mudarEstagio(P, {stat: "def", n: 1}, L); }
  if (h === "intrepid-sword" && !P.entrouUnico) { P.entrouUnico = true; L.push(`${P.nome}: Intrepid Sword!`); mudarEstagio(P, {stat: "atk", n: 1}, L); }
  if (h === "supersweet-syrup" && !P.entrouUnico && O?.hpAtual > 0) { P.entrouUnico = true; L.push(`${P.nome}: Supersweet Syrup!`); ATK = P; try { mudarEstagio(O, {stat: "eva", n: -1}, L, true); } finally { ATK = null; } }
  if (h === "soul-heart") P.sh = ["1", "2"].reduce((a, kk) => a + s.j[kk].equipe.filter(q => q.hpAtual <= 0).length, 0);
  if (h === "neutralizing-gas") L.push(`${P.nome}: Neutralizing Gas! As outras habilidades pararam de funcionar.`);
  if (h === "delta-stream") { c.clima = null; L.push(`${P.nome}: Delta Stream! Ventos fortes protegem os Pokémon Flying.`); }
  if (h === "download" && O?.hpAtual > 0) { const st = efetivo(O, "def") < efetivo(O, "spd") ? "atk" : "spa"; L.push(`${P.nome}: Download!`); mudarEstagio(P, {stat: st, n: 1}, L); }
  if (h === "forewarn" && O?.hpAtual > 0) { const f = [...O.mv].sort((a, b) => (b.poder || (ef(b, "danofixo") ? 80 : 0)) - (a.poder || (ef(a, "danofixo") ? 80 : 0)))[0]; if (f) L.push(`${P.nome}: Forewarn! ${O.nome} tem ${f.nome}.`); }
  if (h === "anticipation" && O?.hpAtual > 0 && O.mv.some(x => x.cat !== "status" && (ef(x, "danofixo")?.ohko || P.tipos.reduce((a, t) => a * multTipo(x.tipo, t), 1) > 1))) L.push(`${P.nome}: Anticipation! Estremeceu.`);
  if (h === "trace" && O?.hpAtual > 0 && O.habilidade && !["trace", "illusion", "multitype", "disguise", "stance-change", "rks-system", "neutralizing-gas", "zen-mode", "power-of-alchemy", "receiver", "imposter", "schooling"].includes(O.habilidade.id)) {
    P.habOriginal = P.habOriginal || P.habilidade; P.habilidade = {...O.habilidade}; L.push(`${P.nome}: Trace! Copiou ${O.habilidade.nome}.`); aoEntrar(s, k, L); return;
  }
  if (h === "frisk" && O?.hpAtual > 0 && O.item) L.push(`${P.nome}: Frisk! ${O.nome} segura ${O.item.nome}.`);
  if (h === "intimidate" && O && O.hpAtual > 0) {
    if (vol(O).subst > 0) L.push(`${P.nome}: Intimidate, mas o substituto de ${O.nome} protege!`);
    else if (imuneIntimidacao(habId(O)) && habId(O) !== "clear-body" && habId(O) !== "hyper-cutter" && habId(O) !== "white-smoke" && habId(O) !== "full-metal-body") L.push(`${P.nome}: Intimidate, mas ${O.habilidade.nome} de ${O.nome} o protege!`);
    else { L.push(`${P.nome}: Intimidate!`); ATK = P; try { mudarEstagio(O, {stat: "atk", n: -1}, L, true); } finally { ATK = null; } }
  }
}
// começo da batalha: quem é mais rápido entra primeiro
export const iniciarBatalha = (s, L) => comGas(s, () => iniciarBatalhaBase(s, L));
function iniciarBatalhaBase(s, L) {
  campoDe(s); for (const k of ["1", "2"]) { ladoDe(s, k); for (const p of s.j[k].equipe) vol(p); }
  const ordem = ["1", "2"].sort((a, b) => velEm(s, b) - velEm(s, a));
  for (const k of ordem) aoEntrar(s, k, L);
}
export const entrarEmCampo = (s, k, L) => comGas(s, () => entrarEmCampoBase(s, k, L));
const entrarEmCampoBase = (s, k, L) => { campoDe(s); ladoDe(s, k); for (const p of s.j[k].equipe) vol(p); aoEntrar(s, k, L); };
// envia o Pokémon idx para o campo (troca normal, troca forçada, Roar...)
export const enviar = (s, k, idx, L, verbo = "trocou para") => comGas(s, () => enviarBase(s, k, idx, L, verbo));
const TIPO_TERRENO = {eletrico: "Electric", grama: "Grass", nevoa: "Fairy", psiquico: "Psychic"};
function mimetismo(s, L) { // Mimicry: com terreno vira o tipo dele; sem terreno volta ao tipo original
  const alvo = TIPO_TERRENO[terreno(s)] || null;
  for (const k of ["1", "2"]) {
    const P = ativoDe(s.j[k]); if (!P || P.hpAtual <= 0) continue;
    if (habId(P) === "mimicry" && alvo) { if (!(P.tipos.length === 1 && P.tipos[0] === alvo)) { P.tiposOrig = P.tiposOrig || P.tipos; P.tipos = [alvo]; L.push(`${P.nome}: Mimicry! Virou o tipo ${alvo}.`); } }
    else if (P.tiposOrig) { P.tipos = P.tiposOrig; delete P.tiposOrig; L.push(`${P.nome} voltou ao tipo original.`); }
  }
}
function enviarBase(s, k, idx, L, verbo = "trocou para") {
  const J = s.j[k];
  if (ativoDe(J).hpAtual > 0) sair(s, k); else { const P = ativoDe(J); desfazFormas(P); P.vol = {}; P.est = estadoInicial().est; P.conf = 0; }
  J.ativo = idx; J.pivo = false; if (verbo === "foi puxado para") J.puxado = s.rodada; // quem foi puxado (Roar, Dragon Tail, Red Card) antes de agir perde a ação da rodada
  L.push(`Jogador ${k} ${verbo} ${ativoDe(J).nome}.`);
  if (J.curaProx) { const P2 = ativoDe(J); J.curaProx = false; P2.hpAtual = P2.hp; P2.cond = null; P2.tox = 1; P2.sonoRest = 0; L.push(`${P2.nome} foi curado por completo (Healing Wish)!`); }
  entrar(s, k, L);
}

// ----- efeitos de golpes -----
const volatilTexto = {substituto: "criou um substituto", semente: "foi semeado", provocar: "foi provocado", encore: "recebeu um Encore", disable: "teve um golpe bloqueado",
  tormento: "foi atormentado", foco: "está concentrado", mira: "está mirando", bocejo: "ficou sonolento", aquaring: "se envolveu em um anel de água", enraizar: "criou raízes",
  maldicao: "foi amaldiçoado", pesadelo: "está tendo pesadelos", perish: "ouviu a canção da perdição", destino: "quer levar o adversário junto", desejo: "fez um desejo", carregado: "está carregado de eletricidade", salgado: "foi coberto de sal", laser: "se concentrou no alvo", aprisionar: "aprisionou os golpes que o adversário também sabe", roubar: "se preparou para roubar o golpe do adversário", refletir: "se cobriu com um manto mágico", curl: "se encolheu", amor: "se apaixonou", semHab: "teve a habilidade suprimida", telecinese: "flutua no ar", levita: "flutua com ímãs", embargo: "não pode mais usar itens", curaBloq: "não pode mais se curar", fareja: "foi farejado", silenciar: "não consegue usar golpes sonoros"};
function aplicarVolatil(s, k, P, v, A, L, m) {
  const V = vol(P), ko = adv(k);
  const falha = () => L.push("Mas falhou!");
  switch (v) {
    case "substituto": { const c = Math.max(1, Math.floor(P.hp / 4)); if (V.subst > 0 || P.hpAtual <= c) return falha(); P.hpAtual -= c; V.subst = c; break; } /* custa no mínimo 1: com 1 de HP (Shedinja) falha */
    case "semente": if (P.tipos.includes("Grass") || V.semente) return L.push(`Não afeta ${P.nome}.`); V.semente = true; break;
    case "provocar": if (hab(P) === "oblivious") return L.push(`${P.nome}: Oblivious impede isso!`); if (V.provocar > 0) return falha(); V.provocar = 3; break;
    case "encore": if (V.ultimo == null || V.encore) return falha(); V.encore = {n: 3, idx: V.ultimo}; break;
    case "disable": if (V.ultimo == null || V.disable) return falha(); V.disable = {n: 4, idx: V.ultimo}; break;
    case "tormento": if (V.tormento) return falha(); V.tormento = true; break;
    case "foco": if (V.foco) return falha(); V.foco = true; break;
    case "mira": V.mira = true; break;
    case "bocejo": if (V.bocejo > 0 || P.cond || bloqueiaCond(hab(P), "sono", clima(s))) return falha(); V.bocejo = 2; break;
    case "aquaring": if (V.aquaring) return falha(); V.aquaring = true; break;
    case "enraizar": if (V.enraizado) return falha(); V.enraizado = true; break;
    case "maldicao": {
      if (A.tipos.includes("Ghost")) { // Ghost paga metade do HP para amaldiçoar o alvo
        const alvo = ativoDe(s.j[ko]), VT = vol(alvo);
        if (VT.maldicao || A.hpAtual <= 1) return falha();
        perder(A, Math.floor(A.hp / 2)); VT.maldicao = true; L.push(`${alvo.nome} foi amaldiçoado!`); return;
      }
      for (const [stat, n] of [["spe", -1], ["atk", 1], ["def", 1]]) mudarEstagio(A, {stat, n}, L);
      return;
    }
    case "pesadelo": if (P.cond !== "sono" || V.pesadelo) return falha(); V.pesadelo = true; break;
    case "perish": if (V.perish > 0) return falha(); V.perish = 4; break;
    case "destino": V.destino = true; break;
    case "carregado": V.carregado = true; break;
    case "salgado": if (V.salgado) return falha(); V.salgado = true; break;
    case "desejo": { const lado = ladoDe(s, k); if (lado.desejo) return falha(); lado.desejo = {n: 2, hp: Math.floor(A.hp / 2)}; break; }
    case "laser": V.laser = true; break;
    case "aprisionar": if (V.aprisionar) return falha(); V.aprisionar = true; break;
    case "roubar": V.roubar = true; break;
    case "refletir": V.refletir = true; break;
    case "curl": V.curl = true; break;
    case "amor": if (hab(P) === "oblivious") return L.push(`${P.nome}: Oblivious impede isso!`); if (V.amor) return falha(); V.amor = {de: ko, idx: s.j[ko].ativo}; break;
    case "semHab": if (!P.habilidade || V.semHab || HAB_FIXA.has(P.habilidade.id)) return falha(); V.semHab = true; break;
    case "telecinese": if (V.telecinese > 0 || V.enraizado) return falha(); V.telecinese = 3; break;
    case "levita": if (V.levita > 0 || V.enraizado) return falha(); V.levita = 5; break;
    case "embargo": if (V.embargo > 0) return falha(); V.embargo = 5; break;
    case "curaBloq": if (V.curaBloq > 0) return falha(); V.curaBloq = 5; break;
    case "fareja": V.fareja = true; break;
    case "silenciar": V.silencio = 2; break;
    default: return falha();
  }
  L.push(`${P.nome} ${volatilTexto[v] || v}!`);
}

// aplica UM efeito. ctx = {k, A, D, m, dano (HP perdido pelo alvo), L}
function aplicarEfeito(s, e, ctx) {
  const {k, A, D, m, L} = ctx, ko = adv(k), VD = vol(D), VA = vol(A);
  const alvoEfeito = e.alvo === "self" ? A : D;
  const noOponente = e.alvo === "alvo";
  if (noOponente && itemId(D) === "covert-cloak" && m.cat !== "status" && ["estagio", "condicao", "volatil", "recuar"].includes(e.t)) return; // Covert Cloak
  if (e.chance != null && e.chance < 100) {
    if (noOponente && hab(D) === "shield-dust" && efeitoSecundario(e)) return;
    if (percentil() > (habId(A) === "serene-grace" ? e.chance * 2 : e.chance)) return;
  }
  if (noOponente && ["estagio", "condicao", "volatil", "recuar", "prender"].includes(e.t) && VD.subst > 0 && m.cat === "status") { L.push("Mas o substituto bloqueou!"); return; }
  if (noOponente && ["estagio", "condicao", "volatil", "recuar", "prender"].includes(e.t) && VD.subst > 0 && D.hpAtual > 0 && ctx.sub) return; // substituto em pé: sem efeitos secundários
  if (noOponente && D.hpAtual <= 0) return;
  if (e.seAlvoSubiu && !Object.values(D.est).some(v => v > 0)) return; // Burning Jealousy, Alluring Voice: só se o alvo tem atributos elevados
  switch (e.t) {
    case "estagio":
      if (e.solDobra && clima(s) === "sol") e = {...e, n: e.n * 2}; // Growth
      if (noOponente && e.n < 0 && ladoDe(s, ko).nevoa > 0) { L.push(`${D.nome} está protegido pela névoa.`); return; }
      mudarEstagio(alvoEfeito, e, L, noOponente && e.n < 0); break;
    case "condicao": {
      const c = e.condicao === "trio" ? ["paralisia", "queimadura", "congelamento"][Math.floor(Math.random() * 3)] : e.condicao === "trio2" ? ["veneno", "paralisia", "sono"][Math.floor(Math.random() * 3)] : e.condicao;
      condicao(s, noOponente ? ko : k, alvoEfeito, c, m, L, !noOponente); break;
    }
    case "transformar": L.push(transformar(A, D) ? `${A.nome} se transformou em ${D.nome}!` : "Mas falhou!"); break; // Transform
    case "custoHp": { const c = Math.floor(A.hp * e.fracao); perder(A, c); L.push(`${A.nome} gastou ${c} de HP!`); break; }
    case "curaAtkAlvo": { const c = curarHp(A, Math.max(1, efetivo(D, "atk"))); L.push(c ? `${A.nome} absorveu força e recuperou ${c} de HP!` : `${A.nome} já está com o HP cheio!`); break; } // Strength Sap
    case "curaAlvoCond": if (D.cond === e.cond && D.hpAtual > 0) { D.cond = null; D.sonoRest = 0; L.push(`${D.nome} foi curado de ${nomeCond(e.cond)}!`); } break; // Smelling Salts, Wake-Up Slap, Sparkling Aria
    case "limparTerreno": if (campoDe(s).terreno) { campoDe(s).terreno = null; L.push("O terreno desapareceu!"); } break;
    case "cura": {
      let f = e.fracao;
      if (e.clima === "padrao") { const cx = climaDe(s, A); f = cx === "sol" ? 2 / 3 : cx ? 1 / 4 : 1 / 2; }
      if (e.clima === "areia") f = clima(s) === "areia" ? 2 / 3 : 1 / 2;
      curar(A, f, L); break;
    }
    case "curarCond": {
      const alvos = e.equipe ? s.j[k].equipe : [A];
      for (const P of alvos) { P.cond = null; P.sonoRest = 0; P.tox = 1; if (P === A) P.conf = 0; }
      L.push(e.equipe ? "As condições da equipe foram curadas!" : `${A.nome} curou sua condição!`); break;
    }
    case "perdeTipo": if (A.tipos.includes(e.tipo)) { A.tipos = A.tipos.filter(t => t !== e.tipo); if (!A.tipos.length) A.tipos = ["???"]; L.push(`${A.nome} perdeu o tipo ${e.tipo}!`); } break;
    case "glaive": VA.glaive = true; L.push(`${A.nome} ficou exposto: leva o dobro de dano até agir de novo!`); break;
    case "recuar": if (!VD.agiu && hab(D) !== "inner-focus") VD.recuar = true; break;
    case "volatil": {
      const alvos = e.alvo === "ambos" ? [[k, A], [ko, D]] : e.alvo === "alvo" ? [[ko, D]] : [[k, A]];
      for (const [kk, P] of alvos) aplicarVolatil(s, kk, P, e.v, A, L, m);
      break;
    }
    case "clima": { const c = campoDe(s); if (c.clima?.t === e.clima) { L.push("Mas falhou!"); return; } c.clima = {t: e.clima, n: (e.turnos || 5) + extensao(A, "clima", e.clima)}; L.push(`${NOME_CLIMA[e.clima]} começou!`); break; }
    case "terreno": { const c = campoDe(s); if (c.terreno?.t === e.terreno) { L.push("Mas falhou!"); return; } c.terreno = {t: e.terreno, n: (e.turnos || 5) + extensao(A, "terreno")}; L.push(`${NOME_TERRENO[e.terreno]} cobriu o campo!`); break; }
    case "sala": { const c = campoDe(s); if (c.sala > 0) { c.sala = 0; L.push("A dimensão voltou ao normal!"); } else { c.sala = e.turnos || 5; L.push("A dimensão ficou distorcida (Trick Room)!");
    for (const kk of ["1", "2"]) { const Q = ativoDe(s.j[kk]); if (itemId(Q) === "room-service") { gastarItem(Q, L); mudarEstagio(Q, {stat: "spe", n: -1}, L); } } } break; }
    case "armadilha": {
      const lado = ladoDe(s, ko), cheio = e.a === "espinhos" ? lado.espinhos >= 3 : e.a === "venenosa" ? lado.venenosa >= 2 : lado[e.a];
      if (cheio) { L.push("Mas falhou!"); return; }
      if (e.a === "espinhos" || e.a === "venenosa") lado[e.a]++; else lado[e.a] = true;
      L.push(`${NOME_ARM[e.a]} foi espalhado no lado do Jogador ${ko}!`); break;
    }
    case "tela": {
      const lado = ladoDe(s, k);
      if (lado[e.tela] > 0) { L.push(`Mas falhou! (${NOME_TELA[e.tela]} já está ativo)`); return; }
      if (e.tela === "veu" && !["granizo", "neve"].includes(clima(s))) { L.push("Mas falhou! (Aurora Veil só funciona com Granizo ou Neve em campo)"); return; }
      lado[e.tela] = (e.turnos || 5) + (["reflect", "luz", "veu"].includes(e.tela) ? extensao(A, "tela") : 0); L.push(`${NOME_TELA[e.tela]} protege o lado do Jogador ${k}!`); break;
    }
    case "limpar": {
      const lados = e.alvo === "ambos" ? [k, ko] : e.alvo === "alvo" ? [ko] : [k];
      if (e.o === "armadilhas") for (const kk of lados) Object.assign(ladoDe(s, kk), {rocha: false, espinhos: 0, venenosa: 0, teia: false});
      if (e.o === "telas") for (const kk of lados) { const l = ladoDe(s, kk); if (l.reflect || l.luz || l.veu) L.push("As telas foram quebradas!"); Object.assign(l, {reflect: 0, luz: 0, veu: 0}); }
      if (e.o === "estagios") { for (const kk of lados) Object.assign(ativoDe(s.j[kk]), {est: estadoInicial().est}); L.push("Todas as mudanças de atributo foram desfeitas!"); }
      break;
    }
    case "troca": {
      if (e.modo === "forcar") {
        const J = s.j[ko], opcoes = vivos(J).filter(i => i !== J.ativo);
        if (!opcoes.length || VD.subst > 0 && m.cat === "status") { L.push("Mas falhou!"); return; }
        if (VD.enraizado) { L.push(`${D.nome} está enraizado!`); return; }
        if (hab(D) === "suction-cups") { L.push(`${D.nome}: Suction Cups! Não pode ser forçado a sair.`); return; }
        enviar(s, ko, opcoes[Math.floor(Math.random() * opcoes.length)], L, "foi puxado para");
      } else {
        const J = s.j[k];
        if (!vivos(J).some(i => i !== J.ativo)) { if (m.cat === "status") L.push("Mas falhou!"); return; }
        if (e.modo === "passar") J.passa = {est: {...A.est}, subst: VA.subst || 0, semente: !!VA.semente, foco: !!VA.foco, aquaring: !!VA.aquaring, enraizado: !!VA.enraizado};
        J.pivo = true; L.push(`${A.nome} vai voltar! O Jogador ${k} escolherá o próximo Pokémon.`);
      }
      break;
    }
    case "prender": {
      if (D.tipos.includes("Ghost")) { L.push(`Não afeta ${D.nome}.`); return; }
      const t = e.turnos;
      if (Array.isArray(t) ? t[1] > 0 : t > 0) { if (VD.preso > 0) return; VD.preso = sorteio(t[0], t[1]); VD.presoPor = k; L.push(`${D.nome} ficou preso!`); }
      else { VD.naoFugir = true; VD.naoFugirPor = k; L.push(`${D.nome} não pode mais fugir!`); }
      break;
    }
    case "descansar": {
      if (A.hpAtual >= A.hp || A.cond === "sono") { L.push("Mas falhou!"); return; }
      A.hpAtual = A.hp; A.cond = "sono"; A.sonoRest = 2; A.tox = 1; L.push(`${A.nome} dormiu e recuperou todo o HP!`); break;
    }
    case "belly": {
      const c = Math.max(1, Math.floor(A.hp / 2));
      if (A.hpAtual <= c || est(A, "atk") >= 6) { L.push("Mas falhou!"); return; }
      perder(A, c); A.est.atk = 6; L.push(`${A.nome} perdeu metade do HP e o Ataque foi ao máximo!`); break;
    }
    case "dividirHp": { const med = Math.floor((A.hpAtual + D.hpAtual) / 2); A.hpAtual = Math.min(A.hp, med); D.hpAtual = Math.min(D.hp, med); L.push("Os dois dividiram o HP!"); break; }
    case "trocaItem": { // Trick, Switcheroo
      if ((!A.item && !D.item) || hab(D) === "sticky-hold" || VD.subst > 0) { L.push("Mas falhou!"); return; }
      const t = A.item; A.item = D.item; D.item = t; L.push(`${A.nome} trocou de item com ${D.nome}!`);
      if (A.item) L.push(`${A.nome} recebeu ${A.item.nome}.`); if (D.item) L.push(`${D.nome} recebeu ${D.item.nome}.`); break;
    }
    case "roubaItem": if (!A.item && D.item && !ctx.sub && hab(D) !== "sticky-hold") { A.item = D.item; D.item = null; L.push(`${A.nome} roubou ${A.item.nome} de ${D.nome}!`); } break; // Thief, Covet
    case "belisca": if (D.item && ehBaga(D.item.id) && !ctx.sub && hab(D) !== "sticky-hold") { const b = D.item; D.item = null; L.push(`${A.nome} pegou e comeu ${b.nome} de ${D.nome}!`); efeitoBaga(A, b.id, L); } break; // Pluck, Bug Bite
    case "incinera": if (D.item && !ctx.sub && (ehBaga(D.item.id) || GEMA_TIPO[D.item.id])) { L.push(`${D.item.nome} de ${D.nome} foi queimado!`); D.item = null; } break; // Incinerate
    case "derreterItem": if (D.item && !(VD.subst > 0) && hab(D) !== "sticky-hold") { L.push(`${D.item.nome} de ${D.nome} foi derretido!`); D.item = null; } else L.push("Mas falhou!"); break; // Corrosive Gas
    case "reciclar": { const it = A.itemUsado && !A.item ? itemPorId(A.itemUsado) : null; if (!it) { L.push("Mas falhou!"); return; } A.item = {id: it.id, nome: it.nome}; A.itemUsado = null; L.push(`${A.nome} recuperou ${it.nome}!`); break; } // Recycle
    case "trocaHab": { // Skill Swap, Role Play, Entrainment, Worry Seed, Simple Beam
      const hA = A.habilidade, hD = D.habilidade;
      if (!hD) { L.push("Mas falhou!"); return; }
      const fixa = x => !x || HAB_FIXA.has(x.id);
      const poe = (P, nova) => { P.habOriginal = P.habOriginal || P.habilidade; P.habilidade = {id: nova.id, nome: nova.nome}; };
      if (e.modo === "trocar") { if (fixa(hA) || fixa(hD)) { L.push("Mas falhou!"); return; } const a = {...hA}, d = {...hD}; poe(A, d); poe(D, a); L.push(`${A.nome} e ${D.nome} trocaram de habilidade!`); }
      else if (e.modo === "copiar") { if (fixa(hA) || fixa(hD) || hD.id === "trace") { L.push("Mas falhou!"); return; } poe(A, hD); L.push(`${A.nome} copiou a habilidade ${hD.nome} de ${D.nome}!`); }
      else if (e.modo === "dar") { if (fixa(hA) || fixa(hD) || ["trace", "receiver", "power-of-alchemy"].includes(hA.id)) { L.push("Mas falhou!"); return; } poe(D, hA); L.push(`${D.nome} ficou com a habilidade ${hA.nome}!`); }
      else { if (fixa(hD) || hD.id === e.hab) { L.push("Mas falhou!"); return; } poe(D, {id: e.hab, nome: bonitoHab(e.hab)}); L.push(`A habilidade de ${D.nome} virou ${bonitoHab(e.hab)}!`); }
      break;
    }
    case "tipoAlvo": { // Soak, Reflect Type
      const novo = e.modo === "agua" ? ["Water"] : [...D.tipos];
      if (VD.subst > 0 || (e.modo === "agua" && D.tipos.length === 1 && D.tipos[0] === "Water") || D.tipos.includes("Arceus")) { L.push("Mas falhou!"); return; }
      if (e.modo === "agua") { D.tiposBase = D.tiposBase || D.tipos; D.tipos = novo; L.push(`${D.nome} virou do tipo Water!`); }
      else { A.tiposBase = A.tiposBase || A.tipos; A.tipos = novo; L.push(`${A.nome} virou do tipo ${novo.join("/")}!`); }
      break;
    }
    case "campoExtra": { // Gravity, Magic Room, Wonder Room, Water Sport, Mud Sport
      const c = campoDe(s);
      if (e.c === "gravidade") { if (c.gravidade > 0) { L.push("Mas falhou!"); return; } c.gravidade = e.turnos || 5; GRAVIDADE = true; L.push("A gravidade ficou mais forte! Ninguém consegue flutuar."); for (const kk of ["1", "2"]) { const Q = ativoDe(s.j[kk]), VQ = vol(Q); if (VQ.invul === "voo") { VQ.invul = null; VQ.carga = null; L.push(`${Q.nome} caiu no chão!`); } } }
      else if (e.c === "quarto") { if (c.quarto?.t === e.q) { c.quarto = null; if (e.q === "magic") itemCtx.sala = false; L.push(e.q === "magic" ? "Os itens voltaram a funcionar." : "Defesa e Defesa Esp voltaram ao normal."); } else { c.quarto = {t: e.q, n: e.turnos || 5}; itemCtx.sala = e.q === "magic"; L.push(e.q === "magic" ? "Magic Room: os itens deixaram de funcionar!" : "Wonder Room: Defesa e Defesa Esp trocaram de lugar!"); } }
      else { c.esporte = c.esporte || {}; if (c.esporte[e.q] > 0) { L.push("Mas falhou!"); return; } c.esporte[e.q] = e.turnos || 5; L.push(e.q === "agua" ? "Os golpes de fogo ficaram mais fracos!" : "Os golpes elétricos ficaram mais fracos!"); }
      break;
    }
    case "desejoCura": { // Healing Wish, Lunar Dance
      if (!vivos(s.j[k]).some(i => i !== s.j[k].ativo)) { L.push("Mas falhou!"); return; }
      A.hpAtual = 0; s.j[k].curaProx = true; L.push(`${A.nome} se sacrificou: o próximo Pokémon será curado por completo!`); derrotado(A, L); break;
    }
    case "dividirStats": { // Power Split, Guard Split
      guardarStats(A); guardarStats(D);
      for (const x of e.stats) { const med = Math.floor((A[x] + D[x]) / 2); A[x] = med; D[x] = med; }
      L.push(`${A.nome} e ${D.nome} dividiram ${e.stats.includes("atk") ? "o poder de ataque" : "a defesa"}!`); break;
    }
    case "trocaVel": { guardarStats(A); guardarStats(D); [A.spe, D.spe] = [D.spe, A.spe]; L.push(`${A.nome} e ${D.nome} trocaram de Velocidade!`); break; } // Speed Swap
    case "passaCond": { // Psycho Shift
      if (!A.cond || D.cond || VD.subst > 0) { L.push("Mas falhou!"); return; }
      const c = A.cond, tox = A.tox, sono = A.sonoRest; A.cond = null; A.tox = 1; A.sonoRest = 0;
      if (condicao(s, ko, D, c, m, L, false)) { if (D.cond === "sono") D.sonoRest = sono; if (D.cond === "veneno-grave") D.tox = tox; L.push(`${A.nome} passou a condição para ${D.nome}!`); } else { A.cond = c; A.tox = tox; A.sonoRest = sono; }
      break;
    }
    case "powerShift": { guardarStats(A); [A.atk, A.def] = [A.def, A.atk]; L.push(`${A.nome} trocou o Ataque pela Defesa!`); break; }
    case "fluxo": { // Magnetic Flux: sem aliados, só vale para quem tem Plus ou Minus
      if (!["plus", "minus"].includes(habId(A))) { L.push("Mas falhou!"); return; }
      mudarEstagio(A, {stat: "def", n: 1}, L); mudarEstagio(A, {stat: "spd", n: 1}, L); break;
    }
    case "falaSono": { // Sleep Talk: usa um dos outros golpes enquanto dorme
      const opcoes = A.mv.map((x, i) => i).filter(i => A.mv[i].id !== m.id && !PROIBIDOS_CHAMAR.has(A.mv[i].id));
      if (!opcoes.length) { L.push("Mas falhou!"); return; }
      chamar(s, ctx, k, A, A.mv[opcoes[Math.floor(Math.random() * opcoes.length)]], L, "falou dormindo e usou"); break;
    }
    case "metronomo": {
      const pool = ["1", "2"].flatMap(kk => s.j[kk].equipe.flatMap(q => q.mv)).filter(x => !PROIBIDOS_CHAMAR.has(x.id) && !(x.efeitos || []).some(f => ["carga", "futuro"].includes(f.t)));
      chamar(s, ctx, k, A, pool[Math.floor(Math.random() * pool.length)], L, "agitou o dedo e usou"); break;
    }
    case "naturePower": chamar(s, ctx, k, A, NATUREZA[terreno(s)] || NATUREZA.padrao, L, "usou a natureza e chamou"); break;
    case "copiaGolpe": chamar(s, ctx, k, A, s.golpeAnterior, L, "copiou"); break; // Copycat
    case "espelhoGolpe": chamar(s, ctx, k, A, VD.ultimoGolpe, L, "refletiu"); break; // Mirror Move
    case "mimica": { // Mimic: troca o lugar do Mimic pelo último golpe do adversário até sair de campo
      const idx = ctx.r.act[k].idx, alvoMv = VD.ultimoGolpe;
      if (!alvoMv || PROIBIDOS_CHAMAR.has(alvoMv.id) || A.mv.some(x => x.id === alvoMv.id)) { L.push("Mas falhou!"); return; }
      (A.mimicOrig = A.mimicOrig || []).push({idx, mv: A.mv[idx]}); A.mv[idx] = clonar(alvoMv); L.push(`${A.nome} aprendeu ${alvoMv.nome}!`); break;
    }
    case "copiarEstagios": Object.assign(A.est, D.est); L.push(`${A.nome} copiou as mudanças de atributo de ${D.nome}!`); break;
    case "trocarEstagios": {
      const lista = e.stats === "todos" ? ["atk", "def", "spa", "spd", "spe", "prec", "eva"] : e.stats;
      for (const x of lista) { const t = A.est[x]; A.est[x] = D.est[x]; D.est[x] = t; }
      L.push("Os dois trocaram as mudanças de atributo!"); break;
    }
    default: break; // tipos tratados em outros pontos (multi, crit, danofixo, carga...)
  }
}


// ===================== golpes com mecânicas próprias (etapa 3) =====================
const clonar = o => JSON.parse(JSON.stringify(o));
const HP_TIPOS = ["Fighting", "Flying", "Poison", "Ground", "Rock", "Bug", "Ghost", "Steel", "Fire", "Water", "Grass", "Electric", "Psychic", "Ice", "Dragon", "Dark"];
function tipoPoderOculto(P) { // Hidden Power: o tipo vem do último bit de cada IV (sem IVs registrados, de um número fixo do Pokémon)
  let n = 0;
  if (P.ivs) ["hp", "atk", "def", "spe", "spa", "spd"].forEach((k, i) => { n += ((P.ivs[k] ?? 31) & 1) << i; });
  else n = [...String(P.id ?? P.nome)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 64;
  return HP_TIPOS[Math.floor(n * 15 / 63)];
}
const TIPO_PULSO = {eletrico: "Electric", grama: "Grass", nevoa: "Fairy", psiquico: "Psychic"};
const pesoDe = P => P.peso > 0 ? P.peso : null; // sem peso cadastrado o golpe vale 60 (faixa do meio)
const poderPeso = P => { const w = pesoDe(P); return w == null ? 60 : w < 100 ? 20 : w < 250 ? 40 : w < 500 ? 60 : w < 1000 ? 80 : w < 2000 ? 100 : 120; }; // Low Kick, Grass Knot
const poderRazaoPeso = (A, D) => { const a = pesoDe(A), d = pesoDe(D); if (a == null || d == null) return 60; const r = a / d; return r >= 5 ? 120 : r >= 4 ? 100 : r >= 3 ? 80 : r >= 2 ? 60 : 40; }; // Heavy Slam, Heat Crash
const poderHpBaixo = P => { const p = Math.floor(P.hpAtual * 48 / P.hp); return p <= 1 ? 200 : p <= 4 ? 150 : p <= 9 ? 100 : p <= 16 ? 80 : p <= 32 ? 40 : 20; }; // Reversal, Flail
function poderVariavel(f, s, k, A, D) {
  const ko = adv(k), VA = vol(A);
  switch (f) {
    case "amizade": return 102; // o jogo não tem amizade: Return e Frustration valem o máximo (102)
    case "pesoAlvo": return poderPeso(D);
    case "razaoPeso": return poderRazaoPeso(A, D);
    case "hpBaixo": return poderHpBaixo(A);
    case "hpAlvo": return Math.max(1, Math.floor(100 * D.hpAtual / D.hp)); // Hard Press
    case "velInversa": return Math.min(150, Math.floor(25 * velEm(s, ko) / Math.max(1, velEm(s, k))) + 1); // Gyro Ball
    case "velRazao": { const r = velEm(s, k) / Math.max(1, velEm(s, ko)); return r >= 4 ? 150 : r >= 3 ? 120 : r >= 2 ? 80 : r >= 1 ? 60 : 40; } // Electro Ball
    case "caidos": return 50 + 50 * Math.min(6, s.j[k].equipe.filter(q => q.hpAtual <= 0).length); // Last Respects
    case "rolo": return 30 * Math.pow(2, Math.min(4, VA.rolo?.n || 0)) * (VA.curl ? 2 : 1); // Rollout, Ice Ball: dobra a cada acerto (e Defense Curl dobra de novo)
    case "cortador": return Math.min(160, 40 * Math.pow(2, Math.min(2, VA.cortador || 0))); // Fury Cutter
    case "eco": { const c = campoDe(s), e = c.eco, n = e && s.rodada - e.rod <= 1 ? Math.min(5, e.n + 1) : 1; c.eco = {n, rod: s.rodada}; return 40 * n; } // Echoed Voice
    default: return 60;
  }
}
const GRAVITY_PROIBE = new Set(["fly", "bounce", "high-jump-kick", "jump-kick", "flying-press", "splash", "magnet-rise", "telekinesis", "sky-drop"]);
const PROIBIDOS_CHAMAR = new Set(["metronome", "sleep-talk", "copycat", "mirror-move", "mimic", "nature-power", "transform", "struggle", "bide", "protect", "detect", "endure", "kings-shield", "spiky-shield", "baneful-bunker", "focus-punch", "counter", "mirror-coat", "metal-burst", "me-first", "snatch", "magic-coat", "sketch", "trick", "switcheroo", "covet", "thief", "spite", "imprison", "after-you", "helping-hand", "uproar", "rollout", "ice-ball", "sky-drop", "belch", "dynamax-cannon"]);
const NATUREZA = { // Nature Power: o golpe que ele chama depende do terreno
  padrao: {id: "tri-attack", nome: "Tri Attack", tipo: "Normal", cat: "especial", poder: 80, precisao: 100, prioridade: 0, efeitos: [{t: "condicao", condicao: "trio", alvo: "alvo", chance: 20}]},
  eletrico: {id: "thunderbolt", nome: "Thunderbolt", tipo: "Electric", cat: "especial", poder: 90, precisao: 100, prioridade: 0, efeitos: [{t: "condicao", condicao: "paralisia", alvo: "alvo", chance: 10}]},
  grama: {id: "energy-ball", nome: "Energy Ball", tipo: "Grass", cat: "especial", poder: 90, precisao: 100, prioridade: 0, efeitos: [{t: "estagio", stat: "spd", n: -1, alvo: "alvo", chance: 10}]},
  nevoa: {id: "moonblast", nome: "Moonblast", tipo: "Fairy", cat: "especial", poder: 95, precisao: 100, prioridade: 0, efeitos: [{t: "estagio", stat: "spa", n: -1, alvo: "alvo", chance: 30}]},
  psiquico: {id: "psychic", nome: "Psychic", tipo: "Psychic", cat: "especial", poder: 90, precisao: 100, prioridade: 0, efeitos: [{t: "estagio", stat: "spd", n: -1, alvo: "alvo", chance: 10}]},
};
const FLING_PODER = {"iron-ball": 130, "hard-stone": 100, "rare-bone": 100, "deep-sea-tooth": 90, "grip-claw": 90, "thick-club": 90, "razor-fang": 30, "kings-rock": 30, "light-ball": 30, "flame-orb": 30, "toxic-orb": 30, "leftovers": 10, "life-orb": 30, "choice-band": 10, "choice-specs": 10, "choice-scarf": 10, "focus-sash": 10, "assault-vest": 80, "sticky-barb": 80, "macho-brace": 60, "power-herb": 10};
const HAB_FIXA = new Set(["wonder-guard", "multitype", "stance-change", "schooling", "zen-mode", "imposter", "disguise", "battle-bond", "comatose", "rks-system", "power-construct", "shields-down", "ice-face", "gulp-missile", "hunger-switch", "neutralizing-gas", "as-one-glastrier", "as-one-spectrier", "zero-to-hero", "commander", "terashift", "tera-shell", "teraform-zero", "embody-aspect"]); // não podem ser trocadas, copiadas nem suprimidas
const snatchavel = m => m.cat === "status" && (m.efeitos || []).length > 0 && m.efeitos.every(e => e.alvo === "self" || ["cura", "curarCond"].includes(e.t));
function chamar(s, ec, k, A, mv, L, aviso) { // usa outro golpe no lugar do atual (Metronome, Sleep Talk, Nature Power, Copycat, Mirror Move)
  if (!mv || PROIBIDOS_CHAMAR.has(mv.id) || (ec.r.profundidade || 0) >= 1) { L.push("Mas falhou!"); return; }
  L.push(`${A.nome} ${aviso} ${mv.nome}!`);
  usarBase(s, k, L, {...ec.r, chamado: clonar(mv), profundidade: (ec.r.profundidade || 0) + 1});
}
function guardarStats(P) { if (!P.statsOrig) P.statsOrig = {atk: P.atk, def: P.def, spa: P.spa, spd: P.spd, spe: P.spe}; }

// ----- usar um golpe -----
const HITS_INVUL = {voo: ["gust", "twister", "thunder", "hurricane", "sky-uppercut", "smack-down", "thousand-arrows"], cavar: ["earthquake", "magnitude", "fissure", "bulldoze"],
  mergulho: ["surf", "whirlpool"], fantasma: []};
const TRATADOS_NO_DANO = new Set(["multi", "crit", "critSempre", "danofixo", "carga", "recarga", "furia", "explodir", "falhaSe", "dobrar", "poderPorEstagios", "poderPorHp", "poderPorGolpes",
  "climaBola", "usaDef", "defFis", "atkAlvo", "dreno", "recuo", "protecao", "futuro", "requisito", "deixa1", "maiorAtk", "atingeVoador", "tipoExtra", "gelaAgua", "ignoraEst", "superBonus", "poderVar", "tipoIv", "pulsoTerreno", "escalonado", "golpeEquipe", "perseguir", "rolo", "alarido", "bide", "arremessar", "presenteNatural", "tipoSecundario"]);

function acerto(s, m, A, D) { // precisão do golpe × estágios de precisão e evasão
  const VA = vol(A), cl = climaDe(s, A);
  if (m.precisao == null) return {ok: true, txt: ""};
  if (vol(D).telecinese > 0 && !ef(m, "danofixo")?.ohko) return {ok: true, txt: "alvo flutuando"}; // Telekinesis: os golpes sempre acertam
  if (vol(D).glaive) return {ok: true, txt: "alvo exposto"}; // Glaive Rush: o usuário não consegue se esquivar
  if (VA.mira) { VA.mira = false; return {ok: true, txt: "mira certeira"}; }
  const ph = precisaoHab(A, D, hab(D), m, cl, est(D, "eva"));
  if (ph.sempre) return {ok: true, txt: ""};
  let base = GRAVIDADE ? Math.floor(m.precisao * 5 / 3) : m.precisao; // Gravity: precisão ×5/3
  if (["thunder", "hurricane"].includes(m.id)) { if (cl === "chuva") return {ok: true, txt: ""}; if (cl === "sol") base = 50; }
  if (m.id === "blizzard" && ["granizo", "neve"].includes(cl)) return {ok: true, txt: ""};
  const ohko = ef(m, "danofixo")?.ohko;
  const estPrec = hab(D) === "unaware" ? 0 : est(A, "prec"), estEva = habId(A) === "unaware" || vol(D).fareja ? 0 : ph.eva; // Odor Sleuth/Foresight: a evasão do alvo é ignorada // Unaware ignora precisão/evasão do outro
  let ch = ohko ? base : Math.floor(base * mult(Math.max(-6, Math.min(6, estPrec - estEva)), 3));
  let fi = 1; // itens: BrightPowder/Lax Incense (alvo), Wide Lens, Zoom Lens, Micle Berry
  if (["brightpowder", "lax-incense"].includes(itemId(D))) fi *= 0.9;
  if (itemId(A) === "wide-lens") fi *= 1.1;
  if (itemId(A) === "zoom-lens" && vol(D).agiu) fi *= 1.2;
  if (VA.micle) { fi *= 1.2; VA.micle = false; }
  if (!ohko) ch = Math.floor(ch * ph.f * fi);
  if (ch >= 100) return {ok: true, txt: ""};
  const r = percentil();
  return {ok: r <= ch, txt: `precisão ${ch}%, rolou ${r}`};
}
const quantosGolpes = (e, dadosViciados = false, sempreMax = false) => {
  if (e.min >= e.max || sempreMax) return e.max; // Skill Link: sempre o máximo
  if (dadosViciados && e.max === 5) return percentil() <= 50 ? 4 : 5; // Loaded Dice
  if (e.min === 2 && e.max === 5) { const r = percentil(); return r <= 35 ? 2 : r <= 70 ? 3 : r <= 85 ? 4 : 5; }
  return sorteio(e.min, e.max);
};
const climaBola = {sol: "Fire", chuva: "Water", areia: "Rock", granizo: "Ice", neve: "Ice"};

// ao ser atingido por um golpe de dano: contato, estágios e o que acontece quando o golpe derruba
function aposAtingir(s, k, A, D, m, T, total, criticos, fis, L, mt = 1) {
  const hD = hab(D), hA = habId(A), ko = adv(k), unn = hA === "unnerve";
  const sem = itemId(A) === "protective-pads" || (itemId(A) === "punching-glove" && ehSoco(m)); // sem efeitos de contato
  if (contatoDe(A, m) && !sem && A.hpAtual > 0) {
    if (itemId(D) === "rocky-helmet" && hA !== "magic-guard") { const r = perder(A, Math.max(1, Math.floor(A.hp / 6))); L.push(`${A.nome} se machucou na Rocky Helmet de ${D.nome}: ${r} de dano.${A.hpAtual === 0 ? " " + A.nome + " foi derrotado!" : ""}`); }
    if (hD === "pickpocket" && !D.item && A.item && hA !== "sticky-hold") roubar(A, D, L, D.nome);
    if ((hD === "rough-skin" || hD === "iron-barbs") && hA !== "magic-guard") { const r = perder(A, Math.max(1, Math.floor(A.hp / 8))); L.push(`${A.nome} se machucou em ${D.nome} (${D.habilidade.nome}): ${r} de dano.${A.hpAtual === 0 ? " " + A.nome + " foi derrotado!" : ""}`); }
    if (hD === "gooey" && A.hpAtual > 0) { L.push(`${D.nome}: Gooey!`); mudarEstagio(A, {stat: "spe", n: -1}, L, true); }
    if (hD === "effect-spore" && A.hpAtual > 0 && !A.cond && !A.tipos.includes("Grass") && itemId(A) !== "safety-goggles" && percentil() <= 30) { const c2 = ["sono", "paralisia", "veneno"][Math.floor(Math.random() * 3)]; L.push(`${D.nome}: Effect Spore!`); condicao(s, k, A, c2, null, L); }
    if (hD === "aftermath" && D.hpAtual === 0 && A.hpAtual > 0 && hA !== "magic-guard" && !["1", "2"].some(kk => habId(ativoDe(s.j[kk])) === "damp")) { const r = perder(A, Math.max(1, Math.floor(A.hp / 4))); L.push(`${D.nome}: Aftermath! ${A.nome} perdeu ${r} de HP.${A.hpAtual === 0 ? " " + A.nome + " foi derrotado!" : ""}`); }
    const c = {static: "paralisia", "flame-body": "queimadura", "poison-point": "veneno"}[hD];
    if (c && A.hpAtual > 0 && !A.cond && percentil() <= 30) { L.push(`${D.nome}: ${D.habilidade.nome}!`); condicao(s, k, A, c, null, L); }
    if (hA === "poison-touch" && D.hpAtual > 0 && !D.cond && percentil() <= 30) { L.push(`${A.nome}: Poison Touch!`); condicao(s, adv(k), D, "veneno", null, L); }
  }
  if (hA === "magician" && !A.item && D.item && A.hpAtual > 0 && hD !== "sticky-hold") roubar(D, A, L, A.nome);
  if (itemId(D) === "air-balloon") { D.item = null; D.itemUsado = "air-balloon"; L.push(`O Air Balloon de ${D.nome} estourou!`); }
  if (D.hpAtual > 0) {
    if (itemId(D) === "weakness-policy" && mt > 1) { gastarItem(D, L); mudarEstagio(D, {stat: "atk", n: 2}, L); mudarEstagio(D, {stat: "spa", n: 2}, L); }
    if (itemId(D) === "enigma-berry" && mt > 1 && !unn && D.hpAtual < D.hp) { gastarItem(D, L); L.push(`${D.nome} recuperou ${curarHp(D, Math.floor(D.hp / 4))} de HP.`); }
    if (((itemId(D) === "jaboca-berry" && m.cat === "fisico") || (itemId(D) === "rowap-berry" && m.cat === "especial")) && !unn && A.hpAtual > 0) { gastarItem(D, L); const r = perder(A, Math.max(1, Math.floor(A.hp / 8))); L.push(`${A.nome} perdeu ${r} de HP.${A.hpAtual === 0 ? " " + A.nome + " foi derrotado!" : ""}`); }
    if (hD === "weak-armor" && fis) { L.push(`${D.nome}: Weak Armor!`); mudarEstagio(D, {stat: "def", n: -1}, L); mudarEstagio(D, {stat: "spe", n: 2}, L); }
    if (hD === "justified" && T.tipo === "Dark") { L.push(`${D.nome}: Justified!`); mudarEstagio(D, {stat: "atk", n: 1}, L); }
    formaPorHp(D, L, "golpe");
    if (hD === "cursed-body" && A.hpAtual > 0 && !vol(A).disable && percentil() <= 30) { const ix = A.mv.findIndex(x => x.id === m.id); if (ix >= 0) { vol(A).disable = {n: 4, idx: ix}; L.push(`${D.nome}: Cursed Body! ${m.nome} de ${A.nome} foi bloqueado.`); } }
    if (hD === "wind-power" && ehVento(m)) { vol(D).carregado = true; L.push(`${D.nome}: Wind Power! Ficou carregado de eletricidade.`); }
    if (hD === "steam-engine" && (T.tipo === "Fire" || T.tipo === "Water")) { L.push(`${D.nome}: Steam Engine!`); mudarEstagio(D, {stat: "spe", n: 6}, L); }
    if (D.hpAtual * 2 <= D.hp && (D.hpAtual + total) * 2 > D.hp) { // cruzou a metade do HP
      if (hD === "anger-shell") { L.push(`${D.nome}: Anger Shell!`); for (const [st, v] of [["atk", 1], ["spa", 1], ["spe", 1], ["def", -1], ["spd", -1]]) mudarEstagio(D, {stat: st, n: v}, L); }
      if (hD === "emergency-exit" && vivos(s.j[ko]).some(i => i !== s.j[ko].ativo) && !s.j[ko].pivo) { s.j[ko].pivo = true; L.push(`${D.nome}: Emergency Exit! Vai voltar. O Jogador ${ko} escolherá o próximo Pokémon.`); }
      if (hD === "berserk") { L.push(`${D.nome}: Berserk!`); mudarEstagio(D, {stat: "spa", n: 1}, L); }
    }
    if (hD === "stamina") { L.push(`${D.nome}: Stamina!`); mudarEstagio(D, {stat: "def", n: 1}, L); }
    if (hD === "anger-point" && criticos > 0 && est(D, "atk") < 6) { D.est.atk = 6; L.push(`${D.nome}: Anger Point! O Ataque foi ao máximo!`); }
    const JD = s.j[ko], JA = s.j[k];
    if (itemId(D) === "eject-button" && vivos(JD).some(i => i !== JD.ativo) && !JD.pivo) { gastarItem(D, L); JD.pivo = true; L.push(`${D.nome} vai voltar! O Jogador ${ko} escolherá o próximo Pokémon.`); }
    else if (itemId(D) === "red-card" && A.hpAtual > 0 && vivos(JA).some(i => i !== JA.ativo) && !vol(A).enraizado) {
      gastarItem(D, L); const op = vivos(JA).filter(i => i !== JA.ativo); enviar(s, k, op[Math.floor(Math.random() * op.length)], L, "foi puxado para");
    }
  } else if (A.hpAtual > 0) {
    if (hD === "innards-out" && A.hpAtual > 0 && hA !== "magic-guard") { const r = perder(A, Math.max(1, total)); L.push(`${D.nome}: Innards Out! ${A.nome} perdeu ${r} de HP.${A.hpAtual === 0 ? " " + A.nome + " foi derrotado!" : ""}`); }
    if (hA === "chilling-neigh") { L.push(`${A.nome}: Chilling Neigh!`); mudarEstagio(A, {stat: "atk", n: 1}, L); }
    if (hA === "grim-neigh") { L.push(`${A.nome}: Grim Neigh!`); mudarEstagio(A, {stat: "spa", n: 1}, L); }
    if (hA === "moxie") { L.push(`${A.nome}: Moxie!`); mudarEstagio(A, {stat: "atk", n: 1}, L); }
    if (hA === "beast-boost" || hA === "eelevate") { const st = ["atk", "def", "spa", "spd", "spe"].reduce((a, b) => A[b] > A[a] ? b : a, "atk"); L.push(`${A.nome}: Beast Boost!`); mudarEstagio(A, {stat: st, n: 1}, L); }
  }
}

// Dark Aura / Fairy Aura (de qualquer Pokémon em campo) reforçam golpes Dark/Fairy em 4/3; Aura Break inverte (3/4)
function auras(s) {
  const hs = ["1", "2"].map(k => habId(ativoDe(s.j[k])));
  const q = hs.includes("aura-break") ? 0.75 : 4 / 3, r = {};
  if (hs.includes("dark-aura")) r.Dark = q;
  if (hs.includes("fairy-aura")) r.Fairy = q;
  return r;
}
// Sword of Ruin: a Defesa de todos os outros Pokémon em campo cai 25%
const ruina = (s, P) => ["1", "2"].some(k => { const Q = ativoDe(s.j[k]); return Q !== P && habId(Q) === "sword-of-ruin"; }) ? 0.75 : 1;

// Golpes que ignoram a habilidade do alvo (como a Mold Breaker): atravessam até a Wonder Guard
const IGNORA_HAB = new Set(["sunsteel-strike", "moongeist-beam", "photon-geyser", "searing-sunraze-smash", "menacing-moonraze-maelstrom", "light-that-burns-the-sky"]);
function usar(s, k, L, ctx) { // Mold Breaker e parecidas ignoram a habilidade do alvo durante o golpe
  const A = ativoDe(s.j[k]), D = ativoDe(s.j[adv(k)]);
  const golpeAtual = ctx.act[k]?.tipo === "golpe" ? A.mv[ctx.act[k].idx] : null;
  QUEBRA_ALVO = (quebraHabilidade(habId(A)) || IGNORA_HAB.has(golpeAtual?.id) || (habId(A) === "mycelium-might" && golpeAtual?.cat === "status")) && itemId(D) !== "ability-shield" ? D : null; // Ability Shield protege a habilidade
  habCtx.gas = gasOn(s); itemCtx.sala = s.campo?.quarto?.t === "magic"; GRAVIDADE = (s.campo?.gravidade || 0) > 0; ATK = A;
  try { return usarBase(s, k, L, ctx); } finally { QUEBRA_ALVO = null; ATK = null; const V0 = vol(A); if (V0.rolo && !V0.acertou) V0.rolo = null; if (V0.alarido && !V0.acertou) V0.alarido = null; verificarItens(s, L); mimetismo(s, L); }
}
function usarBase(s, k, L, ctx) {
  const ko = adv(k), J = s.j[k], A = ativoDe(J), D = ativoDe(s.j[ko]), VA = vol(A), VD = vol(D), act = ctx.act[k];
  if (A.hpAtual <= 0 || J.puxado === s.rodada) return;
  if (act.tipo === "nada") { if (act.pocao) return; L.push(`${quem(A, k)} ${act.motivo}`); if (act.motivo.includes("recarregar")) VA.recarga = false; return; }
  const falhouAntes = !!VA.falhouUlt; VA.falhouUlt = true; VA.acertou = false; // Stomping Tantrum: o golpe anterior falhou? (volta a false quando este valer)
  const idx = act.idx, m = ctx.chamado || (act.z && golpeZ(A.mv[idx])) || A.mv[idx], n = quem(A, k); // golpe Z: o golpe vira o Z do mesmo tipo
  if (m.z) L.push(`💎 ${A.nome} liberou o poder Z!`);
  if (!ctx.chamado && !podeAgir(A, k, L, m)) { VA.carga = null; VA.invul = null; VA.furia = null; VA.rolo = null; VA.alarido = null; return; }
  if (VA.amor && !ctx.chamado) { // Attract: 50% de chance de não conseguir atacar enquanto quem atraiu continuar em campo
    const am = VA.amor, fonte = s.j[am.de];
    if (!fonte || fonte.ativo !== am.idx || ativoDe(fonte).hpAtual <= 0) delete VA.amor;
    else { L.push(`${n} está apaixonado por ${ativoDe(fonte).nome}.`); if (percentil() <= 50) { L.push(`${n} está tão apaixonado que não consegue atacar!`); VA.carga = null; VA.invul = null; VA.furia = null; VA.rolo = null; VA.alarido = null; return; } }
  }
  if (habId(A) === "truant") { if (VA.mandriao) { VA.mandriao = false; L.push(`${n} está mandrião!`); return; } VA.mandriao = true; } // Truant: age de turno sim, turno não
  if (habId(A) === "stance-change") { if (m.cat !== "status" && !A.lamina) { trocaLamina(A); L.push(`${A.nome}: Stance Change! Blade Forme.`); } else if (m.id === "kings-shield" && A.lamina) { trocaLamina(A); L.push(`${A.nome}: Stance Change! Shield Forme.`); } }
  // restrições de Taunt, Disable e Torment
  if ((VA.provocar > 0 && m.cat === "status") || (VA.disable?.idx === idx && VA.disable.n > 0) || (VA.tormento && VA.ultimo === idx && !act.forcado) || (itemId(A) === "assault-vest" && m.cat === "status") || (VA.silencio > 0 && ehSom(m)) || (VD.aprisionar && D.mv.some(x => x.id === m.id)) || (GRAVIDADE && GRAVITY_PROIBE.has(m.id))) {
    L.push(`${n} não pode usar ${m.nome} agora!`); return;
  }
  const segundoTurno = VA.carga != null;
  const metro = VA.ultimo === idx ? Math.min(5, (VA.metro || 0) + 1) : 0; VA.metro = metro; // Metronome: usos seguidos do mesmo golpe
  if (travaDeGolpe(A) && VA.escolha == null) VA.escolha = idx; // Choice e Gorilla Tactics: fica preso a este golpe até sair de campo
  if (!ctx.chamado) { VA.ultimo = idx; VA.ultimoGolpe = clonar(m); s.golpeAnterior = s.ultimoGolpe || null; s.ultimoGolpe = clonar(m); } if (m.id !== "fury-cutter") VA.cortador = 0; VA.agiu = true; VA.usouProt = false; VA.glaive = false; (VA.usados || (VA.usados = [])).includes(idx) || VA.usados.push(idx);
  const tinhaCarga = !!VA.carregado; VA.carregado = false; // Charge dura até o próximo golpe
  const hA = habId(A), tEf = tipoAte(hA, m) || m.tipo; // Refrigerate, Pixilate...: o golpe Normal muda de tipo
  if ((hA === "protean" || hA === "libero") && m.tipo && !VA.protean && !(A.tipos.length === 1 && A.tipos[0] === m.tipo)) { VA.protean = true; A.tipos = [m.tipo]; L.push(`${A.nome}: ${A.habilidade.nome}! Mudou para o tipo ${m.tipo}.`); }
  const q = `${n} usou ${m.nome}`;
  const damp = ["1", "2"].map(kk => ativoDe(s.j[kk])).find(P => P.hpAtual > 0 && habId(P) === "damp");
  if (damp && ef(m, "explodir") && !QUEBRA_ALVO) { L.push(`${q}, mas ${damp.nome}: Damp impede explosões!`); return; }
  const carga = ef(m, "carga");
  const ervaPoder = carga && !segundoTurno && itemId(A) === "power-herb";
  if (ervaPoder) gastarItem(A, L, `${A.nome} usou a Power Herb: o golpe sai na hora!`);
  if (carga && !segundoTurno && !ervaPoder && carga.chuva && clima(s) === "chuva") for (const a of carga.antes || []) aplicarEfeito(s, a, {k, A, D, m, L}); // Electro Shot na chuva sai na hora
  if (carga && !segundoTurno && !ervaPoder && !(carga.sol && climaDe(s, A) === "sol") && !(carga.chuva && clima(s) === "chuva")) { // primeiro turno de um golpe de 2 turnos
    VA.carga = idx; if (carga.invul) VA.invul = carga.invul;
    for (const a of carga.antes || []) aplicarEfeito(s, a, {k, A, D, m, L});
    L.push(`${q}: ${carga.invul ? "ficou fora de alcance" : "está acumulando energia"}!`); return;
  }
  if (segundoTurno) { VA.carga = null; VA.invul = null; }
  const bd = ef(m, "bide"); // Bide: guarda o dano por 2 turnos e devolve o dobro no terceiro
  if (bd) {
    if (!VA.bide) { VA.bide = {idx, n: 2, acc: 0}; L.push(`${q}: ${A.nome} está acumulando energia!`); VA.falhouUlt = false; return; }
    VA.bide.n--;
    if (VA.bide.n > 0) { L.push(`${A.nome} continua acumulando energia.`); VA.falhouUlt = false; return; }
    const acc = VA.bide.acc; VA.bide = null;
    if (!acc || D.hpAtual <= 0) { L.push(`${q}, mas falhou!`); return; }
    const subB = vol(D).subst > 0, rB = danoNoAlvo(D, acc * 2, L, {cat: m.cat}); contarGolpe(D, subB);
    L.push(`${q}: liberou a energia e causou ${rB} de dano em ${D.nome}.${D.hpAtual === 0 ? " " + D.nome + " foi derrotado!" : ""}`);
    VA.acertou = true; VA.falhouUlt = false; return;
  }
  const falha = ef(m, "falhaSe");
  if (falha) {
    const ok = falha.se === "primeiroTurno" ? (VA.t || 0) === 0
      : falha.se === "naoAtacando" ? (ctx.act[ko].tipo === "golpe" && D.mv[ctx.act[ko].idx]?.cat !== "status" && !VD.agiu)
      : falha.se === "alvoPrioridade" ? (ctx.act[ko].tipo === "golpe" && D.mv[ctx.act[ko].idx]?.cat !== "status" && (D.mv[ctx.act[ko].idx]?.prioridade || 0) > 0 && !VD.agiu) // Upper Hand
      : falha.se === "levouFisico" ? VA.levouDano?.cat === "fisico" // Shell Trap
      : falha.se === "repetir" ? metro === 0 // Gigaton Hammer: não pode ser usado duas vezes seguidas
      : !VA.levouDano;
    if (!ok) { L.push(`${q}, mas falhou!`); return; }
  }
  // Protect e parecidos
  const prot = ef(m, "protecao");
  if (prot) {
    const chance = Math.floor(100 / Math.pow(3, VA.prot || 0));
    VA.usouProt = true;
    if (percentil() > chance) { VA.prot = 0; L.push(`${q}, mas falhou!`); return; }
    VA.prot = (VA.prot || 0) + 1;
    if (prot.endure) VA.endure = true; else if (prot.rapido) VA.guardaRapida = true; else { VA.protegido = true; VA.contatoProt = prot.contato || null; }
    L.push(`${q}: ${prot.endure ? "vai resistir" : prot.rapido ? "protege o lado dos golpes de prioridade" : "está protegido"}!`); VA.falhouUlt = false; return;
  }
  const dano = m.cat !== "status";
  const alveja = dano || (m.efeitos || []).some(e => e.alvo === "alvo" || (e.t === "troca" && e.modo === "forcar") || e.t === "danofixo");
  const fut = ef(m, "futuro");
  if (fut) { // Future Sight: o dano vem 2 turnos depois
    const lado = ladoDe(s, ko);
    if (lado.futuro) { L.push(`${q}, mas falhou!`); return; }
    lado.futuro = {n: fut.turnos || 3, tipo: fut.tipo, poder: fut.poder, nome: m.nome, spa: efetivo(A, "spa"), nivel: A.nivel || REGRAS.nivel, de: k, stab: A.tipos.includes(fut.tipo)};
    L.push(`${q}: ${A.nome} previu um ataque!`); return;
  }
  const ctxE = {k, A, D, m, L, sub: false, r: ctx};
  if (alveja) {
    if (VD.guardaRapida && !m.z && (m.prioridade || 0) + bonusPrioridade(A, m) > 0) { L.push(`${q}, mas ${D.nome} se protegeu (Quick Guard)!`); VA.furia = null; return; }
    const inv = VD.invul;
    if (inv && !HITS_INVUL[inv]?.includes(m.id)) { L.push(`${q}, mas ${D.nome} estava fora de alcance!`); VA.furia = null; return; }
    if (VD.protegido && !m.z && !((hA === "unseen-fist" || hA === "piercing-drill") && contatoDe(A, m)) && !["feint", "shadow-force", "phantom-force", "hyperspace-hole", "hyperspace-fury"].includes(m.id)) { // o golpe Z atravessa a proteção (com 25% do dano, mais abaixo)
      L.push(`${q}, mas ${D.nome} se protegeu!`);
      const c = VD.contatoProt;
      if (c && m.cat === "fisico") { // efeitos de contato dos golpes de proteção
        if (c.t === "dano") { perder(A, Math.max(1, Math.floor(A.hp * c.fracao))); L.push(`${A.nome} se machucou ao tocar em ${D.nome}.${A.hpAtual === 0 ? " " + A.nome + " foi derrotado!" : ""}`); }
        else if (c.t === "estagio") mudarEstagio(A, c, L, true);
        else if (c.t === "condicao") condicao(s, k, A, c.condicao, null, L, true);
      }
      VA.furia = null; return;
    }
    if (hab(D) === "queenly-majesty" && !m.z && (m.prioridade || 0) + bonusPrioridade(A, m) > 0) { L.push(`${q}, mas ${D.nome}: Queenly Majesty impede golpes de prioridade!`); VA.furia = null; return; }
    if (terreno(s) === "psiquico" && (m.prioridade || 0) > 0 && aterrado(D)) { L.push(`${q}, mas o Terreno Psíquico protegeu ${D.nome}!`); return; }
    if (PO.has(m.id) && (D.tipos.includes("Grass") || itemId(D) === "safety-goggles")) { L.push(`${q}. Não afeta ${D.nome}.`); return; }
    if (hA === "prankster" && m.cat === "status" && D.tipos.includes("Dark")) { L.push(`${q}, mas não afeta ${D.nome}.`); return; }
    if (dano && tEf === "Ground" && !GRAVIDADE && (VD.levita > 0 || VD.telecinese > 0) && m.id !== "thousand-arrows") { L.push(`${q}, mas ${D.nome} está flutuando!`); VA.furia = null; return; }
    if (dano && tEf === "Ground" && itemId(D) === "air-balloon" && m.id !== "thousand-arrows") { L.push(`${q}, mas ${D.nome} flutua com o Air Balloon!`); VA.furia = null; return; }
    const bloq = imuneHab(hab(D), m, tEf); // Levitate, Flash Fire, Water Absorb, Volt Absorb, Sap Sipper, Soundproof...
    if (bloq) {
      L.push(`${q}, mas ${D.nome} não foi afetado (${D.habilidade.nome})!`);
      if (bloq.acao === "cura") { if (D.hpAtual < D.hp) L.push(`${D.nome} recuperou ${curarHp(D, Math.max(1, Math.floor(D.hp / 4)))} de HP!`); }
      else if (bloq.acao === "estagio") mudarEstagio(D, {stat: bloq.stat, n: bloq.n}, L);
      else if (bloq.acao === "flash") { VD.flash = true; L.push(`${D.nome} ficou mais forte com o fogo!`); }
      VA.furia = null; return;
    }
  }
  if (m.cat === "status" && !m.z && (hab(D) === "magic-bounce" || VD.refletir) && (alveja || (m.efeitos || []).some(e => e.t === "armadilha"))) { // Magic Bounce devolve golpes de status
    L.push(`${q}, mas ${D.nome} refletiu o golpe (Magic Bounce)!`);
    const ctxR = {k: ko, A: D, D: A, m, L, sub: false};
    for (const e of m.efeitos || []) if (!["carga", "falhaSe", "protecao", "futuro", "clima", "terreno", "sala"].includes(e.t) && e.alvo !== "self") aplicarEfeito(s, e, ctxR);
    return;
  }
  const req = ef(m, "requisito"); // golpes que só funcionam em certas condições
  if (req) {
    const ok = {alvoDormindo: D.cond === "sono", alvoComItem: !!D.item, comeuBaga: !!A.comeuBaga, userFogo: A.tipos.includes("Fire"), tiposComuns: A.tipos.some(t => D.tipos.includes(t)),
      alvoEnvenenado: D.cond === "veneno" || D.cond === "veneno-grave", userDormindo: A.cond === "sono", usouTodos: A.mv.every((x, i) => i === idx || (VA.usados || []).includes(i)), temTerreno: !!terreno(s), hpAlto: A.hpAtual > Math.floor(A.hp * (req.fracao || 0.5))}[req.se];
    const porque = {alvoDormindo: "o alvo não está dormindo", alvoComItem: "o alvo não tem item", comeuBaga: "nenhuma baga foi comida", userFogo: "o usuário não é do tipo Fire", tiposComuns: "o alvo não divide tipo com o usuário",
      alvoEnvenenado: "o alvo não está envenenado", userDormindo: "o usuário não está dormindo", usouTodos: "ainda não usou todos os outros golpes", temTerreno: "não há terreno em campo", hpAlto: "HP insuficiente"}[req.se];
    if (!ok) { L.push(`${q}, mas falhou! (${porque})`); VA.furia = null; return; }
  }
  const ac = alveja ? acerto(s, m, A, D) : {ok: true, txt: ""};
  if (!ac.ok) { L.push(`${q} [${ac.txt}]: errou!`); VA.furia = null; return; }
  if (ehSom(m) && itemId(A) === "throat-spray") { gastarItem(A, L); mudarEstagio(A, {stat: "spa", n: 1}, L); }
  for (const e of efs(m, "limpar")) if (e.antes) aplicarEfeito(s, e, ctxE);
  if (!dano) { // ----- golpe de status -----
    L.push(`${q}${ac.txt ? " [" + ac.txt + "]" : ""}.`);
    if (VD.roubar && !m.z && !ctx.chamado && snatchavel(m)) { // Snatch: o adversário rouba o golpe e usa o efeito em si mesmo
      VD.roubar = false; L.push(`${D.nome} roubou ${m.nome}!`);
      const ctxS = {k: ko, A: D, D: A, m, L, sub: false, r: ctx}; for (const e of m.efeitos || []) aplicarEfeito(s, e, ctxS); VA.falhouUlt = false; return;
    }
    for (const e of m.efeitos || []) if (!["carga", "falhaSe", "protecao", "futuro"].includes(e.t)) aplicarEfeito(s, e, ctxE);
    if (ef(m, "explodir")) { A.hpAtual = 0; derrotado(A, L); }
    VA.falhouUlt = false; VA.acertou = true;
    return;
  }
  // ----- golpe de dano -----
  const T = {tipo: tEf, poder: m.poder};
  const cl = climaDe(s, A), te = terreno(s), fis = ef(m, "maiorAtk") ? efetivo(A, "atk") >= efetivo(A, "spa") : m.cat === "fisico"; // Photon Geyser usa o maior entre Atk e Atk Esp
  const dobrar = ef(m, "dobrar");
  if (ef(m, "climaBola") && cl) { T.tipo = climaBola[cl]; T.poder = 100; }
  if (ef(m, "poderPorEstagios")) T.poder = 20 + 20 * Object.values(A.est).filter(x => x > 0).reduce((a, b) => a + b, 0);
  if (ef(m, "poderPorHp")) T.poder = Math.max(1, Math.floor(150 * A.hpAtual / A.hp));
  const rf = ef(m, "poderPorGolpes"); // Rage Fist: 50 + 50 por golpe de dano direto que o usuário levou na batalha, no máximo 6 (350)
  const poderRage = rf ? (rf.base ?? m.poder ?? 50) + (rf.por ?? 50) * Math.min(rf.max ?? 6, A.golpesRecebidos || 0) : null;
  if (rf) T.poder = poderRage;
  let arremesso = null, presente = null, poderesHit = null;
  const pv = ef(m, "poderVar");
  if (pv) T.poder = poderVariavel(pv.f, s, k, A, D);
  if (ef(m, "tipoIv")) T.tipo = tipoPoderOculto(A); // Hidden Power
  if (ef(m, "tipoSecundario")) T.tipo = A.tipos[1] || A.tipos[0]; // Raging Bull: Combat Breed = Fighting, Blaze = Fire, Aqua = Water
  const pt = ef(m, "pulsoTerreno"); // Terrain Pulse: o tipo e o dobro de poder vêm do terreno
  if (pt) { const tt = terreno(s); T.tipo = tt ? TIPO_PULSO[tt] : "Normal"; if (tt && aterrado(A)) T.poder *= 2; }
  if (ef(m, "perseguir") && ctx.act[ko].tipo === "troca") { T.poder *= 2; L.push(`${A.nome} atacou quem estava saindo (Pursuit)!`); }
  const fl = ef(m, "arremessar"); // Fling
  if (fl) { if (!itemId(A)) { L.push(`${q}, mas falhou!`); return; } arremesso = A.item; T.poder = ehBaga(arremesso.id) ? 10 : (FLING_PODER[arremesso.id] ?? 30); }
  const ng = ef(m, "presenteNatural"); // Natural Gift: o tipo vem da baga; o poder é 80
  if (ng) { const b = itemId(A); if (!b || !ehBaga(b)) { L.push(`${q}, mas falhou!`); return; } presente = b; T.tipo = BAGA_TIPO[b] || "Normal"; T.poder = 80; }
  const esc = ef(m, "escalonado"); if (esc) poderesHit = esc.poderes; // Triple Axel, Triple Kick
  const be = ef(m, "golpeEquipe"); // Beat Up: um golpe por Pokémon da equipe em condições, com o poder do ataque-base de cada um
  if (be) { const aliados = J.equipe.filter(q2 => q2 === A || (q2.hpAtual > 0 && !q2.cond)); poderesHit = aliados.map(q2 => Math.floor((q2.base?.atk || 50) / 10) + 5); }
  if (dobrar) {
    const ok = {statusUser: !!A.cond, statusAlvo: !!D.cond, venenoAlvo: D.cond === "veneno" || D.cond === "veneno-grave", hpMetadeAlvo: D.hpAtual <= D.hp / 2,
      levouDano: !!VA.levouDano, agiuAntes: !!VD.agiu, sempre: true, alvoFerido: !!VD.feridoTurno, alvoCond: D.cond === dobrar.cond, chance30: percentil() <= 30,
      alvoNaoAgiu: !VD.agiu, userEstagioNeg: Object.values(A.est).some(v => v < 0), falhouAntes}[dobrar.se];
    if (ok) T.poder *= 2;
  }
  if (T.poder > 0) { // golpes que dependem do terreno
    if (m.id === "expanding-force" && te === "psiquico" && aterrado(A)) T.poder = Math.floor(T.poder * 1.5);
    if (m.id === "misty-explosion" && te === "nevoa" && aterrado(A)) T.poder = Math.floor(T.poder * 1.5);
    if (m.id === "rising-voltage" && te === "eletrico" && aterrado(D)) T.poder *= 2;
    if (tinhaCarga && tEf === "Electric") { T.poder *= 2; L.push(`${A.nome} usou a carga elétrica!`); } // Charge
  }
  let tiposAlvo0 = (hA === "scrappy" || VD.fareja) && ["Normal", "Fighting"].includes(T.tipo) ? D.tipos.filter(t => t !== "Ghost") : D.tipos; // Scrappy acerta o tipo Ghost
  const semVoar = (ef(m, "atingeVoador") && T.tipo === "Ground") || (deltaAtivo(s) && ["Electric", "Ice", "Rock"].includes(T.tipo)) || (GRAVIDADE && T.tipo === "Ground"); // Gravity: o tipo Flying perde a imunidade ao Ground // Thousand Arrows; Delta Stream tira as fraquezas do Flying
  const tiposAlvo = semVoar ? tiposAlvo0.filter(t => t !== "Flying") : tiposAlvo0; // Thousand Arrows acerta quem voa
  const secundario = (m.efeitos || []).some(efeitoSecundario), sheer = hA === "sheer-force" && secundario;
  if (T.poder > 0) T.poder = Math.floor(T.poder * poderMult(A, m, T, {clima: cl, contato: contatoDe(A, m), aura: auras(s), recuo: !!ef(m, "recuo"), sheer, ate: tEf !== m.tipo && hA !== "liquid-voice", flash: VA.flash, depois: !!VD.agiu}));
  const extraTipo = ef(m, "tipoExtra"), mtExtra = extraTipo ? tiposAlvo.reduce((a, t) => a * multTipo(extraTipo.tipo, t), 1) : 1; // Flying Press: também é do tipo Flying
  const mtAgua = ef(m, "gelaAgua") ? Math.pow(4, tiposAlvo.filter(t => t === "Water").length) : 1; // Freeze-Dry: super efetivo contra Water
  const mt0 = tiposAlvo.reduce((a, t) => a * multTipo(T.tipo, t), 1) * mtExtra * mtAgua;
  const imune = mt0 === 0;
  const fixo = ef(m, "danofixo");
  if (hab(D) === "wonder-guard" && !imune && mt0 <= 1) { L.push(`${q}${ac.txt ? " [" + ac.txt + "]" : ""}: ${D.nome} não foi afetado (Wonder Guard)!`); VA.furia = null; return; }
  const textoEf = mult => mult === 0 ? " Não afeta o alvo." : mult > 1 ? " Super efetivo!" : mult < 1 ? " Pouco efetivo." : "";
  let total = 0, golpes = 0, linhaDados = [], criticos = 0, mult_ = 1;
  let escudoUsado = false;
  if (fixo) {
    if (fixo.ohko && hab(D) === "sturdy") { L.push(`${q}: ${D.nome} não é afetado (Sturdy)!`); VA.furia = null; return; }
    let valor = null;
    if (imune && !fixo.contra) { L.push(`${q}${ac.txt ? " [" + ac.txt + "]" : ""}: não afeta ${D.nome}.`); VA.furia = null; return; }
    if (fixo.valor) valor = fixo.valor;
    else if (fixo.nivel) valor = A.nivel || REGRAS.nivel;
    else if (fixo.metade) valor = Math.max(1, Math.floor(D.hpAtual / 2));
    else if (fixo.ohko) valor = D.hpAtual;
    else if (fixo.emparelhar) valor = D.hpAtual > A.hpAtual ? D.hpAtual - A.hpAtual : null;
    else if (fixo.psywave) valor = Math.max(1, Math.floor((A.nivel || REGRAS.nivel) * (50 + Math.floor(Math.random() * 101)) / 100)); // Psywave: de 50% a 150% do nível
    else if (fixo.userHp) valor = A.hpAtual;
    else if (fixo.contra) {
      const lv = VA.levouDano;
      if (lv && (fixo.contra === "qualquer" || lv.cat === fixo.contra)) valor = Math.max(1, Math.floor(lv.dano * fixo.mult));
    }
    if (valor == null) { L.push(`${q}, mas falhou!`); return; }
    const tinhaSubF = vol(D).subst > 0;
    total = danoNoAlvo(D, valor, L, {cat: m.cat}); golpes = 1; contarGolpe(D, tinhaSubF);
    L.push(`${q}${ac.txt ? " [" + ac.txt + "]" : ""}: ${fixo.ohko ? "nocaute de um golpe só!" : total + " de dano fixo"} em ${D.nome}.${D.hpAtual === 0 ? " " + D.nome + " foi derrotado!" : ""}`);
  } else {
    const multi = ef(m, "multi"), parental = hA === "parental-bond" && !multi && !m.z && !(m.efeitos || []).some(e => ["carga", "recarga", "furia", "explodir"].includes(e.t)) && !VA.carga, n_ = poderesHit ? poderesHit.length : multi ? quantosGolpes(multi, itemId(A) === "loaded-dice", hA === "skill-link") : parental ? 2 : 1; // Parental Bond: o segundo golpe tem 25% do dano
    const estC = (ef(m, "crit")?.n || 0) + (VA.foco ? 2 : 0) + (["scope-lens", "razor-claw"].includes(itemId(A)) ? 1 : 0) + (hA === "super-luck" ? 1 : 0);
    const critMin = estC >= 3 ? 3 : estC === 2 ? 4 : estC === 1 ? 5 : 6;
    const critSempre = !!ef(m, "critSempre") || !!VA.laser || (hA === "merciless" && (D.cond === "veneno" || D.cond === "veneno-grave")); // Merciless: crítico contra envenenado
    const lado = ladoDe(s, ko), semCrit = ["shell-armor", "battle-armor"].includes(hab(D)), mtAlvo = mt0;
    const ign = !!ef(m, "ignoraEst"); // Chip Away, Sacred Sword, Darkest Lariat: ignoram as mudanças de atributo do alvo
    const poderHit = i => poderesHit ? Math.max(1, Math.floor(T.poder * poderesHit[i] / (m.poder || 1))) : T.poder; // golpes com poder diferente a cada acerto
    for (let i = 0; i < n_ && D.hpAtual > 0; i++) {
      if (esc && i > 0 && !acerto(s, m, A, D).ok) { L.push(`${A.nome} errou o golpe ${i + 1}!`); break; } // Triple Axel/Kick: cada golpe confere a precisão
      const gema = GEMA_TIPO[itemId(A)] === T.tipo && !m.z ? 1.3 : 1; // gema: só no primeiro golpe, some depois
      const tipoBaga = BAGA_TIPO[itemId(D)], bagaRes = tipoBaga && tipoBaga === T.tipo && (tipoBaga === "Normal" || mt0 > 1) && habId(A) !== "unnerve" ? (habId(D) === "ripen" ? 0.25 : 0.5) : 1;
      const d1 = d6(), d2 = d6(), crit = !semCrit && (critSempre || (d1 >= critMin && d2 >= critMin));
      const kaBase = ef(m, "usaDef") ? "def" : fis ? "atk" : "spa", kd0 = ef(m, "defFis") || fis || ef(m, "usaDef") ? "def" : "spd", kd = s.campo?.quarto?.t === "wonder" ? (kd0 === "def" ? "spd" : "def") : kd0; // Wonder Room troca Def e DefEsp de lugar
      const fonte = ef(m, "atkAlvo") ? D : A, kaFonte = ef(m, "atkAlvo") ? "atk" : kaBase;
      let def = efetivo(D, kd, ign || hA === "unaware" ? 0 : crit ? Math.min(0, est(D, kd)) : est(D, kd));
      if (cl === "areia" && D.tipos.includes("Rock") && kd === "spd") def = Math.floor(def * 1.5);
      if (cl === "neve" && D.tipos.includes("Ice") && kd === "def") def = Math.floor(def * 1.5);
      def = Math.floor(def * msd(s, D, kd) * (kd === "def" ? ruina(s, D) : 1));
      let modClima = 1;
      if (cl === "chuva") modClima *= T.tipo === "Water" ? 1.5 : T.tipo === "Fire" ? 0.5 : 1;
      if (cl === "sol") modClima *= T.tipo === "Fire" ? 1.5 : T.tipo === "Water" ? 0.5 : 1;
      if (["solar-beam", "solar-blade"].includes(m.id) && ["chuva", "areia", "granizo", "neve"].includes(cl)) modClima *= 0.5;
      if (s.campo?.esporte?.agua > 0 && T.tipo === "Fire") modClima *= 1 / 3; // Water Sport
      if (s.campo?.esporte?.lama > 0 && T.tipo === "Electric") modClima *= 1 / 3; // Mud Sport
      if (te === "eletrico" && T.tipo === "Electric" && aterrado(A)) modClima *= 1.3;
      if (te === "grama" && T.tipo === "Grass" && aterrado(A)) modClima *= 1.3;
      if (te === "psiquico" && T.tipo === "Psychic" && aterrado(A)) modClima *= 1.3;
      if (te === "nevoa" && T.tipo === "Dragon" && aterrado(D)) modClima *= 0.5;
      if (te === "grama" && ["earthquake", "bulldoze", "magnitude"].includes(m.id) && aterrado(D)) modClima *= 0.5;
      const modTela = habId(A) === "infiltrator" ? 1 : (lado.veu > 0 || (fis ? lado.reflect : lado.luz) > 0) ? 0.5 : 1;
      const escudo = D.escudoNeutro && mtAlvo <= 1 ? D.escudoNeutro : 1; // chefe de raid: golpe que não é super efetivo causa menos dano
      if (escudo < 1) escudoUsado = true;
      const modFinal = (A.cond === "queimadura" && fis && !(dobrar?.ignoraQueimadura) && hA !== "guts" ? 0.5 : 1) * (m.z && VD.protegido ? 0.25 : 1)
        * danoFinalMult({A, D, hD: hab(D), m, tipo: T.tipo, mult: mtAlvo, fis, stab: A.tipos.includes(T.tipo)}) * danoItemMult({A, m, tipo: T.tipo, mult: mtAlvo, fis, metro}) * gema * bagaRes * escudo * (VD.glaive ? 2 : 1) * (hA === "supreme-overlord" ? 1 + 0.1 * Math.min(5, J.equipe.filter(q => q.hpAtual <= 0).length) : 1) * (hA === "sniper" && crit ? 1.5 : 1) * (parental && i === 1 ? 0.25 : 1) * (hA === "piercing-drill" && VD.protegido ? 0.25 : 1) * (ef(m, "superBonus") && mtAlvo > 1 ? 4 / 3 : 1) * mtExtra * mtAgua;
      const estA = hab(D) === "unaware" && fonte === A ? 0 : est(fonte, kaFonte); // Unaware do alvo ignora os aumentos de quem ataca
      const R = calcularDano({nivel: A.nivel || REGRAS.nivel, poder: poderHit(i),
        atk: Math.floor(efetivo(fonte, kaFonte, crit ? Math.max(0, estA) : estA) * msd(s, fonte, kaFonte)), def,
        stab: A.tipos.includes(T.tipo), tipoGolpe: T.tipo, tiposDef: tiposAlvo, dados: [d1, d2], critMin: semCrit ? 99 : critMin, critForcado: critSempre && !semCrit, modClima, modTela, modFinal});
      mult_ = R.mult;
      if (R.mult === 0) { if (i === 0) { L.push(`${q}${ac.txt ? " [" + ac.txt + "]" : ""}: não afeta ${D.nome}.`); VA.furia = null; return; } break; }
      let dm = R.dano;
      if (hab(D) === "disguise" && !D.disfarceUsado && R.mult > 0) { D.disfarceUsado = true; dm = 0; L.push(`O disfarce de ${D.nome} absorveu o golpe!`); perder(D, Math.max(1, Math.floor(D.hp / 8))); }
      const tinhaSub = vol(D).subst > 0;
      total += dm > 0 ? danoNoAlvo(D, dm, L, {cat: m.cat, ignoraSub: false, deixa1: !!ef(m, "deixa1")}) : 0; golpes++; contarGolpe(D, tinhaSub);
      if (gema > 1) gastarItem(A, L, `${A.nome} gastou ${A.item.nome}: o golpe ficou mais forte!`);
      if (bagaRes < 1 && R.mult > 0) gastarItem(D, L, `${D.item.nome} de ${D.nome} enfraqueceu o golpe!`);
      if (R.crit) criticos++;
      linhaDados.push(`${d1}+${d2}${R.crit ? " crítico!" : ""}`);
    }
    const extra = (A.cond === "queimadura" && fis && !dobrar?.ignoraQueimadura && hA !== "guts" ? " (queimado: dano pela metade)" : "") + (multi || poderesHit ? ` (${golpes} golpe${golpes > 1 ? "s" : ""})` : "") + (rf ? ` (poder ${poderRage})` : "") + (escudoUsado ? " (escudo do chefe reduziu o dano)" : "");
    L.push(`${q} [dados ${linhaDados.join("; ")}${ac.txt ? "; " + ac.txt : ""}]: ${total} de dano em ${D.nome}.${extra}${textoEf(mult_)}${D.hpAtual === 0 ? " " + D.nome + " foi derrotado!" : ""}`);
  }
  // consequências do golpe de dano
  const dr = ef(m, "dreno"), rc = ef(m, "recuo");
  if (dr && total > 0) {
    const quanto = Math.max(1, Math.floor(total * dr.fracao * (itemId(A) === "big-root" ? 1.3 : 1)));
    if (hab(D) === "liquid-ooze") { const r = perder(A, quanto); L.push(`${A.nome} sugou o lodo líquido de ${D.nome} e perdeu ${r} de HP!${A.hpAtual === 0 ? " " + A.nome + " foi derrotado!" : ""}`); }
    else { const c = curarHp(A, quanto); if (c) L.push(`${A.nome} drenou ${c} de HP.`); }
  }
  if (rc && (rc.base === "hp" || total > 0) && !["rock-head", "magic-guard"].includes(hA)) {
    const r = Math.max(1, Math.floor(rc.base === "hp" ? A.hp * rc.fracao : total * rc.fracao));
    perder(A, r); L.push(`${A.nome} sofreu ${r} de dano de recuo.${A.hpAtual === 0 ? " " + A.nome + " foi derrotado!" : ""}`);
  }
  if (itemId(A) === "life-orb" && total > 0 && !sheer && !fixo && habId(A) !== "magic-guard" && A.hpAtual > 0) { perder(A, Math.max(1, Math.floor(A.hp / 10))); L.push(`${A.nome} perdeu HP por causa da Life Orb.${A.hpAtual === 0 ? " " + A.nome + " foi derrotado!" : ""}`); }
  if (total > 0) aposAtingir(s, k, A, D, m, T, total, criticos, fis, L, mt0);
  if (golpes > 0) { VA.acertou = true; VA.falhouUlt = false; if (VA.laser) VA.laser = false; }
  if (arremesso) { // Fling: o item é jogado e o efeito vai para o alvo
    A.item = null; A.itemUsado = arremesso.id; L.push(`${A.nome} arremessou ${arremesso.nome}!`);
    if (total > 0 && D.hpAtual > 0 && !vol(D).subst) { const id = arremesso.id;
      if (id === "flame-orb") condicao(s, ko, D, "queimadura", m, L); else if (id === "toxic-orb") condicao(s, ko, D, "veneno-grave", m, L); else if (id === "light-ball") condicao(s, ko, D, "paralisia", m, L);
      else if (["kings-rock", "razor-fang"].includes(id) && !VD.agiu) VD.recuar = true; else if (ehBaga(id)) efeitoBaga(D, id, L); }
  }
  if (presente) { A.item = null; A.itemUsado = presente; } // Natural Gift gasta a baga
  const ro = ef(m, "rolo"); // Rollout, Ice Ball: 5 turnos seguidos, o poder dobra a cada acerto
  if (ro) { const n0 = VA.rolo?.n || 0; if (VA.acertou && n0 + 1 < 5) VA.rolo = {idx, n: n0 + 1}; else VA.rolo = null; }
  const al = ef(m, "alarido"); // Uproar: 3 turnos seguidos; ninguém dorme enquanto durar
  if (al) {
    if (!VA.alarido) VA.alarido = {idx, n: 2}; else { VA.alarido.n--; if (VA.alarido.n <= 0) { VA.alarido = null; L.push(`${A.nome} se acalmou.`); } }
    for (const Q of [A, D]) if (Q.cond === "sono") { Q.cond = null; Q.sonoRest = 0; L.push(`${Q.nome} acordou com o barulho!`); }
  }
  if (m.id === "fury-cutter") VA.cortador = golpes > 0 ? (VA.cortador || 0) + 1 : 0;
  if (total > 0 && ["kings-rock", "razor-fang"].includes(itemId(A)) && D.hpAtual > 0 && !VD.agiu && !VD.recuar && hab(D) !== "inner-focus" && hab(D) !== "shield-dust" && itemId(D) !== "covert-cloak" && percentil() <= 10) VD.recuar = true;
  if (total > 0 && hA === "stench" && D.hpAtual > 0 && !VD.agiu && !VD.recuar && !(m.efeitos || []).some(e => e.t === "recuar") && !(["inner-focus", "shield-dust"].includes(hab(D))) && percentil() <= 10) VD.recuar = true; // Stench: 10% de recuo
  if (ef(m, "recarga")) VA.recarga = true;
  const fu = ef(m, "furia");
  if (fu) {
    if (!VA.furia) VA.furia = {idx, n: (percentil() <= 50 ? 2 : 3) - 1};
    else { VA.furia.n--; if (VA.furia.n <= 0) { VA.furia = null; if (!A.conf) { A.conf = 2 + Math.floor(Math.random() * 4); L.push(`${A.nome} ficou confuso de cansaço!`); } } }
  }
  ctxE.sub = vol(D).subst > 0; // o substituto ainda está de pé: sem efeitos secundários no alvo
  for (const e of m.efeitos || []) if (!TRATADOS_NO_DANO.has(e.t) && !e.antes && !(sheer && efeitoSecundario(e))) aplicarEfeito(s, e, ctxE);
  if (ef(m, "explodir") && A.hpAtual > 0) { A.hpAtual = 0; derrotado(A, L); }
  if (D.hpAtual === 0 && VD.destino && A.hpAtual > 0) { A.hpAtual = 0; L.push(`${A.nome} foi levado junto pelo laço do destino!`); }
}

// ----- itens no fim da rodada e gatilhos (bagas, ervas, Eject Pack) -----
function itemFim(s, k, P, L) {
  const i = itemId(P); if (!i || P.hpAtual <= 0) return;
  const cura = f => { if (P.hpAtual < P.hp) L.push(`${P.nome} recuperou ${curarHp(P, Math.max(1, Math.floor(P.hp * f)))} de HP (${P.item.nome}).`); };
  if (i === "leftovers") cura(1 / 16);
  if (i === "black-sludge") { if (P.tipos.includes("Poison")) cura(1 / 16); else if (habId(P) !== "magic-guard") { const r = perder(P, Math.max(1, Math.floor(P.hp / 8))); L.push(`${P.nome} sofreu ${r} de dano da Black Sludge.${P.hpAtual === 0 ? " " + P.nome + " foi derrotado!" : ""}`); } }
  if (i === "flame-orb" && !P.cond) condicao(s, k, P, "queimadura", null, L, true);
  if (i === "toxic-orb" && !P.cond) condicao(s, k, P, "veneno-grave", null, L, true);
}
// Cud Chew: repete o efeito da baga sem esperar o gatilho de HP (o efeito só vale se ainda servir: cura com HP cheio não faz nada)
function comerDeNovo(P, id, L) { L.push(`${P.nome}: Cud Chew! Mastigou ${itemPorId(id)?.nome || id} de novo.`); efeitoBaga(P, id, L); }
function efeitoBaga(P, id, L) { // o efeito da baga, sem esperar o gatilho de HP (Cud Chew, Pluck, Bug Bite, Fling)
  const V = vol(P), dobro = habId(P) === "ripen" ? 2 : 1, {BAGA_BAIXO, BAGA_ESTAGIO, CURA_COND} = BAGA_ESPERA;
  const tira = () => { P.cond = null; P.tox = 1; P.sonoRest = 0; };
  if (id === "sitrus-berry") L.push(`${P.nome} recuperou ${curarHp(P, Math.floor(P.hp / 4) * dobro)} de HP.`);
  else if (id === "oran-berry") L.push(`${P.nome} recuperou ${curarHp(P, 10 * dobro)} de HP.`);
  else if (BAGA_BAIXO.includes(id)) L.push(`${P.nome} recuperou ${curarHp(P, Math.floor(P.hp / 3) * dobro)} de HP.`);
  else if (BAGA_ESTAGIO[id]) mudarEstagio(P, {stat: BAGA_ESTAGIO[id], n: dobro}, L);
  else if (id === "lansat-berry") { V.foco = true; L.push(`${P.nome} ficou mais propenso a críticos!`); }
  else if (id === "starf-berry") { const livres = ["atk", "def", "spa", "spd", "spe"].filter(x => est(P, x) < 6); if (livres.length) mudarEstagio(P, {stat: livres[Math.floor(Math.random() * livres.length)], n: 2 * dobro}, L); }
  else if (id === "micle-berry") V.micle = true;
  else if (id === "custap-berry") { V.custap = true; L.push(`${P.nome} vai agir primeiro na próxima rodada!`); }
  else if (id === "lum-berry") { if (P.cond || P.conf > 0) { tira(); P.conf = 0; L.push(`${P.nome} ficou curado.`); } }
  else if (CURA_COND[id]?.includes(P.cond)) { tira(); L.push(`${P.nome} ficou curado.`); }
  else if (id === "persim-berry") { if (P.conf > 0) { P.conf = 0; L.push(`${P.nome} saiu da confusão.`); } }
}
function verificarItens(s, L) {
  const mortos = ["1", "2"].reduce((a, kk) => a + s.j[kk].equipe.filter(q => q.hpAtual <= 0).length, 0);
  for (const kk of ["1", "2"]) { const Q = ativoDe(s.j[kk]); if (Q && Q.hpAtual > 0 && habId(Q) === "soul-heart") { if (Q.sh == null) Q.sh = mortos; for (; Q.sh < mortos; Q.sh++) { L.push(`${Q.nome}: Soul Heart!`); mudarEstagio(Q, {stat: "spa", n: 1}, L); } } }
  for (const k of ["1", "2"]) {
    const J = s.j[k], P = ativoDe(J); if (!P || P.hpAtual <= 0 || !P.item) continue;
    const i = itemId(P); if (!i) continue;
    const V = vol(P), O = ativoDe(s.j[adv(k)]), baga = ehBaga(i);
    if (baga && O?.hpAtual > 0 && habId(O) === "unnerve") continue; // Unnerve: o adversário não come bagas
    const dobro = habId(P) === "ripen" ? 2 : 1, lim = habId(P) === "gluttony" ? 0.5 : 0.25, f = P.hpAtual / P.hp, {BAGA_BAIXO, BAGA_ESTAGIO, CURA_COND} = BAGA_ESPERA;
    const tira = () => { P.cond = null; P.tox = 1; P.sonoRest = 0; };
    if (i === "sitrus-berry" && f <= 0.5) { gastarItem(P, L); L.push(`${P.nome} recuperou ${curarHp(P, Math.floor(P.hp / 4) * dobro)} de HP.`); }
    else if (i === "oran-berry" && f <= 0.5) { gastarItem(P, L); L.push(`${P.nome} recuperou ${curarHp(P, 10 * dobro)} de HP.`); }
    else if (BAGA_BAIXO.includes(i) && f <= lim) { gastarItem(P, L); L.push(`${P.nome} recuperou ${curarHp(P, Math.floor(P.hp / 3) * dobro)} de HP.`); }
    else if (BAGA_ESTAGIO[i] && f <= lim) { const stat = BAGA_ESTAGIO[i]; gastarItem(P, L); mudarEstagio(P, {stat, n: dobro}, L); }
    else if (i === "lansat-berry" && f <= lim) { gastarItem(P, L); V.foco = true; L.push(`${P.nome} ficou mais propenso a críticos!`); }
    else if (i === "starf-berry" && f <= lim) { const livres = ["atk", "def", "spa", "spd", "spe"].filter(x => est(P, x) < 6); gastarItem(P, L); if (livres.length) mudarEstagio(P, {stat: livres[Math.floor(Math.random() * livres.length)], n: 2 * dobro}, L); }
    else if (i === "micle-berry" && f <= lim) { gastarItem(P, L); V.micle = true; }
    else if (i === "custap-berry" && f <= lim) { gastarItem(P, L); V.custap = true; L.push(`${P.nome} vai agir primeiro na próxima rodada!`); }
    else if (i === "lum-berry" && (P.cond || P.conf > 0)) { gastarItem(P, L); tira(); P.conf = 0; L.push(`${P.nome} ficou curado.`); }
    else if (CURA_COND[i]?.includes(P.cond)) { gastarItem(P, L); tira(); L.push(`${P.nome} ficou curado.`); }
    else if (i === "persim-berry" && P.conf > 0) { gastarItem(P, L); P.conf = 0; L.push(`${P.nome} saiu da confusão.`); }
    else if (i === "white-herb" && Object.values(P.est).some(v => v < 0)) { gastarItem(P, L); for (const x of Object.keys(P.est)) if (P.est[x] < 0) P.est[x] = 0; L.push(`Os atributos de ${P.nome} voltaram ao normal.`); }
    else if (i === "mental-herb" && (V.provocar > 0 || V.encore || V.disable || V.tormento)) { gastarItem(P, L); V.provocar = 0; delete V.encore; delete V.disable; V.tormento = false; L.push(`${P.nome} se livrou dos efeitos mentais.`); }
    if (V.ejetar) { V.ejetar = false; if (itemId(P) === "eject-pack" && vivos(J).some(x => x !== J.ativo) && !J.pivo) { gastarItem(P, L); J.pivo = true; L.push(`${P.nome} vai voltar! O Jogador ${k} escolherá o próximo Pokémon.`); } }
  }
}
// Harvest repõe a baga comida (sempre no sol, senão 50%); roda depois das bagas do fim da rodada
function colher(s, L) {
  for (const k of ["1", "2"]) {
    const P = ativoDe(s.j[k]); if (!P || P.hpAtual <= 0 || habId(P) !== "harvest" || P.item || !P.itemUsado || !ehBaga(P.itemUsado)) continue;
    if (clima(s) === "sol" || percentil() <= 50) { const it = itemPorId(P.itemUsado); P.item = {id: it.id, nome: it.nome}; P.itemUsado = null; L.push(`${P.nome}: Harvest! Colheu ${it.nome} de novo.`); }
  }
}
// ----- fim da rodada: habilidades -----
function habFim(P, h, cl, L) {
  if (P.hpAtual <= 0 || !h) return;
  if (P.mastiga) { if (h !== "cud-chew") delete P.mastiga; else if (--P.mastiga.n <= 0) { const id = P.mastiga.id; delete P.mastiga; comerDeNovo(P, id, L); } }
  const cura = f => { if (P.hpAtual < P.hp) L.push(`${P.nome} recuperou ${curarHp(P, Math.max(1, Math.floor(P.hp * f)))} de HP (${P.habilidade.nome}).`); };
  const dano = f => { const r = perder(P, Math.max(1, Math.floor(P.hp * f))); L.push(`${P.nome} sofreu ${r} de dano (${P.habilidade.nome}).${P.hpAtual === 0 ? " " + P.nome + " foi derrotado!" : ""}`); };
  const limpar = () => { P.cond = null; P.tox = 1; P.sonoRest = 0; L.push(`${P.nome} curou sua condição (${P.habilidade.nome})!`); };
  if (h === "moody") { const ss = ["atk", "def", "spa", "spd", "spe", "prec", "eva"], su = ss.filter(x => est(P, x) < 6), a = su[Math.floor(Math.random() * su.length)]; L.push(`${P.nome}: Moody!`); if (a) mudarEstagio(P, {stat: a, n: 2}, L); const sd = ss.filter(x => x !== a && est(P, x) > -6), b = sd[Math.floor(Math.random() * sd.length)]; if (b) mudarEstagio(P, {stat: b, n: -1}, L); }
  if (h === "speed-boost") { L.push(`${P.nome}: Speed Boost!`); mudarEstagio(P, {stat: "spe", n: 1}, L); }
  if (h === "ice-body" && (cl === "granizo" || cl === "neve")) cura(1 / 16);
  if (h === "rain-dish" && cl === "chuva") cura(1 / 16);
  if (h === "dry-skin") { if (cl === "chuva") cura(1 / 8); else if (cl === "sol") dano(1 / 8); }
  if (h === "solar-power" && cl === "sol") dano(1 / 8);
  if (P.hpAtual > 0 && P.cond && ((h === "hydration" && cl === "chuva") || (h === "shed-skin" && percentil() <= 33))) limpar();
}
// ----- fim da rodada -----
function residuo(s, ordem, L) {
  const cl = clima(s), te = terreno(s);
  for (const k of ordem) {
    const P = ativoDe(s.j[k]);
    if (P.hpAtual <= 0) continue;
    const V = vol(P), n = quem(P, k), lado = ladoDe(s, k), h = habId(P);
    const sofrer = (d, de) => { if (h === "magic-guard") return; const r = perder(P, Math.max(1, d)); L.push(`${n} sofreu ${r} de dano ${de}.${P.hpAtual === 0 ? " " + P.nome + " foi derrotado!" : ""}`); };
    if (cl === "areia" && !P.tipos.some(t => ["Rock", "Ground", "Steel"].includes(t)) && !["overcoat", "sand-veil", "sand-rush", "sand-force"].includes(h) && itemId(P) !== "safety-goggles") sofrer(Math.floor(P.hp / 16), "da tempestade de areia");
    if (cl === "granizo" && P.hpAtual > 0 && !P.tipos.includes("Ice") && !["overcoat", "snow-cloak", "ice-body", "slush-rush"].includes(h) && itemId(P) !== "safety-goggles") sofrer(Math.floor(P.hp / 16), "do granizo");
    formaPorHp(P, L, "fim"); habFim(P, h, cl, L); itemFim(s, k, P, L);
    if (P.hpAtual > 0 && te === "grama" && aterrado(P) && P.hpAtual < P.hp) L.push(`${P.nome} recuperou ${curarHp(P, Math.floor(P.hp / 16))} de HP com o Terreno de Grama.`);
    if (P.hpAtual > 0 && lado.desejo) { lado.desejo.n--; if (lado.desejo.n <= 0) { L.push(`O desejo se realizou: ${P.nome} recuperou ${curarHp(P, lado.desejo.hp)} de HP.`); lado.desejo = null; } }
    if (P.hpAtual > 0 && V.semente) {
      const O = ativoDe(s.j[adv(k)]), r = perder(P, Math.max(1, Math.floor(P.hp / 8)));
      if (O.hpAtual > 0) { if (hab(P) === "liquid-ooze") { perder(O, r); L.push(`${O.nome} sugou lodo líquido e perdeu ${r} de HP!`); } else curarHp(O, r); }
      L.push(`${n} teve ${r} de HP drenado pela semente.${P.hpAtual === 0 ? " " + P.nome + " foi derrotado!" : ""}`);
    }
    if (P.hpAtual > 0 && (V.aquaring || V.enraizado) && P.hpAtual < P.hp) L.push(`${P.nome} recuperou ${curarHp(P, Math.max(1, Math.floor(P.hp / 16)))} de HP com as raízes ou o anel de água.`);
    if (P.hpAtual > 0) {
      if (h === "poison-heal" && (P.cond === "veneno" || P.cond === "veneno-grave")) { if (P.hpAtual < P.hp) L.push(`${P.nome} recuperou ${curarHp(P, Math.max(1, Math.floor(P.hp / 8)))} de HP (Poison Heal).`); }
      else if (P.cond === "queimadura") sofrer(Math.floor(P.hp / 16), "da queimadura");
      else if (P.cond === "veneno") sofrer(Math.floor(P.hp / 8), "do veneno");
      else if (P.cond === "veneno-grave") { const d = Math.max(1, Math.floor(P.hp * P.tox / 16)); P.tox = Math.min(15, P.tox + 1); sofrer(d, "do veneno grave"); }
    }
    if (P.hpAtual > 0 && V.pesadelo) { if (P.cond === "sono") sofrer(Math.floor(P.hp / 4), "do pesadelo"); else V.pesadelo = false; }
    if (P.hpAtual > 0 && P.cond === "sono" && habId(ativoDe(s.j[adv(k)])) === "bad-dreams" && ativoDe(s.j[adv(k)]).hpAtual > 0 && hab(P) !== "magic-guard") sofrer(Math.floor(P.hp / 8), "do Bad Dreams");
    if (P.hpAtual > 0 && V.salgado) sofrer(Math.floor(P.hp / (P.tipos.some(t => t === "Water" || t === "Steel") ? 4 : 8)), "do sal");
    if (P.hpAtual > 0 && V.maldicao) sofrer(Math.floor(P.hp / 4), "da maldição");
    if (P.hpAtual > 0 && V.preso > 0) { sofrer(Math.floor(P.hp / (V.presoPor && itemId(ativoDe(s.j[V.presoPor])) === "binding-band" ? 6 : 8)), "do aprisionamento"); V.preso--; if (V.preso <= 0) { delete V.presoPor; L.push(`${P.nome} se libertou!`); } }
    if (P.hpAtual > 0 && V.bocejo > 0) { V.bocejo--; if (V.bocejo === 0) { if (!P.cond) condicao(s, k, P, "sono", null, L); } }
    if (P.hpAtual > 0 && V.perish > 0) { V.perish--; if (V.perish === 0) { P.hpAtual = 0; L.push(`${n} caiu pela canção da perdição. ${P.nome} foi derrotado!`); } else L.push(`${n}: canção da perdição, ${V.perish}.`); }
  }
  // dano atrasado (Future Sight)
  for (const k of ordem) {
    const lado = ladoDe(s, k); if (!lado.futuro) continue;
    lado.futuro.n--;
    if (lado.futuro.n > 0) continue;
    const f = lado.futuro, P = ativoDe(s.j[k]); lado.futuro = null;
    if (P.hpAtual <= 0) continue;
    const R = calcularDano({nivel: f.nivel, poder: f.poder, atk: f.spa, def: efetivo(P, "spd"), stab: f.stab, tipoGolpe: f.tipo, tiposDef: P.tipos, dados: [d6(), d6()]});
    const r = R.mult === 0 ? 0 : perder(P, R.dano);
    L.push(R.mult === 0 ? `${f.nome} não afeta ${P.nome}.` : `${f.nome} atingiu ${quem(P, k)}: ${r} de dano.${P.hpAtual === 0 ? " " + P.nome + " foi derrotado!" : ""}`);
  }
}
const FIM = {chuva: "A chuva parou.", sol: "O sol voltou ao normal.", areia: "A tempestade de areia acabou.", granizo: "O granizo parou.", neve: "A neve parou.",
  eletrico: "O Terreno Elétrico sumiu.", grama: "O Terreno de Grama sumiu.", nevoa: "O Terreno de Névoa sumiu.", psiquico: "O Terreno Psíquico sumiu."};
function contadores(s, L) {
  const c = campoDe(s);
  for (const x of ["clima", "terreno"]) if (c[x]) { c[x].n--; if (c[x].n <= 0) { L.push(FIM[c[x].t]); c[x] = null; } }
  if (c.sala > 0) { c.sala--; if (c.sala === 0) L.push("A dimensão voltou ao normal."); }
  if (c.gravidade > 0) { c.gravidade--; if (c.gravidade === 0) { GRAVIDADE = false; L.push("A gravidade voltou ao normal."); } }
  if (c.quarto) { c.quarto.n--; if (c.quarto.n <= 0) { L.push(c.quarto.t === "magic" ? "Magic Room acabou: os itens voltaram a funcionar." : "Wonder Room acabou."); if (c.quarto.t === "magic") itemCtx.sala = false; c.quarto = null; } }
  if (c.esporte) for (const x of ["agua", "lama"]) if (c.esporte[x] > 0) { c.esporte[x]--; if (!c.esporte[x]) L.push(x === "agua" ? "O Water Sport acabou." : "O Mud Sport acabou."); }
  mimetismo(s, L); // o terreno pode ter acabado
  for (const k of ["1", "2"]) {
    const lado = ladoDe(s, k), P = ativoDe(s.j[k]), V = vol(P);
    for (const t of Object.keys(NOME_TELA)) if (lado[t] > 0) { lado[t]--; if (lado[t] === 0) L.push(`${NOME_TELA[t]} do Jogador ${k} acabou.`); }
    if (V.provocar > 0) { V.provocar--; if (!V.provocar) L.push(`${P.nome} não está mais provocado.`); }
    if (V.encore) { V.encore.n--; if (V.encore.n <= 0) delete V.encore; }
    if (V.disable) { V.disable.n--; if (V.disable.n <= 0) delete V.disable; }
    for (const [x, fim] of [["telecinese", "não está mais flutuando"], ["levita", "o magnetismo acabou"], ["embargo", "pode usar itens de novo"], ["curaBloq", "pode se curar de novo"], ["silencio", "pode usar golpes sonoros de novo"]]) if (V[x] > 0) { V[x]--; if (V[x] === 0) L.push(`${P.nome} ${fim}.`); }
    Object.assign(V, {guardaRapida: false, refletir: false, roubar: false, recuar: false, protegido: false, endure: false, agiu: false, levouDano: null, feridoTurno: false, contatoProt: null});
    if (!V.usouProt) V.prot = 0;
    V.usouProt = false; V.t = (V.t || 0) + 1;
    if (P.hpAtual <= 0) s.j[k].pivo = false;
  }
}

// decide o que cada jogador faz de fato (golpes forçados: recarga, golpe de 2 turnos, fúria, Encore; troca impedida)
function decidir(s, k, esc, L) {
  const A = ativoDe(s.j[k]), V = vol(A);
  if (esc.tipo === "pocao" || esc.tipo === "reviver") return {tipo: esc.tipo, idx: esc.idx}; // item: acontece antes dos golpes
  if (esc.tipo === "troca") {
    if (!podeTrocar(A, ativoDe(s.j[adv(k)]))) return {tipo: "nada", motivo: "está preso e não pode trocar!"};
    return {tipo: "troca", idx: esc.idx};
  }
  if (V.recarga) return {tipo: "nada", motivo: "precisa recarregar!"};
  if (V.carga != null) return {tipo: "golpe", idx: V.carga, forcado: true};
  if (V.furia) return {tipo: "golpe", idx: V.furia.idx, forcado: true};
  for (const x of ["bide", "rolo", "alarido"]) if (V[x]) return {tipo: "golpe", idx: V[x].idx, forcado: true}; // Bide, Rollout, Ice Ball, Uproar: continuam sozinhos
  if (V.encore && V.encore.n > 0 && A.mv[V.encore.idx]) return {tipo: "golpe", idx: V.encore.idx, forcado: true};
  if (V.escolha != null && travaDeGolpe(A) && A.mv[V.escolha]) return {tipo: "golpe", idx: V.escolha, forcado: true}; // Choice Band/Specs/Scarf e Gorilla Tactics
  return {tipo: "golpe", idx: esc.idx, z: !!esc.z}; // z: golpe Z (a sala já validou e gastou o cristal)
}

// Megaevolução: o Pokémon ativo troca de nome, tipos e atributos (o HP não muda). Cada equipe só pode megaevoluir uma vez.
// Na Torre não há limite de megas por equipe, mas só se megaevolui de novo depois que a mega anterior cair; nas outras salas é 1 por equipe.
// Na Raid o jogador megaevolui quantos Pokémon quiser (cada um só uma vez); o chefe lendário nunca megaevolui.
export const megaBloqueada = (s, J) => s.raid ? !!J.bot : s.torre ? J.equipe.some(q => q.slugMega && q.hpAtual > 0) : !!J.megaUsada;
function megaEvoluir(s, k, idx, L) {
  const J = s.j[k], P = ativoDe(J), m = P.megas?.[idx];
  if (!m || megaBloqueada(s, J) || P.slugMega || P.hpAtual <= 0) return;
  J.megaUsada = true;
  L.push(`${P.nome} megaevoluiu em ${m.nome}!`);
  Object.assign(P, {nome: m.nome, tipos: m.tipos, atk: m.atk, def: m.def, spa: m.spa, spd: m.spd, spe: m.spe, slugMega: m.slug});
  if (m.habilidade) P.habilidade = {id: m.habilidade.id, nome: m.habilidade.nome}; // a mega traz a própria habilidade
  aoEntrar(s, k, L);
}

export function fimDeBatalha(s, L) { // quem ficou sem Pokémon vivos
  if (s.fase === "fim") return;
  const sem = ["1", "2"].filter(k => !vivos(s.j[k]).length);
  if (sem.length === 2) { s.fase = "fim"; s.vencedor = "empate"; L.push("Os dois jogadores ficaram sem Pokémon: a batalha terminou em empate!"); }
  else if (sem.length === 1) { s.fase = "fim"; s.vencedor = adv(sem[0]); L.push(`Jogador ${s.vencedor} venceu a batalha!`); }
}

export const resolverRodada = s => comGas(s, () => resolverRodadaBase(s));
function resolverRodadaBase(s) {
  campoDe(s); for (const k of ["1", "2"]) { ladoDe(s, k); for (const p of s.j[k].equipe) vol(p); }
  const L = [`— Rodada ${s.rodada} —`], e = s.escolhas, rod = s.rodada;
  // "passos": a rodada dividida em ações (a tela mostra uma de cada vez); cada passo guarda a foto do estado depois dele
  const P = [], clone = o => JSON.parse(JSON.stringify(o));
  const foto = () => ({campo: clone(s.campo), j: Object.fromEntries(["1", "2"].map(k => [k, {ativo: s.j[k].ativo, lado: clone(ladoDe(s, k)),
    eq: s.j[k].equipe.map(q => ({n: q.nome, t: q.tipos, sm: q.slugMega || null, fm: q.imgForma || null, hp: q.hpAtual, cond: q.cond || null, conf: q.conf || 0, est: {...q.est}, vol: clone(vol(q))}))}]))});
  let ini = 1;
  const passo = k => { if (L.length > ini) { const f = foto(); P.push({k: k || null, linhas: L.slice(ini), snap: {...f.j, campo: f.campo}}); ini = L.length; } };
  const act = {"1": decidir(s, "1", e["1"], L), "2": decidir(s, "2", e["2"], L)};
  const ctx = {act};
  const trocar = k => { const idx = act[k].idx; enviar(s, k, idx, L); };
  const t1 = act["1"].tipo === "troca", t2 = act["2"].tipo === "troca";
  passo(null);
  for (const k of ["1", "2"]) if (act[k].tipo === "pocao" || act[k].tipo === "reviver") { // Poção ou Reviver: cura 50% do HP máximo e gasta a ação da rodada; vale antes de qualquer golpe
    const Q = s.j[k].equipe[act[k].idx], rev = act[k].tipo === "reviver", c = curarHp(Q, Math.max(1, Math.floor(Q.hp / 2))); // no mínimo 1 (Shedinja tem 1 de HP)
    if (rev) { Q.cond = null; Q.tox = 1; Q.sonoRest = 0; } // quem estava derrotado volta sem condição
    L.push(`Jogador ${k} usou ${rev ? "um Reviver" : "uma Poção"} em ${Q.nome} (+${c} HP).`); passo(k);
    act[k] = {tipo: "nada", motivo: "", pocao: true};
  }
  for (const k of ["1", "2"]) if (act[k].tipo === "golpe" && e[k].mega != null) { megaEvoluir(s, k, e[k].mega, L); passo(k); } // mega vem antes dos golpes
  if (t1 && t2) { trocar("1"); passo("1"); trocar("2"); passo("2"); }
  else if (t1 || t2) { // quem troca leva o golpe antes de sair; prioridade e Velocidade são ignoradas
    const t = t1 ? "1" : "2";
    usar(s, adv(t), L, ctx); passo(adv(t)); trocar(t); passo(t);
  } else {
    const pr = k => act[k].tipo === "golpe" && !act[k].z ? (ativoDe(s.j[k]).mv[act[k].idx].prioridade || 0) + bonusPrioridade(ativoDe(s.j[k]), ativoDe(s.j[k]).mv[act[k].idx]) + (ativoDe(s.j[k]).mv[act[k].idx].id === "grassy-glide" && terreno(s) === "grama" && aterrado(ativoDe(s.j[k])) ? 1 : 0) : 0; // golpe Z não tem prioridade
    const sala = s.campo.sala > 0, v1 = velEm(s, "1"), v2 = velEm(s, "2");
    const qc = {"1": itemId(ativoDe(s.j["1"])) === "quick-claw" && percentil() <= 20, "2": itemId(ativoDe(s.j["2"])) === "quick-claw" && percentil() <= 20};
    const bk = k => { const Q = ativoDe(s.j[k]), i = itemId(Q); return vol(Q).custap || qc[k] ? 2 : ["lagging-tail", "full-incense"].includes(i) || habId(Q) === "stall" || (habId(Q) === "mycelium-might" && act[k].tipo === "golpe" && Q.mv[act[k].idx]?.cat === "status") ? 0 : 1; }; // Quick Claw/Custap primeiro, Lagging Tail/Full Incense por último
    let p;
    if (pr("1") !== pr("2")) p = pr("1") > pr("2") ? "1" : "2"; // maior prioridade age primeiro
    else if (bk("1") !== bk("2")) { p = bk("1") > bk("2") ? "1" : "2"; const Q = ativoDe(s.j[p]); if (bk(p) === 2) L.push(`${Q.nome} agiu primeiro (${qc[p] ? "Quick Claw" : "Custap Berry"})!`); }
    else if (v1 === v2) { p = Math.random() < 0.5 ? "1" : "2"; L.push("Empate de Velocidade: a ordem foi sorteada."); }
    else p = (v1 > v2) !== sala ? "1" : "2"; // no Trick Room o mais lento age primeiro
    for (const kk of ["1", "2"]) vol(ativoDe(s.j[kk])).custap = false;
    usar(s, p, L, ctx); passo(p);
    if (ativoDe(s.j[adv(p)]).hpAtual > 0) { usar(s, adv(p), L, ctx); passo(adv(p)); } // derrotado não age
  }
  const ordem = ["1", "2"].sort((a, b) => (velEm(s, b) - velEm(s, a)) * (s.campo.sala > 0 ? -1 : 1));
  residuo(s, ordem, L); verificarItens(s, L); colher(s, L); contadores(s, L); passo(null);
  for (const k of ["1", "2"]) for (const p of s.j[k].equipe) { p.vol = clone(vol(p)); } // garante dados simples (sem undefined) no Firestore
  s.passos = P; s.passosRod = rod;
  s.escolhas = {"1": null, "2": null}; s.rodada++;
  fimDeBatalha(s, L);
  s.log = s.log.concat(L).slice(-40);
  return s;
}
// (usado só pelos testes)
export const _etapa3 = {poderVariavel, tipoPoderOculto, poderPeso, poderRazaoPeso, poderHpBaixo};
