// Distribuição opcional para playtests sem servidor de assets.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { build } from 'vite';

const destination = process.argv[2] ?? 'qa-artifacts/FLOWSTATE-Voo-da-Arara.html';
const { output } = await build({
  configFile: false,
  logLevel: 'error',
  build: {
    write: false,
    target: 'es2022',
    modulePreload: false,
    rollupOptions: { input: 'src/main.ts', output: { inlineDynamicImports: true } },
  },
});
const script = output.find((item) => item.type === 'chunk' && item.isEntry);
const styles = output
  .filter((item) => item.fileName.endsWith('.css'))
  .map((item) => item.source)
  .join('\n');
if (!script || !styles) throw new Error('Falha ao empacotar JS ou CSS');
const deps = JSON.parse(readFileSync('package.json', 'utf8')).dependencies;
const licenses = Object.keys(deps)
  .map((name) => name + '\n' + readFileSync('node_modules/' + name + '/LICENSE', 'utf8'))
  .join('\n');

let html = readFileSync('index.html', 'utf8')
  .replace('</head>', () => '<style>' + styles + '</style></head>')
  .replace(
    '<script type="module" src="/src/main.ts"></script>',
    () => '<script type="module">' + script.code.replace(/<\/script/gi, '<\\/script') + '</script>',
  );
const mime = {
  svg: 'image/svg+xml',
  woff: 'font/woff',
  webp: 'image/webp',
  hdr: 'application/octet-stream',
};
html = html.replace(/\.?\/arara\/([\w-]+\.(\w+))/g, (_, file, ext) => {
  if (!mime[ext]) throw new Error('Tipo de arquivo desconhecido ' + file);
  return 'data:' + mime[ext] + ';base64,' + readFileSync('public/arara/' + file).toString('base64');
});
if (html.includes('/arara/') || html.includes('/src/main.ts'))
  throw new Error('Recurso externo no HTML');
mkdirSync(dirname(destination), { recursive: true });
writeFileSync(destination, html + '\n<!--\n' + licenses.replaceAll('-->', '-- >') + '\n-->\n');
console.log(destination);
