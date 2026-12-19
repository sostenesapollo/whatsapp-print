#!/usr/bin/env node
// Gera todos os prints de uma pasta de conversas JSON.
// Uso: node gerar-lote.mjs <pasta-de-conversas> [pasta-de-saida]
// Ex.: node gerar-lote.mjs conversas/pote            → out/pote/
//      node gerar-lote.mjs conversas/pote ~/Desktop  → ~/Desktop/
import { chromium } from "playwright";
import { readFileSync, readdirSync, mkdirSync, existsSync } from "fs";
import { resolve, dirname, join, basename, isAbsolute } from "path";
import { fileURLToPath } from "url";
import { homedir } from "os";
import { gerarPrint } from "./generate.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));

function expand(p) {
  p = String(p || "").trim();
  return p.startsWith("~/") ? join(homedir(), p.slice(2)) : p;
}

const rawConv = process.argv[2];
if (!rawConv) {
  console.error("Uso: node gerar-lote.mjs <pasta-de-conversas> [pasta-de-saida]");
  process.exit(1);
}
const convDir = isAbsolute(expand(rawConv))
  ? expand(rawConv)
  : resolve(__dirname, expand(rawConv));
if (!existsSync(convDir)) {
  console.error(`Pasta não encontrada: ${convDir}`);
  process.exit(1);
}

const slug = basename(convDir);
const rawOut = process.argv[3] ? expand(process.argv[3]) : `out/${slug}`;
const outDir = isAbsolute(rawOut) ? rawOut : resolve(__dirname, rawOut);
mkdirSync(outDir, { recursive: true });

// Imagem relativa à pasta da conversa (ex.: fotos/fulana.jpg) tem prioridade;
// o resto (web/avatars/...) resolve pela raiz do whatsapp-print.
function fixPath(p) {
  if (!p) return p;
  const e = expand(p);
  if (isAbsolute(e)) return p;
  const relConv = resolve(convDir, e);
  return existsSync(relConv) ? relConv : p;
}

const files = readdirSync(convDir).filter((f) => f.endsWith(".json")).sort();
if (!files.length) {
  console.error(`Nenhum .json em ${convDir}`);
  process.exit(1);
}

const browser = await chromium.launch({ headless: true });
try {
  for (const f of files) {
    const jsonPath = join(convDir, f);
    let data;
    try {
      data = JSON.parse(readFileSync(jsonPath, "utf8"));
    } catch (e) {
      console.error(`JSON inválido: ${jsonPath} — ${e.message}`);
      process.exitCode = 1;
      continue;
    }
    data.foto = fixPath(data.foto);
    for (const m of data.mensagens || []) {
      if (m && m.imagem) m.imagem = fixPath(m.imagem);
    }
    const nomeSaida = basename(expand(data.saida || "")) || f.replace(/\.json$/, ".png");
    data.saida = join(outDir, nomeSaida);
    try {
      const out = await gerarPrint(data, { baseDir: __dirname, browser });
      console.log(`OK → ${out}`);
    } catch (e) {
      console.error(`FALHOU ${f}: ${e.message}`);
      process.exitCode = 1;
    }
  }
} finally {
  await browser.close();
}
