// "Atualizar tudo": um botão que sincroniza os golpes e refaz os dados derivados de todos os Pokémon do catálogo (a lógica está em atualizador.js).
import { listar, salvar } from "./firebase.js";
import { nav } from "./common.js";
import { fonte as golpesFonte } from "./golpesdb.js";
import { sincronizarGolpes } from "./sincgolpes.js";
import { atualizarCatalogo } from "./atualizador.js";
import { relatorioCobertura } from "./habilidades.js";
import { conferirMissoes } from "./missoes-conferir.js";
import { NOVOS } from "./novos-pokemons.js";
nav();
const $ = id => document.getElementById(id);
const log = t => { $("log").textContent += t + "\n"; };
const marca = (id, txt) => { $(id).querySelector("b").textContent = txt; };

$("go").onclick = async () => {
  $("go").disabled = true; $("log").textContent = "";
  for (const id of ["e1", "e2", "e3", "e4"]) marca(id, "");
  let etapa = "e1";
  try {
    marca("e1", "⏳ em andamento"); log("=== 1/4 Golpes ===");
    const g = await sincronizarGolpes(log);
    marca("e1", `✔ ${g.ok} funcionam, ${g.bloqueados} bloqueados${g.falhas.length ? ", " + g.falhas.length + " não consultados (rode de novo)" : ""}`);

    etapa = "e2"; marca("e2", "⏳ em andamento"); log("\n=== 2/4 Pokémon do catálogo ===");
    const porId = Object.fromEntries((await golpesFonte.colecao()).map(d => [d.id, d])); // a coleção que acabou de ser gravada
    const lista = await listar(true);
    log(`${lista.length} Pokémon no catálogo.`);
    const r = await atualizarCatalogo({lista, porId, salvar, log});
    marca("e2", `✔ ${r.atualizados} atualizados, ${r.iguais} já estavam certos${r.falhas.length ? ", " + r.falhas.length + " falharam" : ""}`);

    etapa = "e3"; marca("e3", "⏳ em andamento"); log("\n=== 3/4 Conferência ===");
    if (r.falhas.length) log(`Falharam (rode de novo): ${r.falhas.join("; ")}`);
    if (r.avisos.length) log(`Avisos:\n- ${r.avisos.join("\n- ")}`);
    const cat = await listar(true), c = relatorioCobertura(cat), sem = c.linhas.filter(l => l.estado === "nao").map(l => l.nome);
    log(`Habilidades: ${c.cont.ok || 0} funcionam em batalha${sem.length ? `; ainda sem efeito: ${sem.join(", ")}` : "; todas têm efeito"}.`);
    marca("e3", r.falhas.length || r.avisos.length ? "⚠ veja o log" : "✔ tudo certo");

    etapa = "e4"; marca("e4", "⏳ em andamento"); log("\n=== 4/4 Missões e Raid ===");
    const m = conferirMissoes(cat, NOVOS); // as missões e a Raid usam o catálogo direto: os Pokémon novos já entram sozinhos; aqui se confere
    log(m.linhas.length ? "Onde os Pokémon novos contam:\n- " + m.linhas.join("\n- ") : "Nenhum Pokémon da lista de novos está no catálogo ainda.");
    if (m.avisos.length) log(`Avisos das missões:\n- ${m.avisos.join("\n- ")}`);
    marca("e4", m.avisos.length ? `⚠ ${m.avisos.length} aviso(s)` : `✔ ${m.novosNoCatalogo} novos conferidos`);
    log("\nPronto. Os outros aparelhos se atualizam sozinhos na próxima vez que abrirem o jogo com internet.");
  } catch(e) { marca(etapa, "✖ parou"); log("\nErro: " + e.message + "\n(Aperte o botão de novo: o que já foi feito não se perde.)"); }
  $("go").disabled = false;
};
