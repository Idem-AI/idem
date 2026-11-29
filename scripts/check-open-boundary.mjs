/**
 * Garde la frontière entre le dépôt ouvert `idem` et le code privé (plan du 29/11/2026, fichier 09 § 4).
 *
 * L'offre institutionnelle (iJury, iÉlan, iPont, iSceau, iPrépa) et l'infrastructure de production vivent dans
 * des dépôts privés, sous licence propriétaire : `idem-competitions` et `idem-infra`. Le dépôt ouvert n'en reçoit
 * rien ; c'est le privé qui CONSOMME l'ouvert (passerelles HTTP, paquets `@idem/shared-*`), jamais l'inverse.
 *
 * Ce contrôle échoue si un fichier suivi par git :
 *   - importe ou requiert un paquet `@idem-private/*` ;
 *   - importe un chemin qui passe par `idem-competitions` ou `idem-infra` ;
 *   - déclare dans un `package.json` une dépendance `@idem-private/*` ou pointant vers ces dépôts.
 *
 * Usage : npm run check:open-boundary
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PRIVATE_REPOS = ['idem-competitions', 'idem-infra'];
const PRIVATE_SCOPE = '@idem-private/';
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|vue|svelte)$/;

const files = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  .split('\n')
  .filter(Boolean)
  .filter((f) => !f.startsWith('node_modules/') && f !== 'scripts/check-open-boundary.mjs');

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

const isPrivate = (spec) => spec.startsWith(PRIVATE_SCOPE) || PRIVATE_REPOS.some((repo) => spec.split(/[\\/]/).includes(repo) || spec.includes(`/${repo}.git`) || spec.includes(`${repo}#`));

const problems = [];
for (const file of files) {
  let source;
  try {
    source = readFileSync(join(ROOT, file), 'utf8');
  } catch {
    continue; // fichier supprimé localement, lien cassé
  }
  if (CODE.test(file)) {
    for (const spec of specifiers(source)) if (isPrivate(spec)) problems.push(`${file} : importe « ${spec} »`);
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
  console.error('Le code privé consomme l’ouvert (HTTP, paquets @idem/shared-*), jamais l’inverse (PLAN fichier 09).');
  process.exit(1);
}
console.log(`✓ check:open-boundary — ${files.length} fichiers suivis, aucune dépendance vers le code privé.`);
