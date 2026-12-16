// Service worker do PokPok Battle (gerado por gerar-sw.mjs a partir de sw-modelo.js — não edite o sw.js direto).
const VERSAO = "e4f088da44";
const CACHE_APP = "pbb-app-" + VERSAO;        // arquivos do jogo (trocam a cada versão)
const CACHE_EXTRA = "pbb-extra";              // imagens e dados da PokéAPI (ficam entre versões)
const ARQUIVOS = [
 "./",
 "admin.html",
 "admin.js",
 "armazem.js",
 "bot.js",
 "botia.js",
 "cache.js",
 "captura.html",
 "captura.js",
 "catalogo-detalhe.js",
 "catalogo.html",
 "catalogo.js",
 "cenario.css",
 "common.js",
 "conversor.js",
 "dados.js",
 "firebase.js",
 "ginasios.js",
 "golpes-lista.json",
 "golpes.html",
 "golpes.js",
 "golpesapi.js",
 "golpesdb.js",
 "habilidades.js",
 "habilidadesapi.js",
 "icones/apple-touch-icon.png",
 "icones/icone-192.png",
 "icones/icone-512.png",
 "icones/icone-mascaravel-512.png",
 "imagem.js",
 "importar.html",
 "importar.js",
 "index.html",
 "index.js",
 "itens.js",
 "lobby.js",
 "manifest.json",
 "megas.js",
 "mesclar.js",
 "meus-times.js",
 "meus.html",
 "meus.js",
 "missoes-dados.js",
 "missoes.html",
 "missoes.js",
 "motor.js",
 "nivel.js",
 "pacote-nucleo.js",
 "pacote-ui.js",
 "pacote.js",
 "pok_icon.webp",
 "pokemons.js",
 "pwa.js",
 "raid.js",
 "ranking.html",
 "ranking.js",
 "rankingapi.js",
 "regras.js",
 "sala-batalha.js",
 "sala-captura.js",
 "sala-cenario.js",
 "sala-equipe.js",
 "sala-fx.js",
 "sala-menu.js",
 "sala-replay.js",
 "sala.css",
 "sala.html",
 "sala.js",
 "salaestado.js",
 "salas.js",
 "sincgolpes.js",
 "sincronia.js",
 "sincronizar.html",
 "sincronizar.js",
 "style.css",
 "telas.css",
 "tema.css",
 "torre.js",
 "trocas.html",
 "trocas.js",
 "trocasapi.js",
 "usuarios.js",
 "vendor/firebase-sdk.js",
 "vendor/fontes/fredoka-latin-400-normal.woff2",
 "vendor/fontes/fredoka-latin-500-normal.woff2",
 "vendor/fontes/fredoka-latin-600-normal.woff2",
 "vendor/fontes/fredoka-latin-700-normal.woff2",
 "vendor/fontes/nunito-latin-400-normal.woff2",
 "vendor/fontes/nunito-latin-600-normal.woff2",
 "vendor/fontes/nunito-latin-700-normal.woff2",
 "vendor/fontes/nunito-latin-800-normal.woff2",
 "versao.js",
 "visual.css",
 "zmoves.js"
];
const HOSTS_EXTRA = ["pokeapi.co", "raw.githubusercontent.com"];
const ESPERA_REDE = 3000; // com internet lenta, depois de 3s usa o que está guardado

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE_APP);
    await Promise.all(ARQUIVOS.map(a => c.add(new Request(a, {cache: "reload"})).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("pbb-app-") && k !== CACHE_APP) await caches.delete(k);
    await self.clients.claim();
  })());
});

// Arquivos do jogo: tenta a rede (pega sempre a versão mais nova); sem internet ou lenta demais, usa o que está guardado.
async function arquivoDoJogo(req) {
  const c = await caches.open(CACHE_APP);
  const guardado = () => c.match(req, {ignoreSearch: true});
  try {
    const r = await Promise.race([
      fetch(req),
      new Promise((_, no) => setTimeout(() => no(new Error("lento")), ESPERA_REDE))
    ]);
    if (r && r.ok) c.put(req, r.clone()).catch(() => {});
    return r;
  } catch (e) {
    return (await guardado()) || (req.mode === "navigate" ? await c.match("index.html") : undefined) || Response.error();
  }
}

// Imagens e dados da PokéAPI: depois de baixados uma vez, ficam guardados para sempre (são só Pokémon).
async function arquivoExterno(req) {
  const c = await caches.open(CACHE_EXTRA);
  const achado = await c.match(req.url);
  if (achado) return achado;
  try {
    const r = await fetch(req.url, {mode: "cors"}); // CORS (não "opaca"): ocupa só o tamanho real no aparelho
    if (r.ok) c.put(req.url, r.clone()).catch(() => {}); // sem espaço: segue sem guardar
    return r;
  } catch (e) { return Response.error(); }
}

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET") return;
  if (url.origin === location.origin) { e.respondWith(arquivoDoJogo(req)); return; }
  if (HOSTS_EXTRA.includes(url.hostname)) e.respondWith(arquivoExterno(req));
  // todo o resto (Firestore etc.) passa direto, sem interferência
});
