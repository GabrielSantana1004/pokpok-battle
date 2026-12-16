// Página da sala: liga o Firestore (ouvir a sala) às telas. O trabalho pesado está nos módulos:
//   salaestado.js (estado compartilhado) · sala-equipe.js (escolha do time) · sala-batalha.js (tela de batalha)
//   sala-menu.js (menu ☰: trocas e itens) · sala-replay.js (rodada passo a passo) · sala-fx.js (barras, números e avisos)
import { uid, sessao, ouvir, sair, contabilizarResultado, encerrarTorre } from "./salas.js";
import { listar } from "./firebase.js";
import { esc } from "./common.js";
import { RAID } from "./raid.js";
import { carregarImagens, carregarSprites } from "./imagem.js";
import { usuario, descartarCaptura, lerBuilds, lerStatus, lerPokemons, lerTimes, lerNiveis, lerEscolhasHab, lerInventario } from "./usuarios.js";
import { instancias } from "./pokemons.js";
import { itemEquipado } from "./itens.js";
import { habilidadeEscolhida } from "./habilidades.js";
import { nivelDoPokemon, xpTorreTotal } from "./nivel.js";
import { E, $, ses, msg, persp } from "./salaestado.js";
import { com, enfileirar, pararReplay } from "./sala-replay.js";
import { telaEquipe } from "./sala-equipe.js";
import { telaBatalha } from "./sala-batalha.js";
import { renderMenu } from "./sala-menu.js";
import { iniciarCaptura, capturaPendente } from "./sala-captura.js";
import { aplicarFx, reiniciarFx } from "./sala-fx.js";
import { enfeitar } from "./sala-cenario.js";

if (!ses) location.replace("index.html");
let creditando = false, rodVista = null, parar = () => {};

// ----- tela -----
function desenhar() {
  const s = E.s, emBatalha = s.fase !== "equipes" && ["1", "2"].every(k => s.j[k] && s.j[k].equipe.length);
  document.body.classList.toggle("em-batalha", emBatalha);
  if (emBatalha) {
    $("conteudo").innerHTML = telaBatalha();
    // guarda a altura do painel de golpes para as caixas de mensagem ficarem do mesmo tamanho
    const golpes = $("conteudo").querySelector(".acao:has(.golpes-btn)");
    if (golpes) document.body.style.setProperty("--altura-acao", golpes.offsetHeight + "px");
  }
  else {
    const stj = k => { const j = s.j[k]; if (j && j.bot) return "bot (equipe pronta)"; return !j ? "aguardando entrar" : j.saiu ? "saiu" : j.confirmada ? "equipe confirmada" : "escolhendo equipe"; };
    let h = `<h2>Sala ${esc(E.codigo)}</h2><p>Você é <b>${E.jogador ? "Jogador " + E.papel : "espectador"}</b>. <button onclick="sairSala()">Sair da sala</button></p>`;
    if (s.raid && s.fase !== "fim") h += `<p class="aviso-raid">🐉 <b>Raid:</b> ${esc(s.raid.nome)} (HP ×${RAID.hp}, IVs perfeitos e golpes escolhidos a dedo). Ele começa contido e fica mais forte ao perder HP e com o tempo. Leve até 6 Pokémon: megas à vontade, golpe Z para quem já megaevoluiu e no máximo ${RAID.itens} itens (Poção e Reviver) por jogador.</p>`;
    if (s.ginasio && s.fase !== "fim") h += `<p class="aviso-ginasio">🏛️ <b>Ginásio ${esc(s.ginasio.tipo)}:</b> o líder tem 6 Pokémon do tipo ${esc(s.ginasio.tipo)} (nenhum lendário) e luta como o bot difícil. Não há captura no fim; quem vence ganha XP triplo, uma Poção e um Reviver.</p>`;
    if (s.fase === "fim") h += `<p>Sala encerrada: um dos jogadores saiu.</p>`;
    else h += `<p>Jogador 1: ${stj("1")} · Jogador 2: ${stj("2")}</p>` + (E.jogador ? telaEquipe() : "<p>Aguardando os jogadores montarem as equipes...</p>");
    $("conteudo").innerHTML = h;
  }
  renderMenu();
  carregarImagens($("conteudo"));
  carregarSprites($("conteudo"));
  if (emBatalha) { aplicarFx(); enfeitar(E, persp()); }
}
function render() { com(desenhar); if (!E.reproz) { checarResultado(); iniciarCaptura(); } }
E.render = render;

// ----- vitória: o vencedor (quando a reprodução termina) recebe +1 vitória e +1 poção (e Reviver a cada 20) -----
async function carregaStatus() {
  const u = usuario(); if (!u || !E.jogador) return;
  try { E.status = await lerStatus(u.chave); if (E.s) render(); } catch(e) {}
}
E.carregaStatus = carregaStatus;
let credito = Promise.resolve();
function checarResultado(forcar = false) { // quando a batalha acaba (e a reprodução terminou), cada jogador logado recebe o seu XP (e a vitória, se venceu)
  const s = E.s;
  if (creditando || !E.jogador || !s || s.fase !== "fim" || !s.vencedor || s.desistiu || s.j[E.papel]?.resultado || (E.reproz && !forcar)) return credito;
  creditando = true;
  credito = contabilizarResultado(E.codigo, E.papel).then(ok => ok && carregaStatus())
    .catch(e => { console.error("Resultado não registrado:", e); msg("Não foi possível registrar o resultado (" + (e.message || e) + "). Confira as regras do Firestore."); });
  return credito;
}

async function sairSala() {
  const T = E.s?.torre, naTorre = T && E.s.fase === "batalha", naRaid = E.s?.raid && E.s.fase === "batalha";
  const captura = capturaPendente(); // captura não terminada: sair faz o Pokémon ir embora
  if (!confirm(captura ? "Você ainda não terminou a captura. Se sair agora, o Pokémon vai embora. Sair mesmo?" : naTorre ? `Sair da torre? A subida termina e você recebe o XP acumulado (${xpTorreTotal(T.n)} XP).` : naRaid ? "Sair da raid? O lendário vai embora e você perde a chance de capturá-lo." : "Sair da sala? Quando os dois jogadores saírem, a sala é apagada.")) return;
  if (naTorre) { try { await encerrarTorre(E.codigo, E.papel); await contabilizarResultado(E.codigo, E.papel); } catch(e) { console.error("Torre não encerrada:", e); } }
  else await checarResultado(true); // quem sai logo depois do fim ainda recebe o resultado
  if (captura) { try { await descartarCaptura(usuario().chave, E.codigo); } catch(e) {} }
  E.saindo = true; parar(); pararReplay();
  try { await sair(E.codigo, E.papel); } catch(e) { sessao.limpar(); }
  location.replace("index.html");
}
window.sairSala = sairSala;

// ----- carga inicial: catálogo, golpes escolhidos, shiny e times da conta -----
async function carregarConta() {
  const u = usuario();
  if (!u) return msg(E.s?.bot ? "" : "Você não está logada(o). Saia da sala e entre na sua conta em Meus Pokémon (ou use a equipe aleatória contra o bot).");
  try {
    const regs = await lerPokemons(u.chave);
    const [b, times, niveis, habs] = await Promise.all([lerBuilds(u.chave), lerTimes(u.chave), lerNiveis(u.chave), lerEscolhasHab(u.chave)]);
    const inv = await lerInventario(u.chave).catch(() => ({itens: {}, itensEq: {}})); // itens segurados escolhidos em Meus Pokémon
    E.times = times; E.niveis = niveis;
    E.catalogo = instancias(E.todos, regs).map(p => { // os Pokémon da conta; só entram os com golpes escolhidos (Meus Pokémon). p.id = id da instância, com os IVs dela
      const mv = (b[p.id] || []).map(n => p.aprende?.find(g => g.nome === n)).filter(Boolean).slice(0, 4);
      return mv.length ? {...p, mv, nivel: nivelDoPokemon(niveis, p.id), habilidade: habilidadeEscolhida(p, habs), item: itemEquipado(p.id, inv.itens, inv.itensEq)} : null;
    }).filter(Boolean);
    if (E.s) render();
  } catch(e) { E.catalogo = []; msg("Não foi possível carregar os seus times."); }
}

if (ses) {
  try { E.todos = await listar(); } catch(e) { msg("Não foi possível carregar o catálogo."); }
  if (E.jogador) { carregarConta(); carregaStatus(); }
  parar = ouvir(E.codigo, dados => {
    if (E.saindo) return;
    if (dados === undefined) return msg("Conexão com a sala perdida. Tentando reconectar...");
    if (dados === null) { sessao.limpar(); alert("A sala não existe mais."); return location.replace("index.html"); }
    if (E.jogador && (!dados.j[E.papel] || dados.j[E.papel].uid !== uid)) {
      sessao.limpar(); alert("Sua vaga foi retomada em outro navegador."); return location.replace("index.html");
    }
    msg(); E.s = dados;
    if (rodVista === null) { rodVista = dados.rodada; reiniciarFx(); } // primeira leitura: não reproduz o que já aconteceu
    else if (dados.rodada > rodVista) {
      const nova = dados.passosRod === dados.rodada - 1 && dados.passos && dados.passos.length;
      rodVista = dados.rodada;
      if (nova) { const rodando = !!E.reproz; enfileirar(dados.passos); if (!rodando) return; }
    }
    render();
  });
}
