// Conferência das Missões e da Raid depois de adicionar Pokémon ao catálogo (usada por "Atualizar tudo"). Funções puras, sem Firebase.
// As missões são calculadas a partir do catálogo: todo Pokémon novo entra sozinho nas missões que combinam com ele (por tipo, Galar, Paradoxo, Pokédex)
// e as aves lendárias de Galar entram na Raid pelo nome. Aqui só se CONFERE isso e se avisa o que estiver estranho.
import { chaveNome, ehLendario } from "./pokemons.js";
import { MISSOES, requisitos, acharEspecie, ehLendarioOuMitico } from "./missoes-dados.js";
import { chefesPossiveis, raidForaDoCatalogo } from "./raid.js";

// acha no catálogo o Pokémon de uma linha de novos-pokemons.js (nome do catálogo = nome na PokéAPI sem pontuação; as formas "padrão" usam o nome da espécie)
export function acharNovo(catalogo, slug) {
  const sk = chaveNome(slug), exato = catalogo.find(p => chaveNome(p.nome) === sk);
  if (exato) return exato;
  return catalogo.find(p => { const k = chaveNome(p.nome); return sk.startsWith(k) && ["standard", "solo"].includes(sk.slice(k.length)); }) || null;
}

// Devolve {linhas, avisos}: o que cada missão exige de novo, onde cada Pokémon novo entrou e o que está fora do lugar.
export function conferirMissoes(catalogo, novos = []) {
  const achados = novos.map(n => ({...n, p: acharNovo(catalogo, n.slug)})), presentes = achados.filter(a => a.p), ausentes = achados.filter(a => !a.p);
  const ids = new Set(presentes.map(a => a.p.id)), avisos = [], linhas = [];
  const emMissao = new Map(); // id do Pokémon novo -> títulos das missões em que ele conta
  for (const m of MISSOES) {
    const req = requisitos(m, catalogo), premio = acharEspecie(catalogo, m.nome), novosAqui = req.filter(p => ids.has(p.id));
    for (const p of novosAqui) { if (!emMissao.has(p.id)) emMissao.set(p.id, []); emMissao.get(p.id).push(m.titulo); }
    if (!premio) avisos.push(`Missão "${m.titulo}": o prêmio ${m.nome} não está no catálogo (a missão fica indisponível).`);
    else if (!req.length) avisos.push(`Missão "${m.titulo}": nenhum Pokémon exigido está no catálogo (fica indisponível).`);
    if (novosAqui.length) linhas.push(`${m.titulo} (${req.length} exigidos): + ${novosAqui.map(p => p.nome).join(", ")}`);
  }
  const raid = chefesPossiveis(catalogo), raidNovos = raid.filter(p => ids.has(p.id));
  for (const a of presentes) {
    const missoes = emMissao.get(a.p.id) || [], naRaid = raid.some(r => r.id === a.p.id);
    if (!missoes.length && !naRaid) avisos.push(`${a.p.nome} não entrou em nenhuma missão nem na Raid.`);
    if (ehLendario(a.p.nome) && !naRaid && !missoes.length) avisos.push(`${a.p.nome} é lendário mas não está na Raid (nem é de missão).`);
    else if (!ehLendario(a.p.nome) && ehLendarioOuMitico(a.p.nome)) avisos.push(`${a.p.nome} está sendo tratado como lendário e fica fora das missões de tipo.`);
    else if (!ehLendarioOuMitico(a.p.nome) && !missoes.some(t => t.startsWith("Mestre do tipo"))) avisos.push(`${a.p.nome} não entrou em nenhuma missão de tipo (confira os tipos).`);
  }
  if (raidNovos.length) linhas.push(`Raid (chefes possíveis): + ${raidNovos.map(p => p.nome).join(", ")}`);
  if (ausentes.length) avisos.push(`Ainda não estão no catálogo (rode "Adicionar os Pokémon novos"): ${ausentes.map(a => a.rotulo).join(", ")}.`);
  const fora = raidForaDoCatalogo(catalogo);
  if (fora.length) linhas.push(`Lendários da Raid que ainda não estão no catálogo: ${fora.join(", ")}.`);
  return {linhas, avisos, novosNoCatalogo: presentes.length};
}
