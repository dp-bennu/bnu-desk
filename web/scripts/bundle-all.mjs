import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dtrDir = path.resolve(__dirname, '..');
const projDir = path.resolve(dtrDir, '..');

const css = fs.readFileSync(path.join(dtrDir, 'public/style.css'), 'utf8');
const engineJs = fs.readFileSync(path.join(dtrDir, 'public/engine.js'), 'utf8');
const centralJs = fs.readFileSync(path.join(dtrDir, 'public/central-drive.js'), 'utf8');
const driveJs = fs.readFileSync(path.join(dtrDir, 'public/scoresheet-drive.js'), 'utf8');
const livestreamJs = fs.readFileSync(path.join(dtrDir, 'public/livestream-studio.js'), 'utf8');
const appJs = fs.readFileSync(path.join(dtrDir, 'public/app.js'), 'utf8');

// Load HTML shell from desk-html.ts
let deskTs = fs.readFileSync(path.join(dtrDir, 'app/desk-html.ts'), 'utf8');
let match = deskTs.match(/export default\s*(".*");/s);
let htmlShell;
if (match) {
  htmlShell = JSON.parse(match[1]);
} else {
  htmlShell = deskTs.replace(/^export default\s*"/, '').replace(/";?\s*$/, '').replace(/\\"/g, '"').replace(/\\n/g, '\n');
}

const logoPngPath = path.join(dtrDir, 'public/logo.png');
let logoDataUri = 'logo.png';
if (fs.existsSync(logoPngPath)) {
  const logoBase64 = fs.readFileSync(logoPngPath).toString('base64');
  logoDataUri = `data:image/png;base64,${logoBase64}`;
}

function bundle(route = '') {
  const shell = route ? htmlShell.replace('</body>', `<script>if (!location.hash || location.hash === '#' || location.hash === '#/') { location.hash = '${route}'; }</script></body>`) : htmlShell;
  return shell
    .replace('src="logo.png"', `src="${logoDataUri}"`)
    .replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${css}\n</style>`)
    .replace('<script src="engine.js"></script><script src="scoresheet-drive.js"></script><script src="central-drive.js"></script><script src="livestream-studio.js"></script><script src="app.js"></script>', () => `<script>\n${engineJs}\n\n${driveJs}\n\n${centralJs}\n\n${livestreamJs}\n\n${appJs}\n</script>`);
}
const bundledHtml = bundle();
const scoresheetHtml = bundle('/bien-ban');
const scoreboardHtml = bundle('/bam-diem');
const chieuDiemHtml = bundle('/chieu-diem');

const targets = [
  { file: path.join(projDir, 'index.html'), content: bundledHtml },
  { file: path.join(projDir, 'DTR-Tournament-Desk.html'), content: bundledHtml },
  { file: path.join(projDir, 'scoresheet.html'), content: scoresheetHtml },
  { file: path.join(projDir, 'scoreboard.html'), content: scoreboardHtml },
  { file: path.join(projDir, 'bam-diem.html'), content: scoreboardHtml },
  { file: path.join(projDir, 'chieu-diem.html'), content: chieuDiemHtml },

  // Dist Pages (Cloudflare Pages deploy target)
  { file: path.join(projDir, "dist-pages/index.html"), content: bundledHtml },
  { file: path.join(projDir, "dist-pages/DTR-Tournament-Desk.html"), content: bundledHtml },
  { file: path.join(projDir, "dist-pages/scoresheet.html"), content: scoresheetHtml },
  { file: path.join(projDir, "dist-pages/scoreboard.html"), content: scoreboardHtml },
  { file: path.join(projDir, "dist-pages/bam-diem.html"), content: scoreboardHtml },
  { file: path.join(projDir, "dist-pages/chieu-diem.html"), content: chieuDiemHtml },
  // Cloudflare pages deploy mirror
  { file: path.join(projDir, "cloudflare-pages-deploy/index.html"), content: bundledHtml },
  { file: path.join(projDir, "cloudflare-pages-deploy/DTR-Tournament-Desk.html"), content: bundledHtml },
  { file: path.join(projDir, "cloudflare-pages-deploy/scoresheet.html"), content: scoresheetHtml },
  { file: path.join(projDir, "cloudflare-pages-deploy/scoreboard.html"), content: scoreboardHtml },
  { file: path.join(projDir, "cloudflare-pages-deploy/bam-diem.html"), content: scoreboardHtml },
  { file: path.join(projDir, "cloudflare-pages-deploy/chieu-diem.html"), content: chieuDiemHtml },
];

const deployDirs = [path.join(projDir, "dist-pages"), path.join(projDir, "cloudflare-pages-deploy")];
const selectedTargets = targets.filter(t => path.dirname(t.file) === projDir || deployDirs.includes(path.dirname(t.file)) || process.argv.includes("--external-copies"));
for (const target of selectedTargets) {
  const scripts = [...target.content.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  if (!scripts.length) throw new Error(`Missing scripts: ${target.file}`);
  for (const [i, script] of scripts.entries()) new vm.Script(script[1], { filename: `${target.file}:script-${i}` });
}
for (const target of selectedTargets) {
  const targetDir = path.dirname(target.file);
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }
  fs.writeFileSync(target.file, target.content, 'utf8');
  console.log(`[OK] ${target.file}`);
}
console.log('All selected targets bundled and syntax-checked successfully.');
