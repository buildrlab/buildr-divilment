// Builds the game and puts it on the gh-pages branch, which GitHub Pages serves.
import { execSync } from 'child_process'; import { mkdtempSync, cpSync, writeFileSync } from 'fs'; import { tmpdir } from 'os'; import { join } from 'path';
const sh = (c, cwd) => execSync(c, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim(); sh('npm run build'); const url = sh('git remote get-url origin'), rev = sh('git rev-parse --short HEAD'), name = sh('git config user.name'), mail = sh('git config user.email');
const d = mkdtempSync(join(tmpdir(), 'pages-')); cpSync('dist', d, { recursive: true }); writeFileSync(join(d, '.nojekyll'), '');
for (const c of ['git init -q -b gh-pages', `git config user.name "${name}"`, `git config user.email "${mail}"`, 'git add -A', `git commit -q -m "Site from ${rev}" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"`, `git push -q -f ${url} gh-pages`]) sh(c, d); console.log('published', rev);
