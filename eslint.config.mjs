import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";

const config = [{ ignores: [".next/**", ".data/**", "next-env.d.ts", "public/sw.js"] }, ...next, ...ts];
export default config;
