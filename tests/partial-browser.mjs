// Standalone smoke test. Bundle real UI with synthetic reports and no network client.
import { build } from 'esbuild';
import { statSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const folder = mkdtempSync(join(tmpdir(), 'partial-ui-'));
const file = join(folder, 'test.html');
await build({
  entryPoints: ['tests/partial-browser.jsx'], bundle: true, outfile: join(folder, 'test.js'),
  define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' },
  loader: { '.jpeg': 'dataurl', '.svg': 'dataurl', '.png': 'dataurl' },
  plugins: [{ name: 'synthetic', setup(builder) {
    builder.onResolve({ filter: /aradhya-logo.jpeg$/ }, () => ({ path: join(process.cwd(),'public','aradhya-logo.jpeg') }));
    builder.onResolve({ filter: /\/(api|context\/AppContext)$/ }, ({ path }) => ({ path, namespace: 'mock' }));
    builder.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({
      contents: 'export const useApp = () => window.app; export const api = window.mockApi ||= {};'
    }));
  } }],
});
writeFileSync(file, '<link rel="stylesheet" href="test.css"><body><div id="root"></div><script src="test.js"></script>');
const printFile = join(folder, "print.pdf");
const html = execFileSync(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless', '--print-to-pdf=' + printFile, '--disable-background-networking', '--no-first-run', '--disable-gpu',
  '--user-data-dir=' + join(folder, 'profile'), '--virtual-time-budget=15000', '--dump-dom', pathToFileURL(file).href,
], { encoding: 'utf8', timeout: 45000, windowsHide: true, stdio: ['ignore','pipe','ignore'] });
console.log(html.match(/data-outcome="[^"]+"/)?.[0] || html.slice(-350));
if (statSync(printFile).size < 1000) throw Error('Empty print');
if (!html.includes('data-outcome="PASS')) process.exitCode = 1;
