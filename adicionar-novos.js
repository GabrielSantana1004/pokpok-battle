// Adiciona ao catálogo os Pokémon de novos-pokemons.js, já completos (a lógica está em atualizador.js).
import { listar, salvar } from "./firebase.js";
import { nav } from "./common.js";
import { fonte as golpesFonte } from "./golpesdb.js";
import { sincronizarGolpes } from "./sincgolpes.js";
import { adicionarNovos, golpesEmDia } from "./atualizador.js";
import { NOVOS } from "./novos-pokemons.js";
nav();
const $ = id => document.getElementById(id);
const log = t => { $("log").textContent += t + "\n"; };
$("qtd").textContent = NOVOS.length; $("lista").textContent = NOVOS.map(n => n.rotulo).join(" · ");

$("go").onclick = async () => {
  $("go").disabled = true; $("log").textContent = "";
  try {
    let porId = Object.fromEntries((await golpesFonte.colecao()).map(d => [d.id, d]));
    if (!golpesEmDia(porId)) { // golpes novos do motor ainda não estão na coleção: sincroniza primeiro
      log("Os golpes novos ainda não foram sincronizados. Sincronizando agora...\n"); await sincronizarGolpes(log);
      porId = Object.fromEntries((await golpesFonte.colecao()).map(d => [d.id, d])); log("");
    }
    const existentes = await listar(true);
    log(`${existentes.length} Pokémon no catálogo. Adicionando ${NOVOS.length}...`);
    const r = await adicionarNovos({itens: NOVOS, existentes, porId, salvar, log});
    log(`\nPronto: ${r.novos.length} adicionados, ${r.ignorados.length} já existiam, ${r.falhas.length} falharam${r.falhas.length ? " (" + r.falhas.join("; ") + "). Aperte de novo para tentar só os que faltam." : "."}`);
    if (r.novos.length) log("Os outros aparelhos recebem os novos Pokémon sozinhos na próxima vez que abrirem o jogo com internet.");
  } catch(e) { log("\nErro: " + e.message + "\n(Aperte o botão de novo: quem já foi adicionado é ignorado.)"); }
  $("go").disabled = false;
};
