import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/**
 * Verificador estático zero-dependência para CI/CD (GitHub Actions):
 * 1. Valida sintaxe de todos os arquivos .js/.mjs com `node --check`.
 * 2. Verifica se todos os imports relativos em `src/` apontam para arquivos existentes.
 * 3. Garante ausência de atribuições `innerHTML` inseguras em `src/`.
 * 4. Confirma que todos os IDs buscados por `getElementById` em `main.js` e `ModalManager.js` existem no `index.html`.
 * 5. Valida que todos os ativos listados em `sw.js` existem no disco e que todos os módulos `src/` estão no cache.
 */

const ROOT = process.cwd();
const errors = [];

function walkFiles(dir, extensions) {
  const results = [];
  if (!fs.existsSync(dir)) return results;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, extensions));
    } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

const jsFiles = [
  path.join(ROOT, "sw.js"),
  ...walkFiles(path.join(ROOT, "src"), [".js"]),
  ...walkFiles(path.join(ROOT, "tests"), [".js"]),
  ...walkFiles(path.join(ROOT, "scripts"), [".mjs", ".js"]),
].filter((file) => fs.existsSync(file));

// 1. Verificação de sintaxe JS
for (const file of jsFiles) {
  try {
    execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
  } catch (err) {
    errors.push(`Erro de sintaxe em ${path.relative(ROOT, file)}: ${err.stderr?.toString() || err.message}`);
  }
}

// 2. Imports relativos e prevenção de XSS (innerHTML)
const importPattern = /from\s+["'](\.\.?\/[^"']+)["']/g;
const srcJsFiles = walkFiles(path.join(ROOT, "src"), [".js"]);

for (const file of srcJsFiles) {
  const content = fs.readFileSync(file, "utf8");
  const relFile = path.relative(ROOT, file);

  if (/\.innerHTML\s*=/.test(content)) {
    errors.push(`Uso inseguro de innerHTML detectado em ${relFile}. Use createElement/textContent.`);
  }

  let match;
  while ((match = importPattern.exec(content)) !== null) {
    const resolved = path.resolve(path.dirname(file), match[1]);
    if (!fs.existsSync(resolved)) {
      errors.push(`Import quebrado em ${relFile}: "${match[1]}" não encontrado.`);
    }
  }
}

// 3. Integridade de DOM IDs entre index.html, src/main.js e src/ui/ModalManager.js
const indexHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const htmlIds = new Set([...indexHtml.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));

for (const rel of ["src/main.js", "src/ui/ModalManager.js"]) {
  const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
  for (const match of content.matchAll(/getElementById\("([^"]+)"\)/g)) {
    if (!htmlIds.has(match[1])) {
      errors.push(`ID "#${match[1]}" referenciado em ${rel} não existe no index.html.`);
    }
  }
}

// 4. Integridade do Service Worker (sw.js)
const swContent = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
const swAssets = [...swContent.matchAll(/"(\.\/[^"]+)"/g)].map((m) => m[1]);

for (const asset of swAssets) {
  if (asset === "./") continue;
  const full = path.join(ROOT, asset.slice(2));
  if (!fs.existsSync(full)) {
    errors.push(`Ativo listado no sw.js não existe no projeto: ${asset}`);
  }
}

const swAssetSet = new Set(swAssets);
for (const file of srcJsFiles) {
  const normalized = "./" + path.relative(ROOT, file).split(path.sep).join("/");
  if (!swAssetSet.has(normalized)) {
    errors.push(`Módulo ${normalized} está ausente do pré-cache APP_SHELL_ASSETS no sw.js.`);
  }
}

// 5. Validação de JSONs na raiz
for (const jsonName of ["package.json", "manifest.json"]) {
  const full = path.join(ROOT, jsonName);
  if (fs.existsSync(full)) {
    try {
      JSON.parse(fs.readFileSync(full, "utf8"));
    } catch (err) {
      errors.push(`JSON inválido em ${jsonName}: ${err.message}`);
    }
  }
}

if (errors.length > 0) {
  console.error("Falhas encontradas na verificação estática (lint):\n");
  for (const err of errors) {
    console.error(` - ${err}`);
  }
  process.exit(1);
}

console.log(`Lint OK: ${jsFiles.length} arquivos JS verificados, imports, DOM IDs e Service Worker consistentes.`);
