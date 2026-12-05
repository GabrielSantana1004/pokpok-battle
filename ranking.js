// Ranking de vitórias: coleção "ranking" (um documento por conta: {nick, vitorias}), atualizada quando alguém vence.
import { lerRanking } from "./rankingapi.js"; // guarda o top 50 por 5 minutos (menos leituras)
import { esc, nav } from "./common.js";
import { usuario, lerStatus, VITORIAS_POR_REVIVER } from "./usuarios.js";
import { infoNivel, xpDe } from "./nivel.js";
nav();
const $ = id => document.getElementById(id);
const eu = usuario();
try {
  const {lista, antigo} = await lerRanking();
  if (antigo) $("erro").textContent = "Sem conexão com o servidor: este é o último ranking que você viu.";
  const medalha = i => ["🥇", "🥈", "🥉"][i] || i + 1;
  $("rank").innerHTML = lista.length ? `<ol class="ranking">${lista.map((r, i) => `<li class="${eu && r.chave === eu.chave ? "eu" : ""}">
      <span class="pos">${medalha(i)}</span><span class="nick">${esc(r.nick)} <small class="nv" title="${xpDe(r)} XP">Nv ${infoNivel(xpDe(r)).nivel}</small></span><span class="vit">${r.vitorias} <small>vitória${r.vitorias === 1 ? "" : "s"}</small></span></li>`).join("")}</ol>`
    : "<p>Ninguém venceu ainda. Seja o primeiro!</p>";
  if (eu && !lista.some(r => r.chave === eu.chave)) {
    const st = await lerStatus(eu.chave);
    $("rank").insertAdjacentHTML("beforeend", `<p class="nota">Você: nível ${st.nivel}, ${st.vitorias} vitória${st.vitorias === 1 ? "" : "s"}${st.vitorias ? " (fora do top 50 ou ainda não registrada)" : ""}. Próximo Reviver em ${VITORIAS_POR_REVIVER - st.vitorias % VITORIAS_POR_REVIVER} vitória(s).</p>`);
  }
} catch(e) { $("erro").textContent = "Não foi possível carregar o ranking. Confira as regras do Firestore (coleção ranking)."; $("rank").innerHTML = ""; }
