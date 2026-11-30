#!/usr/bin/env node
/**
 * Decide whether the next 0.x beta release must start a new minor line.
 *
 * Nx Release always resolves the bump to `prerelease` when the current
 * version is a prerelease (0.4.0-beta.19 → 0.4.0-beta.20), whatever the
 * commit types. Our beta policy (README → Versioning rules) is:
 *
 *   fix:, perf:                      → prerelease  (0.4.0-beta.19 → 0.4.0-beta.20)
 *   feat:, feat!:, BREAKING CHANGE:  → preminor    (0.4.0-beta.19 → 0.5.0-beta.0)
 *
 * This script prints `preminor` when any commit since the current release
 * tag that touches a released package is a `feat` or a breaking change.
 * Otherwise it prints nothing, and the workflow lets Nx decide (prerelease
 * or no release). It only looks at a subset of the commits Nx considers, so
 * it can raise the bump level but never trigger a release Nx would skip.
 *
 * Applies only to 0.x prereleases. For stable versions (and 1.x+
 * prereleases) it prints nothing and Nx's own logic is used unchanged.
 *
 * Usage: node .github/scripts/resolve-beta-specifier.mjs [fromRef]
 *   fromRef defaults to the tag of the current version (`v<version>`).
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Released packages (nx.json → release.projects). They depend only on each
// other, so their directories cover every file that can affect them.
const RELEASED_PATHS = ['packages/client', 'packages/rcml', 'packages/sdk'];

// Released projects that depend on each released project (package.json deps).
const DEPENDENTS = { rcml: ['client', 'sdk'], client: ['sdk'], sdk: [] };

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });

const version = JSON.parse(readFileSync('packages/sdk/package.json', 'utf8')).version;
const isZeroPrerelease = /^0\.\d+\.\d+-/.test(version);

if (!isZeroPrerelease) process.exit(0);

const fromRef = process.argv[2] ?? `v${version}`;

try {
  git('rev-parse', '--verify', '--quiet', `${fromRef}^{commit}`);
} catch {
  console.error(`resolve-beta-specifier: ref "${fromRef}" not found; leaving the bump to Nx.`);
  process.exit(0);
}

// Each record: RS, message, US, then the changed file names.
const log = git(
  'log', '--no-merges', '--name-only', '--format=%x1e%B%x1f',
  `${fromRef}..HEAD`, '--', ...RELEASED_PATHS
);
const commits = log
  .split('\x1e')
  .filter((record) => record.trim())
  .map((record) => {
    const [message, files = ''] = record.split('\x1f');

    return { message: message.trim(), files: files.split('\n').filter(Boolean) };
  });

const HEADER = /^(?<type>[a-z]+)(?:\((?<scope>[^)]*)\))?(?<bang>!)?:/i;
const BREAKING_FOOTER = /^BREAKING[ -]CHANGE:/m;

/** Released projects affected by a commit: owners of its files plus their dependents. */
function affectedProjects(files) {
  const affected = new Set();

  for (const file of files) {
    const project = RELEASED_PATHS.find((p) => file.startsWith(`${p}/`))?.slice('packages/'.length);

    if (project) for (const p of [project, ...DEPENDENTS[project]]) affected.add(p);
  }

  return affected;
}

// Mirrors Nx (useCommitScope: true, the default): a commit only raises the
// bump level for a project when it has no scope or is scoped to that
// project; a commit scoped to another project counts as a patch at most.
const triggering = commits.filter(({ message, files }) => {
  const header = HEADER.exec(message);

  if (!header) return false;

  const isMinorOrBreaking =
    header.groups.type.toLowerCase() === 'feat' ||
    header.groups.bang === '!' ||
    BREAKING_FOOTER.test(message);

  if (!isMinorOrBreaking) return false;

  const scopes = (header.groups.scope ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const affected = affectedProjects(files);

  return scopes.length === 0 ? affected.size > 0 : scopes.some((s) => affected.has(s));
});

if (triggering.length > 0) {
  console.error(`resolve-beta-specifier: ${triggering.length} feat/breaking commit(s) since ${fromRef}:`);

  for (const { message } of triggering) console.error(`  - ${message.split('\n')[0]}`);

  console.log('preminor');
}
