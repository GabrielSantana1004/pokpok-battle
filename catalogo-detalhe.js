// Ficha de um Pokémon do catálogo (abre ao clicar no cartão): resumo com fraquezas, golpes, habilidades, itens e sprites (normal/shiny, frente/costas, megas).
import { STATS, TIPOS, esc, multTipo } from "./common.js";
import { spriteImg, carregarSprites, carregarImagens } from "./imagem.js";
import { estadoHabilidade } from "./habilidades.js";
import { ITENS, TIERS, itemPorId, BOOST_TIPO, GEMA_TIPO, BAGA_TIPO } from "./itens.js";
import { golpesDe } from "./golpesdb.js";
import { resumoEfeitos } from "./motor.js";
import { tagLendario } from "./pokemons.js";

const CAT = {fisico: "Físico", especial: "Especial", status: "Status"};
const badge = t => `<span class="tipo t-${esc(t)}">${esc(t)}</span>`;
const D = {el: null, p: null, lista: [], i: 0, aba: "resumo", shiny: false, meus: {}, efeitos: null, filtroGolpe: "", tipoGolpe: ""};

// fraquezas e resistências do Pokémon (produto das duas tipagens)
export function matchups(tipos) {
  const g = {4: [], 2: [], 0.5: [], 0.25: [], 0: []};
  for (const a of TIPOS) { const m = tipos.reduce((x, t) => x * multTipo(a, t), 1); if (g[m]) g[m].push(a); }
  return g;
}
const stat = (p, s) => p[s] ?? 0;
const bst = p => STATS.reduce((a, [k]) => a + stat(p, k), 0);
const barras = (p, cor) => STATS.map(([k, nome]) => { const v = stat(p, k); return `<div class="det-barra"><span>${nome}</span><b>${v}</b><i><u style="width:${Math.min(100, v / 160 * 100)}%;background:${cor}"></u></i></div>`; }).join("");

function resumo(p) {
  const m = matchups(p.tipos), linha = (rot, lista) => lista.length ? `<div class="det-mu"><b>${rot}</b>${lista.map(badge).join("")}</div>` : "";
  const forma = (f, rot) => `<div class="det-forma"><h4>${esc(f.nome)} <small>${rot}</small></h4><div class="tipos">${(f.tipos || []).map(badge).join("")}</div><div class="det-barras">${barras(f, "#e63946")}</div><small>Total ${bst(f)}${f.habilidade ? " · Habilidade: " + esc(f.habilidade.nome) : ""}</small></div>`;
  return `<div class="det-topo">
      <div class="det-arte"><img class="foto" data-pokemon="${esc(p.nome)}"${D.shiny ? ' data-shiny="1"' : ""} alt="${esc(p.nome)}"></div>
      <div class="det-dados"><div class="tipos">${p.tipos.map(badge).join("")}</div>
        <p class="det-fatos"><span>⚖️ ${p.peso != null ? (p.peso / 10).toFixed(1).replace(".", ",") + " kg" : "—"}</span><span>📚 ${p.aprende?.length ?? p.mv?.length ?? 0} golpes</span><span>🧬 ${p.habilidades?.length || 0} habilidades</span><span>Σ ${bst(p)} total</span></p>
        <label class="det-shiny"><input type="checkbox" id="det-shiny" ${D.shiny ? "checked" : ""}> ✨ Ver shiny</label>
        ${D.meus[p.id] ? `<p class="det-tem">✨ Você tem este Pokémon em versão shiny!</p>` : ""}</div></div>
    <h4>Atributos base</h4><div class="det-barras">${barras(p, "#2f5bea")}</div>
    <h4>Tipos: fraquezas e resistências</h4>
    ${linha("Muito fraco (×4)", m[4])}${linha("Fraco (×2)", m[2])}${linha("Resiste (×½)", m[0.5])}${linha("Resiste muito (×¼)", m[0.25])}${linha("Imune (×0)", m[0])}
    ${p.megas?.length ? `<h4>⚡ Megaevoluções</h4><div class="det-formas">${p.megas.map(x => forma(x, "mega")).join("")}</div>` : ""}
    ${p.formaBatalha ? `<h4>🔄 Forma de batalha</h4><div class="det-formas">${forma(p.formaBatalha, "muda sozinha durante a luta (habilidade)")}</div>` : ""}`;
}

function golpes(p) {
  const todos = p.aprende?.length ? p.aprende : p.mv || [], padrao = new Set((p.mv || []).map(m => m.nome));
  const q = D.filtroGolpe.toLowerCase(), lista = todos.filter(m => m.nome.toLowerCase().includes(q) && (!D.tipoGolpe || m.tipo === D.tipoGolpe)).sort((a, b) => (padrao.has(b.nome) - padrao.has(a.nome)) || a.nome.localeCompare(b.nome));
  const tipos = [...new Set(todos.map(m => m.tipo))].sort();
  const lin = m => { const st = m.cat === "status", ef = st && D.efeitos?.[m.nome]?.efeitos ? resumoEfeitos(D.efeitos[m.nome].efeitos) : "";
    return `<tr class="${padrao.has(m.nome) ? "padrao" : ""}"><td>${padrao.has(m.nome) ? "⭐ " : ""}<b>${esc(m.nome)}</b>${ef ? `<br><small>${esc(ef)}</small>` : ""}</td><td>${badge(m.tipo)}</td><td>${CAT[m.cat] || esc(m.cat)}</td><td>${st ? "—" : m.poder ?? "—"}</td><td>${m.precisao == null ? "∞" : m.precisao + "%"}</td></tr>`; };
  return `<div class="det-filtros"><input id="det-busca" type="search" placeholder="Buscar golpe" value="${esc(D.filtroGolpe)}"><select id="det-tipo-golpe"><option value="">Todos os tipos</option>${tipos.map(t => `<option ${t === D.tipoGolpe ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></div>
    <p class="dica">${lista.length} de ${todos.length} golpes que ${esc(p.nome)} pode aprender neste jogo. ⭐ = golpes padrão.</p>
    <div class="det-tabela"><table><thead><tr><th>Golpe</th><th>Tipo</th><th>Cat.</th><th>Poder</th><th>Prec.</th></tr></thead><tbody>${lista.map(lin).join("") || '<tr><td colspan="5">Nenhum golpe.</td></tr>'}</tbody></table></div>`;
}

function habilidades(p) {
  const bloco = (h, extra = "") => { const e = estadoHabilidade(h.id); return `<li class="det-hab ${e.estado}"><b>${esc(h.nome)}</b>${h.oculta ? ' <span class="det-tag">oculta</span>' : ""}${extra}<br><small>${esc(e.texto)}${e.nota ? " — " + esc(e.nota) : ""}</small></li>`; };
  const megas = (p.megas || []).filter(m => m.habilidade);
  return `<h4>Habilidades</h4><ul class="det-habs">${(p.habilidades || []).map(h => bloco(h)).join("") || "<li>Sem habilidades cadastradas.</li>"}</ul>
    ${megas.length ? `<h4>Habilidades das megas</h4><ul class="det-habs">${megas.map(m => bloco(m.habilidade, ` <span class="det-tag">${esc(m.nome)}</span>`)).join("")}</ul>` : ""}
    <p class="dica">Na batalha o Pokémon usa uma destas habilidades (a que você escolher em Meus Pokémon, ou uma sorteada para o bot).</p>`;
}

// itens que combinam com o Pokémon: reforço dos seus tipos, gemas, bagas que amenizam as fraquezas e itens de escolha pelo melhor ataque
function itensSugeridos(p) {
  const m = matchups(p.tipos), fracos = [...m[4], ...m[2]], achar = (tabela, tipo) => Object.keys(tabela).filter(id => tabela[id] === tipo).map(itemPorId).filter(Boolean);
  const grupos = [
    ["Reforçam os golpes dos seus tipos", p.tipos.flatMap(t => [...achar(BOOST_TIPO, t), ...achar(GEMA_TIPO, t)])],
    ["Bagas que amenizam as suas fraquezas", fracos.flatMap(t => achar(BAGA_TIPO, t))],
    ["Para o seu melhor ataque", [itemPorId(stat(p, "atk") >= stat(p, "spa") ? "choice-band" : "choice-specs"), itemPorId("choice-scarf"), itemPorId("life-orb"), itemPorId("leftovers")].filter(Boolean)]
  ];
  return grupos.filter(([, l]) => l.length).map(([t, l]) => `<h4>${t}</h4><ul class="det-itens">${l.map(itemLi).join("")}</ul>`).join("");
}
const itemLi = i => `<li><b>${esc(i.nome)}</b> <span class="det-tag" style="background:${TIERS[i.tier]?.cor || "#6b7280"}">${esc(TIERS[i.tier]?.nome || i.tier)}</span><br><small>${esc(i.desc)}</small></li>`;
function itens(p) {
  return `${itensSugeridos(p)}<details class="det-todos"><summary>Ver todos os ${ITENS.length} itens do jogo</summary><ul class="det-itens">${ITENS.map(itemLi).join("")}</ul></details>
    <p class="dica">Qualquer Pokémon pode segurar qualquer item (1 por Pokémon). Os itens vêm das caixas.</p>`;
}

function sprites(p) {
  const celula = (nome, lado, shiny, rot) => `<figure class="det-sp">${spriteImg(nome, lado, shiny)}<figcaption>${rot}</figcaption></figure>`;
  const grupo = (titulo, nome) => `<h4>${titulo}</h4><div class="det-sprites">${celula(nome, "frente", false, "Frente")}${celula(nome, "costas", false, "Costas")}${celula(nome, "frente", true, "✨ Shiny frente")}${celula(nome, "costas", true, "✨ Shiny costas")}</div>`;
  return `${grupo("Sprites de batalha de " + esc(p.nome), p.nome)}
    <h4>Arte oficial</h4><div class="det-sprites"><figure class="det-sp"><img class="foto" data-pokemon="${esc(p.nome)}" alt=""><figcaption>Normal</figcaption></figure><figure class="det-sp"><img class="foto" data-pokemon="${esc(p.nome)}" data-shiny="1" alt=""><figcaption>✨ Shiny</figcaption></figure></div>
    ${(p.megas || []).map(m => grupo("Sprites: " + esc(m.nome), m.slug || m.nome)).join("")}${p.formaBatalha ? grupo("Sprites: " + esc(p.formaBatalha.nome), p.formaBatalha.slug || p.formaBatalha.nome) : ""}`;
}

const ABAS = [["resumo", "📋 Resumo", resumo], ["golpes", "⚔️ Golpes", golpes], ["habilidades", "🧬 Habilidades", habilidades], ["itens", "🎒 Itens", itens], ["sprites", "🖼️ Sprites", sprites]];
function desenhar() {
  const p = D.p, pos = D.lista.length > 1 ? `<span class="det-pos">${D.i + 1}/${D.lista.length}</span>` : "";
  D.el.innerHTML = `<div class="det-caixa" role="dialog" aria-modal="true" aria-label="${esc(p.nome)}">
    <header class="det-cab"><button class="det-nav" data-d="-1" ${D.lista.length > 1 ? "" : "hidden"} aria-label="Anterior">◀</button>
      <h3>${esc(p.nome)} ${tagLendario(p.nome)} ${pos}</h3><button class="det-nav" data-d="1" ${D.lista.length > 1 ? "" : "hidden"} aria-label="Próximo">▶</button><button class="det-fechar" data-fechar aria-label="Fechar">✕</button></header>
    <nav class="det-abas">${ABAS.map(([k, t]) => `<button class="${k === D.aba ? "ativa" : ""}" data-aba="${k}">${t}</button>`).join("")}</nav>
    <div class="det-corpo">${ABAS.find(a => a[0] === D.aba)[2](p)}</div></div>`;
  carregarImagens(D.el); carregarSprites(D.el);
}
async function carregarEfeitos() { // efeitos dos golpes de status (só quando se abre a aba Golpes)
  if (D.efeitos) return;
  try { const nomes = (D.p.aprende || D.p.mv || []).filter(m => m.cat === "status").map(m => m.nome); D.efeitos = await golpesDe(nomes); if (D.aba === "golpes") { const b = D.el.querySelector("#det-busca"), f = b === document.activeElement; desenhar(); if (f) D.el.querySelector("#det-busca")?.focus(); } } catch(e) { D.efeitos = {}; }
}
function ir(delta) { D.i = (D.i + delta + D.lista.length) % D.lista.length; D.p = D.lista[D.i]; D.shiny = !!D.meus[D.p.id]; D.filtroGolpe = ""; D.tipoGolpe = ""; D.efeitos = null; desenhar(); D.el.querySelector(".det-corpo").scrollTop = 0; }
export function fecharDetalhe() { if (!D.el) return; D.el.remove(); D.el = null; document.body.classList.remove("det-aberta"); document.removeEventListener("keydown", tecla); }
const tecla = e => { if (e.key === "Escape") fecharDetalhe(); else if (e.key === "ArrowRight" && !/INPUT|SELECT/.test(e.target.tagName)) ir(1); else if (e.key === "ArrowLeft" && !/INPUT|SELECT/.test(e.target.tagName)) ir(-1); };

// p = Pokémon aberto · lista = os Pokémon que aparecem agora (para ◀ ▶) · meus = {idDaEspécie: true} dos shiny da conta
export function abrirDetalhe(p, lista = [p], meus = {}) {
  fecharDetalhe();
  Object.assign(D, {p, lista: lista.length ? lista : [p], i: Math.max(0, lista.indexOf(p)), aba: "resumo", shiny: !!meus[p.id], meus, efeitos: null, filtroGolpe: "", tipoGolpe: ""});
  const el = D.el = document.createElement("div"); el.className = "det-fundo"; document.body.appendChild(el); document.body.classList.add("det-aberta");
  el.addEventListener("click", e => {
    if (e.target === el || e.target.closest("[data-fechar]")) return fecharDetalhe();
    const a = e.target.closest("[data-aba]"); if (a) { D.aba = a.dataset.aba; desenhar(); if (D.aba === "golpes") carregarEfeitos(); return; }
    const n = e.target.closest("[data-d]"); if (n) ir(+n.dataset.d);
  });
  el.addEventListener("input", e => { if (e.target.id === "det-busca") { D.filtroGolpe = e.target.value; const pos = e.target.selectionStart; desenhar(); const b = el.querySelector("#det-busca"); b.focus(); b.setSelectionRange(pos, pos); } });
  el.addEventListener("change", e => {
    if (e.target.id === "det-shiny") { D.shiny = e.target.checked; desenhar(); }
    else if (e.target.id === "det-tipo-golpe") { D.tipoGolpe = e.target.value; desenhar(); }
  });
  document.addEventListener("keydown", tecla);
  desenhar();
}
