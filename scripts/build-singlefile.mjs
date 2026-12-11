import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import esbuild from 'esbuild';
import {compile as compileTailwind} from 'tailwindcss';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const outHtmlPath = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(repoRoot, '../artifacts/file_generation/ttl=63d/output/splicer_v0.6.0.html');

fs.mkdirSync(path.dirname(outHtmlPath), {recursive: true});

// 1. Collect all Tailwind utility candidates from src/ and index.html
function collectFiles(dir, exts, out = []) {
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectFiles(full, exts, out);
    else if (exts.some((e) => entry.name.endsWith(e))) out.push(full);
  }
  return out;
}

const sourceFiles = [
  ...collectFiles(path.join(repoRoot, 'src'), ['.ts', '.tsx', '.css']),
  path.join(repoRoot, 'index.html'),
];
const candidates = new Set();
const tokenRe = /[A-Za-z0-9_!@:\-\[\]#/.%()]+/g;
for (const file of sourceFiles) {
  const txt = fs.readFileSync(file, 'utf-8');
  for (const m of txt.matchAll(tokenRe)) {
    candidates.add(m[0]);
  }
}

// 2. Compile Tailwind CSS v4 completely offline
const rawCss = fs.readFileSync(path.join(repoRoot, 'src/index.css'), 'utf-8');
const twRoot = path.join(repoRoot, 'node_modules/tailwindcss');
const compiledTw = await compileTailwind(rawCss, {
  loadStylesheet: async (id, base) => {
    if (id === 'tailwindcss') {
      const p = path.join(twRoot, 'index.css');
      return {path: p, base: twRoot, content: fs.readFileSync(p, 'utf-8')};
    }
    const p = path.resolve(base, id);
    return {path: p, base: path.dirname(p), content: fs.readFileSync(p, 'utf-8')};
  },
});
const compiledCss = compiledTw.build([...candidates]);

// 3. Bundle React 19 + Three.js + SPLICER v0.4.0 via esbuild
const result = await esbuild.build({
  entryPoints: [path.join(repoRoot, 'src/main.tsx')],
  bundle: true,
  write: false,
  format: 'iife',
  target: ['es2022'],
  minify: true,
  jsx: 'automatic',
  loader: {
    '.css': 'empty',
  },
  define: {
    'process.env.NODE_ENV': '"production"',
  },
});

const jsBundle = result.outputFiles[0].text;
const safeJs = jsBundle.replace(/<\/script>/gi, '<\\/script>');

// 4. Assemble 100% self-contained zero-CDN single-file HTML
const html = `<!doctype html>
<html lang="zh-Hant">
  <head>
    <meta charset="UTF-8" />
    <meta
      name="viewport"
      content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover"
    />
    <title>神剪手 SPLICER v0.6.0 — 杜比全景聲母帶典藏版</title>
    <meta name="description" content="你不是在打架，你是在「即時剪輯」一場失控的動作片。膠片剪刀剪輯現實，殺出瘋狂 AI 導演執導的片場。" />
    <meta name="theme-color" content="#07090f" />
    <link
      rel="icon"
      type="image/svg+xml"
      href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230b1416'/%3E%3Ccircle cx='10' cy='10' r='3.5' fill='none' stroke='%2334d399' stroke-width='2.2'/%3E%3Ccircle cx='10' cy='22' r='3.5' fill='none' stroke='%2334d399' stroke-width='2.2'/%3E%3Cline x1='13' y1='12' x2='24' y2='22' stroke='%2334d399' stroke-width='2.2' stroke-linecap='round'/%3E%3Cline x1='13' y1='20' x2='24' y2='10' stroke='%2334d399' stroke-width='2.2' stroke-linecap='round'/%3E%3C/svg%3E"
    />
    <style>
${compiledCss}
    </style>
  </head>
  <body class="bg-[#07090f] text-[#e6ebf2] antialiased overflow-hidden select-none touch-none">
    <div id="root"></div>
    <script>${safeJs}</script>
  </body>
</html>
`;

fs.writeFileSync(outHtmlPath, html, 'utf-8');
const kb = (Buffer.byteLength(html, 'utf-8') / 1024).toFixed(1);
console.log(`Built 100% self-contained HTML: ${outHtmlPath} (${kb} KB, CSS ${(compiledCss.length / 1024).toFixed(1)} KB)`);
