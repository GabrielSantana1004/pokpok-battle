// Gera o sw.js a partir de sw-modelo.js: lista todos os arquivos do jogo para ficarem guardados no aparelho e calcula uma versão
// (se qualquer arquivo mudar, a versão muda e o aparelho baixa tudo de novo). RODE ESTE COMANDO SEMPRE QUE ALTERAR ARQUIVOS DO JOGO:
//   node gerar-sw.mjs
import { readdirSync, statSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative, sep } from "node:path";

const IGNORAR = /^(teste-.*\.mjs|auditar-novos\.mjs|adicionar-novos\.(html|js)|atualizar-tudo\.(html|js)|atualizador\.js|missoes-conferir\.js|novos-pokemons\.js|\.cache-auditoria|auditoria|simulacao|gerar-sw\.mjs|sw-modelo\.js|sw\.js|.*\.md|\.gitignore|\.git|node_modules)$/;
const arquivos = [];
(function varrer(pasta) {
  for (const nome of readdirSync(pasta)) {
    if (IGNORAR.test(nome)) continue;
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) varrer(caminho); else arquivos.push(relative(".", caminho).split(sep).join("/"));
  }
})(".");
arquivos.sort();
const hash = createHash("sha1");
for (const a of arquivos) { hash.update(a); hash.update(readFileSync(a)); }
const versao = hash.digest("hex").slice(0, 10);
const modelo = readFileSync("sw-modelo.js", "utf8");
writeFileSync("sw.js", modelo.replace("__VERSAO__", versao).replace("__ARQUIVOS__", JSON.stringify(["./", ...arquivos], null, 1)));
console.log(`sw.js gerado: versão ${versao}, ${arquivos.length} arquivos guardados para uso offline.`);
