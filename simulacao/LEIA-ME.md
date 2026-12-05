# Simulador da Raid

Usa o código REAL do jogo (salas, motor, bot, Raid) com dados reais da PokéAPI (310 Pokémon e 638 golpes em `dados.json`) para medir quanto a Raid é difícil.

    cd simulacao
    node sim-raid.mjs .. 6 50          # 6 batalhas por chefe, nível 50, os 37 chefes e 4 tipos de equipe (leva ~1 min)

Tipos de equipe:
- **aleatoria**: 6 Pokémon sorteados, golpes de dano sorteados.
- **generica**: 6 sorteados com os 4 melhores golpes de dano de cada um (não pensa no chefe).
- **parcial**: 3 escolhidos contra o chefe + 3 genéricos.
- **dedicada**: 6 escolhidos contra o chefe (golpes super efetivos com STAB, resistência aos golpes dele, bom bulk) e, quando existe, um golpe de preparação (Swords Dance etc.).

O jogador simulado ataca com o melhor golpe, troca quando está em desvantagem e usa poção/reviver com critério (máx. 15 itens). NÃO usa Mega, Golpe Z, itens equipados nem estratégias de status: um jogador de verdade, com esses recursos, vai um pouco melhor que a "dedicada" daqui.

Para testar outros valores, edite `RAID` em `raid.js` (hp, itens, escudo, inicio, tempo, fases) e rode de novo. Resultados medidos (nível 50, vitória %):

| configuração | aleatória | genérica | parcial | dedicada |
|---|---|---|---|---|
| Raid antiga (golpes do chefe sem filtro, sem escudo) | 64 | 68 | 90 | 95 |
| só golpes do chefe corrigidos | 32 | 31 | 87 | 92 |
| **atual: + escudo 0,5** | 23 | 23 | 87 | 94 |
| mais difícil: escudo 0,5, hp 10, enrage 10/3 | 19 | 21 | 77 | 83 |
| bem difícil: escudo 0,4, hp 10, inicio -1/-1 | 12 | 12 | 63 | 70 |

No nível 100 a configuração atual deu 27 / 17 / 90 / 95. A margem de erro é de uns ±4 pontos. Chefes muito fortes (Volcanion, Reshiram) são bem mais duros que os outros.

`baixar.py` e `baixar2.py` refazem o `dados.json` a partir do repositório PokeAPI/api-data (precisa de internet).
