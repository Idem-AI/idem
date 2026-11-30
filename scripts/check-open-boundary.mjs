/**
 * Garde la frontière entre le dépôt ouvert `idem` et le code privé (plan du 29/11/2026, fichier 09 § 4).
 *
 * Le code ouvert ne dépend jamais de code fermé : ce qui est propre à une édition hébergée passe par les points
 * d'extension du dépôt (compositeurs, `extensions/`), jamais par un import direct.
 *
 * Ce contrôle échoue si un fichier suivi par git (hors `private/` et hors modules d'extension) :
 *   - importe ou requiert un paquet `@idem-private/*` ;
 *   - importe un chemin qui passe par un dossier `private/` ou par un dépôt privé ;
 *   - déclare dans un `package.json` une dépendance `@idem-private/*` ou pointant vers ces dépôts.
 *
 * Usage : npm run check:open-boundary
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PRIVATE_REPOS = ['idem-competitions', 'idem-infra', 'idem-private'];
const PRIVATE_SCOPE = '@idem-private/';
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|vue|svelte)$/;

const files = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  .split('\n')
  .filter(Boolean)
  .filter((f) => !f.startsWith('node_modules/') && f !== 'scripts/check-open-boundary.mjs');

// Dans un dépôt qui porte aussi une édition hébergée : `private/` et les modules d'extension (leur version
// hébergée) ne sont pas du code ouvert — ils ne sont pas contrôlés ici.
const exportRules = join(ROOT, 'private', 'public-export.json');
const swapped = existsSync(exportRules) ? (JSON.parse(readFileSync(exportRules, 'utf8')).swap ?? []) : [];
const outsideOpen = (f) => f.startsWith('private/') || swapped.some((s) => (s.endsWith('/') ? f.startsWith(s) : f === s));
const openFiles = files.filter((f) => !outsideOpen(f));

/** Les spécificateurs importés d'un fichier de code : import/export from, import(), require(). */
function specifiers(source) {
  const out = [];
  const patterns = [
    /\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const re of patterns) for (const m of source.matchAll(re)) out.push(m[1]);
  return out;
}

/** Un import relatif qui mène dans `private/`. */
const intoPrivate = (file, spec) => spec.startsWith('.') && normalize(relative(ROOT, join(ROOT, dirname(file), spec))).startsWith('private/');
const isPrivate = (spec) => spec.startsWith(PRIVATE_SCOPE) || PRIVATE_REPOS.some((repo) => spec.split(/[\\/]/).includes(repo) || spec.includes(`/${repo}.git`) || spec.includes(`${repo}#`));

const problems = [];
for (const file of openFiles) {
  let source;
  try {
    source = readFileSync(join(ROOT, file), 'utf8');
  } catch {
    continue; // fichier supprimé localement, lien cassé
  }
  if (CODE.test(file)) {
    for (const spec of specifiers(source)) if (isPrivate(spec) || intoPrivate(file, spec)) problems.push(`${file} : importe « ${spec} »`);
  } else if (file.endsWith('package.json')) {
    let pkg;
    try {
      pkg = JSON.parse(source);
    } catch {
      continue;
    }
    for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
      for (const [name, version] of Object.entries(pkg[field] ?? {})) {
        if (name.startsWith(PRIVATE_SCOPE) || isPrivate(String(version))) problems.push(`${file} : ${field} « ${name}: ${version} »`);
      }
    }
  }
}

if (problems.length) {
  console.error(`✗ check:open-boundary — le dépôt ouvert dépend de code privé (${problems.length}) :`);
  for (const p of problems) console.error(`  - ${p}`);
  console.error('Le code ouvert ne dépend jamais du code fermé : passez par un point d’extension (compositeurs, extensions/).');
  process.exit(1);
}
console.log(`✓ check:open-boundary — ${openFiles.length} fichiers ouverts, aucune dépendance vers le code privé.`);
