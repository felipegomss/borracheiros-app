// Gera os ícones do app a partir do desenho do pneu. Rode com `npm run icons`.
import { mkdirSync } from "node:fs";
import sharp from "sharp";

const YELLOW = "#ffc700";
const RUBBER = "#17150f";

/** Pneu visto de frente num quadro de 100x100; `scale` controla a folga até a borda. */
function icon(scale) {
  const treads = Array.from({ length: 20 }, (_, i) =>
    `<rect x="-3.6" y="-41" width="7.2" height="8" rx="1.4" transform="rotate(${i * 18})" fill="${RUBBER}"/>`).join("");
  const bolts = Array.from({ length: 5 }, (_, i) =>
    `<circle cx="0" cy="-10.5" r="2.5" transform="rotate(${i * 72})" fill="${RUBBER}"/>`).join("");
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <rect width="100" height="100" fill="${YELLOW}"/>
    <g transform="translate(50 50) scale(${scale})">
      ${treads}
      <circle r="36.5" fill="${RUBBER}"/>
      <circle r="29" fill="none" stroke="${YELLOW}" stroke-width="1.6" stroke-dasharray="9 5"/>
      <circle r="20" fill="${YELLOW}"/>
      ${bolts}
      <circle r="4.2" fill="${RUBBER}"/>
    </g></svg>`);
}

mkdirSync("public/icones", { recursive: true });
const png = (scale, size, file) => sharp(icon(scale), { density: 600 }).resize(size, size).png().toFile(`public/icones/${file}`);
await Promise.all([
  png(1.08, 192, "icone-192.png"),
  png(1.08, 512, "icone-512.png"),
  png(0.86, 512, "icone-maskable-512.png"),
  png(1.0, 180, "apple-touch-icon.png"),
  png(1.14, 48, "favicon-48.png"),
]);
console.log("ícones gerados em public/icones");
