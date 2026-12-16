// Os 51 Pokémon novos (formas regionais, variações e alguns que ficaram de fora da primeira leva), pelo nome na PokéAPI.
// Darmanitan (comum e de Galar) e Wishiwashi entram só com a forma normal: Zen Mode e Schooling são formas de batalha (formaBatalha, veja megas.js).
// Para mudar a lista, é só editar este arquivo: uma linha por Pokémon, "Rótulo|nome-na-pokeapi".
const TEXTO = `
Raticate|raticate
Raticate de Alola|raticate-alola
Fearow|fearow
Sandslash de Alola|sandslash-alola
Raichu de Alola|raichu-alola
Ninetales de Alola|ninetales-alola
Vileplume|vileplume
Arcanine de Hisui|arcanine-hisui
Poliwrath|poliwrath
Golem de Alola|golem-alola
Rapidash de Galar|rapidash-galar
Slowking de Galar|slowking-galar
Dewgong|dewgong
Muk de Alola|muk-alola
Electrode de Hisui|electrode-hisui
Exeggutor de Alola|exeggutor-alola
Marowak de Alola|marowak-alola
Weezing de Galar|weezing-galar
Mr. Mime de Galar|mr-mime-galar
Tauros Combat Breed|tauros-paldea-combat-breed
Tauros Aqua Breed|tauros-paldea-aqua-breed
Tauros Blaze Breed|tauros-paldea-blaze-breed
Ditto|ditto
Articuno de Galar|articuno-galar
Zapdos de Galar|zapdos-galar
Moltres de Galar|moltres-galar
Typhlosion|typhlosion
Typhlosion de Hisui|typhlosion-hisui
Banette|banette
Heat Rotom|rotom-heat
Frost Rotom|rotom-frost
Wash Rotom|rotom-wash
Fan Rotom|rotom-fan
Mow Rotom|rotom-mow
Lilligant|lilligant
Lilligant de Hisui|lilligant-hisui
Darmanitan|darmanitan-standard
Darmanitan de Galar|darmanitan-galar-standard
Zoroark de Hisui|zoroark-hisui
Stunfisk de Galar|stunfisk-galar
Goodra de Hisui|goodra-hisui
Decidueye de Hisui|decidueye-hisui
Avalugg de Hisui|avalugg-hisui
Lycanroc Midnight|lycanroc-midnight
Lycanroc Dusk|lycanroc-dusk
Wishiwashi|wishiwashi-solo
Toxtricity Low Key|toxtricity-low-key
Basculegion fêmea|basculegion-female
Scream Tail|scream-tail
Brute Bonnet|brute-bonnet
Flutter Mane|flutter-mane
`;
export const NOVOS = TEXTO.split("\n").map(l => l.trim()).filter(Boolean).map(l => { const [rotulo, slug] = l.split("|"); return {rotulo, slug}; });
