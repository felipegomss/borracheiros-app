// Gera os ícones do app: só o B do cabeçalho, na cor da etiqueta. Rode com `npm run icons`.
// Mudou o desenho? Muda também VERSAO: celular e service worker guardam o ícone pelo endereço.
import { readdirSync, rmSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const VERSAO = "b1";
const YELLOW = "#ffd21f";
const INK = "#15181f";
/** O "B" da Protest Strike, tirado da própria fonte: 560 de largura por 720 de altura, com a base em zero. */
const B =
  "M55 0V583L0 720H300Q421 720 476 671.5Q531 623 531 541Q531 488 511 445Q491 402 435 373V371Q503 349 531.5 306Q560 263 560 193Q560 100 492 50Q424 0 285 0ZM250 424H259Q304 424 324.5 441.5Q345 459 345 503Q345 548 324.5 565.5Q304 583 259 583H250ZM250 132H260Q310 132 333.5 150.5Q357 169 357 216Q357 264 333.5 282.5Q310 301 260 301H250Z";

/** `height` é quanto da altura do quadro a letra ocupa. */
function letter(height, { ink = INK, paper = YELLOW } = {}) {
  const scale = (100 * height) / 720;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    ${paper ? `<rect width="100" height="100" fill="${paper}"/>` : ""}
    <path transform="translate(50 50) scale(${scale} ${-scale}) translate(-294 -360)" fill="${ink}" d="${B}"/></svg>`);
}
const png = (svg, size) => sharp(svg, { density: 600 }).resize(size, size).png({ compressionLevel: 9, palette: true });

for (const file of readdirSync("public/icones")) rmSync(`public/icones/${file}`);
// O iPhone não aceita transparência: o fundo vai até a borda e ele mesmo arredonda.
const apple = await png(letter(0.64), 180).removeAlpha().toBuffer();
await Promise.all([
  png(letter(0.64), 192).toFile(`public/icones/${VERSAO}-192.png`),
  png(letter(0.64), 512).toFile(`public/icones/${VERSAO}-512.png`),
  // O Android recorta em círculo e só garante os 80% do meio.
  png(letter(0.52), 512).toFile(`public/icones/${VERSAO}-recorte-512.png`),
  // Na barra do Android só vale o contorno: o que não é transparente vira branco.
  png(letter(0.88, { ink: "#fff", paper: null }), 96).toFile(`public/icones/${VERSAO}-aviso-96.png`),
  png(letter(0.8), 48).toFile(`public/icones/${VERSAO}-48.png`),
]);
// Além da página, o iPhone procura estes dois endereços fixos.
for (const file of ["apple-touch-icon.png", "apple-touch-icon-precomposed.png"]) writeFileSync(`public/${file}`, apple);
writeFileSync(
  "src/lib/icones.ts",
  `// Gerado por scripts/icones.mjs. Não mexe à mão.
/** Muda junto com o desenho, pra nenhum aparelho ficar com o ícone velho guardado. */
export const ICONE = "/icones/${VERSAO}";
/** Vai dentro da página: a folha "Adicionar à Tela de Início" às vezes não baixa o arquivo e põe uma letra qualquer no lugar. */
export const ICONE_APPLE = "data:image/png;base64,${apple.toString("base64")}";
`,
);
console.log(`ícones ${VERSAO} gerados; o do iPhone tem ${apple.length} bytes`);
