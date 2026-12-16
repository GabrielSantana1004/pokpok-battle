// Reconstrói a coleção "golpes" a partir da PokéAPI (todos os golpes). A lógica fica em sincgolpes.js.
import { nav } from "./common.js";
import { sincronizarGolpes } from "./sincgolpes.js";
nav();
const $ = id => document.getElementById(id);
const log = t => { $("log").textContent += t + "\n"; };

$("go").onclick = async () => {
  $("go").disabled = true; $("log").textContent = "";
  try {
    await sincronizarGolpes(log);
    log(`\nPróximo passo: abra "Atualizar tudo" (atualizar-tudo.html) para refazer a lista de golpes de cada Pokémon.`);
  } catch(e) { log("\nErro: " + e.message); }
  $("go").disabled = false;
};
