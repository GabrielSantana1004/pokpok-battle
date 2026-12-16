// Enfeites da batalha: cenário (dia / entardecer / noite), golpes com efeito por tipo, entrada dos Pokémon e confete.
const TIPOS = {Normal:["#d8d6b0","✦"],Fire:["#ff7a1a","🔥"],Water:["#4d9dff","💧"],Electric:["#ffe135","⚡"],Grass:["#6fdc4a","🍃"],Ice:["#a5f0ee","❄️"],Fighting:["#ff5a45","👊"],Poison:["#c553d6","🫧"],Ground:["#e0b04f","🪨"],Flying:["#c4b0ff","🪶"],Psychic:["#ff5c93","🔮"],Bug:["#b5d11f","🍂"],Rock:["#c9a94a","🪨"],Ghost:["#8d63c9","👻"],Dragon:["#7b4dff","🐉"],Dark:["#5a4356","🌑"],Steel:["#d4d8ee","⚙️"],Fairy:["#ff9ed0","✨"]};
const calmo = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const ativos = {};
let festejou = "";

// atraso negativo pelo relógio: a tela é redesenhada a cada passo e a animação continua de onde estava
const itens = (n, classe, texto = "") => Array.from({length: n}, (_, i) =>
  `<i class="${classe}" style="--i:${i};--x:${(i * 37 + 11) % 97}%;--y:${(i * 53 + 7) % 89}%;--t:-${((Date.now() / 1000 + i * 7.3) % 600).toFixed(2)}s">${texto}</i>`).join("");

function golpe(de, para, tipo) {
  const campo = document.querySelector(".campo"), [cor, icone] = TIPOS[tipo] || TIPOS.Normal;
  const c = campo.getBoundingClientRect(), centro = el => { const r = el.getBoundingClientRect(); return [r.left - c.left + r.width / 2, r.top - c.top + r.height / 2]; };
  const [x1, y1] = centro(de), [x2, y2] = centro(para);
  const solta = (classe, texto, quadros, opcoes) => {
    const el = document.createElement("span"); el.className = classe; el.textContent = texto; el.style.setProperty("--cor", cor);
    campo.appendChild(el); el.animate(quadros, {fill: "both", ...opcoes}).onfinish = () => el.remove();
  };
  const em = (x, y, s, extra = "") => `translate(${x}px,${y}px) translate(-50%,-50%) scale(${s}) ${extra}`;
  for (let i = 0; i < 7; i++) { // rajada do atacante até o alvo
    const desvio = (i - 3) * 9;
    solta("fx-tiro", icone, [{transform: em(x1, y1, .4), opacity: 0}, {transform: em((x1 + x2) / 2 + desvio, (y1 + y2) / 2 - 40 + desvio, 1.3), opacity: 1}, {transform: em(x2, y2, .9), opacity: 1}], {duration: 480, delay: i * 55, easing: "ease-in"});
  }
  solta("fx-onda", "", [{transform: em(x2, y2, .2), opacity: 1}, {transform: em(x2, y2, 2.4), opacity: 0}], {duration: 600, delay: 480, easing: "ease-out"});
  for (let i = 0; i < 10; i++) { // estilhaços
    const a = i * Math.PI / 5;
    solta("fx-tiro", icone, [{transform: em(x2, y2, .8), opacity: 1}, {transform: em(x2 + Math.cos(a) * 75, y2 + Math.sin(a) * 75, .3, "rotate(200deg)"), opacity: 0}], {duration: 520, delay: 500, easing: "ease-out"});
  }
}

export function enfeitar(E, eu) {
  const campo = document.querySelector(".campo"), s = E.s; if (!campo) return;
  const hora = ["dia", "tarde", "noite"][[...String(E.codigo)].reduce((a, c) => a + c.charCodeAt(0), 0) % 3];
  campo.dataset.hora = hora;
  campo.insertAdjacentHTML("afterbegin", `<div class="cenario" aria-hidden="true"><b class="ceu"></b>${hora === "noite" ? itens(22, "estrela") + '<b class="lua"></b>' : itens(3, "nuvem")}${itens(9, "pinheiro")}${itens(14, "flor")}${itens(8, hora === "noite" ? "vagalume" : "folha")}</div>`);

  const spot = k => campo.querySelector(k === eu ? ".spot.eu" : ".spot.adv");
  for (const k of ["1", "2"]) { // Pokémon novo em campo sai de um clarão
    const j = s.j[k], nome = j.equipe[j.ativo]?.nome;
    if (ativos[k] !== E.codigo + nome) { ativos[k] = E.codigo + nome; spot(k)?.classList.add("entra"); }
  }
  const passo = E.reproz;
  if (passo?.k && !calmo()) {
    const linha = passo.linhas[0] || "", j = s.j[passo.k];
    const mv = linha.includes(" usou ") && j.equipe[j.ativo]?.mv.find(m => linha.includes(m.nome));
    if (/fora de alcance|errou|não afeta/i.test(passo.linhas.join(" "))) { /* errou: nada acerta o alvo */ }
    else if (mv && mv.cat !== "status") { golpe(spot(passo.k), spot(passo.k === "1" ? "2" : "1"), mv.tipo); navigator.vibrate?.(40); }
    else if (mv) spot(passo.k)?.classList.add("aura");
  }
  if (document.querySelector('.acao.fim[data-quem="eu"]') && festejou !== E.codigo && !calmo()) {
    festejou = E.codigo;
    const chuva = document.createElement("div"); chuva.className = "confete"; chuva.innerHTML = itens(60, "papel");
    document.body.appendChild(chuva); setTimeout(() => chuva.remove(), 5000);
  }
}
