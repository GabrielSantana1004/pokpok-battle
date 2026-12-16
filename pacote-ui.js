// Cartão "Jogar offline" do lobby: mostra o estado do pacote e baixa/atualiza.
import { estadoPacote, baixarPacote, espacoUsadoMB } from "./pacote.js";
const $ = id => document.getElementById(id);
const FASES = {catalogo: "Baixando o catálogo…", golpes: "Baixando os golpes…", dados: "Lendo os dados dos Pokémon", imagens: "Baixando imagens", fim: "Pronto!"};

async function mostrar() {
  const e = estadoPacote(), semRede = navigator.onLine === false;
  let t = "Ainda não baixado: sem o pacote, o jogo precisa de internet.";
  if (e) {
    const mb = await espacoUsadoMB();
    t = `Baixado em ${new Date(e.em).toLocaleDateString("pt-BR")}: ${e.pokemons} Pokémon, ${e.golpes} golpes e ${e.imagens} imagens${e.shiny ? " (com shiny)" : ""}.${mb ? ` Espaço usado pelo jogo: ~${mb} MB.` : ""}`;
  }
  $("pacote-status").textContent = t + (semRede ? " Você está sem internet agora." : "");
  $("pacote-baixar").textContent = e ? "Atualizar pacote offline" : "Baixar pacote offline";
  $("pacote-baixar").disabled = semRede || $("pacote-baixar").dataset.ocupado === "1";
}

$("pacote-baixar").onclick = async () => {
  const b = $("pacote-baixar"), barra = $("pacote-barra"), msg = $("pacote-msg");
  b.dataset.ocupado = "1"; b.disabled = true; barra.hidden = false; barra.removeAttribute("value"); msg.textContent = ""; msg.classList.remove("erro");
  let ultimo = 0;
  try {
    await baixarPacote({shiny: $("pacote-shiny").checked}, p => {
      const agora = Date.now(); if (p.fase !== "fim" && agora - ultimo < 120) return; ultimo = agora; // não sobrecarrega a tela
      if (p.total) { barra.max = p.total; barra.value = p.feitos; }
      msg.textContent = (FASES[p.fase] || "") + (p.total ? ` ${p.feitos}/${p.total}` : "");
    });
    msg.textContent = "Pronto! Já dá para jogar sem internet.";
  } catch(e) { msg.textContent = e.message; msg.classList.add("erro"); }
  barra.hidden = true; b.dataset.ocupado = "0"; mostrar();
};
addEventListener("pbb:conexao", mostrar);
mostrar();
