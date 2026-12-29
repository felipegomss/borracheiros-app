/** A prévia usa outro banco dentro do mesmo Neon, pra teste nunca cair nos dados do grupo. */
export const PREVIEW_DATABASE = "previa";

/** @param {string | undefined} url */
export function databaseUrl(url) {
  if (!url || process.env.VERCEL_ENV !== "preview") return url;
  const preview = new URL(url);
  preview.pathname = `/${PREVIEW_DATABASE}`;
  return preview.toString();
}
