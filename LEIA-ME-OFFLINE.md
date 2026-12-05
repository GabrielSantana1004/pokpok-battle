# PokPok Battle — modo offline (etapas 1, 2 e 3 + menos leituras)

O que mudou nesta etapa:
- Firebase SDK e fontes agora estão dentro do projeto (`vendor/`), sem depender de CDN.
- `manifest.json` + `sw.js` + `pwa.js`: o jogo pode ser instalado na tela inicial e seus arquivos abrem sem internet.
- Imagens e dados da PokéAPI passam a ficar guardados no aparelho depois da primeira vez que aparecem.

## Etapa 2 — pacote offline (novo)
No lobby (index.html) há o cartão **Jogar offline** com o botão "Baixar pacote offline". Ele, com internet:
- lê o catálogo inteiro do Firestore e guarda no aparelho (IndexedDB, sem prazo de validade quando está offline);
- lê a coleção `golpes` inteira (1 leitura por golpe, uma vez) e guarda cada golpe;
- busca na PokéAPI os dados de cada Pokémon e de cada mega e baixa todas as imagens (arte oficial, GIFs de frente e costas, imagens paradas; com a opção de incluir shiny).
Sem internet o jogo passa a usar tudo isso. Para atualizar (novo Pokémon, golpe editado), aperte "Atualizar pacote offline" com internet.
Tamanho: ~80 MB sem shiny, ~155 MB com shiny para 300 Pokémon (média medida: arte 125 KB, GIF de frente 75 KB, GIF de costas 61 KB).
Arquivos novos: `pacote-nucleo.js` (lógica, testada), `pacote.js` (ligação com o navegador), `pacote-ui.js` (cartão do lobby).

## Sempre que mexer em arquivos do jogo
    node gerar-sw.mjs
Isso recalcula a lista de arquivos e a versão do `sw.js`. Suba o `sw.js` junto com o resto.

## Testar
O service worker só funciona em https (ou localhost). Teste localmente:
    npx serve .        (ou: python3 -m http.server 8080)
Abra http://localhost:8080, recarregue uma vez, depois desligue a internet (DevTools > Network > Offline) e recarregue.

## Etapa 3 — contas e salas no aparelho + sincronização (novo)
**Como funciona**
- A conta (Pokémon, builds, times, vitórias, poções, itens, XP, capturas, missões, raid...) agora mora no aparelho (IndexedDB) e o jogo sempre lê e grava lá. Funciona igual com ou sem internet.
- Com internet, `sincronia.js` envia o que mudou. Ela usa uma fusão de três vias (`mesclar.js`): compara a conta como estava na última sincronização, a cópia deste aparelho e a do servidor. Só o que ESTE aparelho mudou vai para o servidor; o que outro aparelho mudou fica. Contadores (vitórias, poções, XP, itens) somam as diferenças dos dois lados; Pokémon, builds e capturas são tratados um a um.
- Salas contra bot, torre e raid agora vivem só no aparelho (código começando com "0"): funcionam offline e deixam de gastar leituras e escritas do Firestore.
- Se a resposta de um envio se perder (internet cai no meio), o app reconhece depois que o envio já tinha chegado e não conta em dobro.
- O menu ganha o indicador ☁️ Sincronizado · 🔄 Sincronizando · 🕓 Alterações a enviar · ✈️ Offline (toque para sincronizar agora).

**O que ainda precisa de internet:** criar conta, salas com outro jogador (duplas), trocas e ver o ranking. Entrar na conta offline só funciona em aparelho que já abriu essa conta uma vez com internet.

**Arquivos novos:** `mesclar.js` (fusão, testada), `armazem.js` (armazém local), `dados.js` (camada com a "cara" do Firestore), `sincronia.js` (envio/recebimento e indicador). Mudaram: `usuarios.js`, `salas.js`, `trocasapi.js`, `pwa.js`.
**Testes:** `node teste-mesclar.mjs` e `node teste-offline-jogo.mjs` (batalha inteira contra o bot sem internet + sincronização). `FRACO=1 node teste-offline-jogo.mjs` testa a derrota.

**Atenção:** quem já tinha sessão aberta precisa abrir o jogo UMA vez com internet depois da atualização, para a conta ser copiada para o aparelho.

## Menos leituras do Firestore (vale online e offline)
O que já foi baixado não é lido de novo:
- **Catálogo (300 leituras):** fica guardado sem prazo. Só é relido quando a *versão* muda (documento `config/versao`, campos `catalogo` e `golpes`), conferida no máximo 1 vez a cada 12 h (1 leitura). Editar, criar ou remover Pokémon pelo próprio jogo atualiza a cópia local sem reler nada e já avisa os outros aparelhos pela versão. Para forçar: `catalogo.html?atualizar`.
- **Golpes:** cada golpe é lido uma vez e guardado sem prazo (os que "não existem" também). Com o pacote offline a coleção inteira é baixada uma vez e depois nenhum golpe é consultado. "Atualizar golpes" (sincronizar.js) avisa a mudança pela versão.
- **Pacote offline:** o botão "Atualizar pacote" só relê catálogo e golpes se a versão mudou; senão só completa imagens que faltam.
- **Conta:** abrir telas e entrar numa conta que o aparelho já conhece não lê o servidor. A conta só é puxada se a cópia tiver mais de 30 min (e logo depois de trocas e partidas com outro jogador). Alterações viram um envio só (1 leitura + 1 escrita) 20 s depois, ao abrir outra página ou ao sair do app.
- **Ranking:** o top 50 fica guardado 5 min (antes eram 50 leituras por visita); sem internet mostra o último visto.
- **Regras do Firestore:** permita ler e escrever em `config/versao`. Se não permitir, o jogo continua funcionando, mas relê o catálogo a cada 24 h.
- **Mudou o Firestore por fora do jogo** (console do Firebase)? A versão não muda sozinha: abra o jogo com `?atualizar` ou edite pelo app.
- Teste que conta as leituras: `node teste-leituras.mjs`.
