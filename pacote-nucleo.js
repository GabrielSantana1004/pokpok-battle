// Núcleo do pacote offline: decide O QUE baixar e em que ordem. Não toca no navegador nem no Firebase (tudo vem em "deps"),
// por isso dá para testar no Node (teste-pacote.mjs). A ligação com o navegador está em pacote.js.
const IMG = ["a", "f", "b", "sf", "sb"];          // arte oficial, GIF de frente/costas, imagens paradas de frente/costas
const IMG_SHINY = ["as", "fs", "bs", "sfs", "sbs"]; // as mesmas, versão shiny
export const urlsDe = (d, shiny) => [...IMG, ...(shiny ? IMG_SHINY : [])].map(k => d?.[k]).filter(Boolean);

async function fila(itens, paralelo, fn) { // executa fn em todos os itens, no máximo "paralelo" ao mesmo tempo
  let i = 0;
  await Promise.all(Array.from({length: Math.min(paralelo, itens.length)}, async () => { while (i < itens.length) await fn(itens[i++]); }));
}

// deps: { catalogo(): lista, golpes(): quantos golpes baixou (ou null se já estavam em dia), sprites(nome): dados|null, baixar(url): true|false (false = não existe), agora(), registrar(resumo) }
export async function executarPacote(deps, {shiny = true, paralelo = 6} = {}, progresso = () => {}) {
  progresso({fase: "catalogo"});
  const lista = await deps.catalogo();
  if (!lista?.length) throw new Error("O catálogo veio vazio: não há nada para baixar.");

  progresso({fase: "golpes"});
  const golpes = await deps.golpes();

  // cada Pokémon e cada mega dele (a batalha pede a imagem da mega pelo slug da forma)
  const nomes = [...new Set(lista.flatMap(p => [p.nome, ...(p.megas || []).map(m => m.slug)]).filter(Boolean))];
  const urls = new Set(), semDados = []; let feitos = 0;
  await fila(nomes, paralelo, async n => {
    const d = await Promise.resolve().then(() => deps.sprites(n)).catch(() => null);
    if (d) urlsDe(d, shiny).forEach(u => urls.add(u)); else semDados.push(n);
    progresso({fase: "dados", feitos: ++feitos, total: nomes.length});
  });

  const todas = [...urls], ausentes = []; let baixadas = 0;
  await fila(todas, paralelo, async u => {
    let ok = false;
    for (let t = 0; t < 3; t++) { // falha de rede: tenta de novo; "não existe" (false) não adianta repetir
      try { ok = await deps.baixar(u); break; } catch(e) { ok = null; }
    }
    if (ok !== true) ausentes.push(u);
    progresso({fase: "imagens", feitos: ++baixadas, total: todas.length, ausentes: ausentes.length});
  });

  const resumo = {em: deps.agora(), pokemons: lista.length, golpes: golpes, imagens: todas.length - ausentes.length, ausentes: ausentes.length, semDados: semDados.length, shiny: !!shiny};
  deps.registrar(resumo);
  progresso({fase: "fim", resumo});
  return resumo;
}
