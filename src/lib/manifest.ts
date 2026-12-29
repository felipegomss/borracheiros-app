/**
 * O app instalado no iPhone pode não herdar o login do Safari. Por isso o atalho
 * abre no link de convite: quem já entrou cai direto no início, e quem não entrou
 * escolhe o nome e põe a senha uma vez.
 */
export function buildManifest(startUrl: string) {
  return {
    id: "/",
    name: "Borracheiros App",
    short_name: "Borracheiros",
    description: "O app da viagem dos Borracheiros.",
    lang: "pt-BR",
    start_url: startUrl,
    scope: "/",
    display: "standalone",
    background_color: "#f1f3f1",
    theme_color: "#f1f3f1",
    icons: [
      { src: "/icones/icone-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icones/icone-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icones/icone-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
