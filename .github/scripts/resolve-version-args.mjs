#!/usr/bin/env node
/**
 * Print the arguments the release workflow passes to `nx release version`.
 *
 *   (nothing)               stable version — Nx derives the bump from
 *                           conventional commits on its own.
 *   --preid <id>            prerelease (e.g. 0.4.0-beta.19). Without a preid
 *                           Nx only accepts stable `v*` tags as the current
 *                           version, falls back to package.json and diffs
 *                           against the first commit, so every push would be
 *                           releasable. With it, Nx bumps the prerelease
 *                           counter (0.4.0-beta.19 → 0.4.0-beta.20) or skips
 *                           the release when nothing releasable changed.
 *   preminor --preid <id>   0.x prerelease with a `feat` or breaking commit
 *                           since the current tag (0.4.0-beta.19 →
 *                           0.5.0-beta.0). Nx always resolves a prerelease
 *                           bump to `prerelease`, so the new minor line has to
 *                           be requested explicitly (README → Versioning rules).
 *
 * The feat/breaking detection mirrors Nx Release 22.7
 * (nx/src/command-line/release/utils/git.js, shared.js, semver.js):
 *
 *   - header: Nx's ConventionalCommitRegex on the subject, unanchored, with
 *     `: ` after the type; the type is matched case-sensitively against the
 *     (lowercase) type table, so `Feat:` is not a feature;
 *   - breaking: `!` in the header or `BREAKING CHANGE:` anywhere in the body;
 *   - a body containing "This reverts commit <sha>." turns the commit into a
 *     `revert`;
 *   - relevance: the commit changes files of a released project or of a
 *     released project it depends on (transitively);
 *   - scope (useCommitScope: true): an unscoped commit, or one scoped to an
 *     affected project, counts in full; a commit scoped to another project
 *     counts as a patch at most.
 *
 * One deliberate extension: scopes are split on `/` as well as `,`, because
 * this repo uses `feat(client/rcml): …`; Nx would treat that as scoped to
 * neither project. Such a commit is still releasable to Nx (as a patch), so
 * `preminor` is only ever printed when Nx would release anyway — the script
 * can raise the bump level but never cause a release Nx would skip.
 *
 * Usage: node .github/scripts/resolve-version-args.mjs [fromRef]
 *   fromRef defaults to the tag of the current version (`v<version>`).
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const git = (...args) =>
  execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
const warn = (message) => console.error(`resolve-version-args: ${message}`);

// ── Released projects and their dependency graph ─────────────────────────────

const releasedNames = readJson('nx.json').release.projects;

/** All workspace packages: Nx project name → { root, packageName, deps }. */
const workspace = new Map();

for (const dir of readdirSync('packages')) {
  const root = `packages/${dir}`;

  if (!existsSync(`${root}/project.json`) || !existsSync(`${root}/package.json`)) continue;

  const pkg = readJson(`${root}/package.json`);

  workspace.set(readJson(`${root}/project.json`).name, {
    root,
    packageName: pkg.name,
    deps: Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies }),
  });
}

const projectByPackageName = new Map(
  [...workspace].map(([name, { packageName }]) => [packageName, name])
);

/** Released projects that (transitively) depend on `project`, including itself. */
function withReleasedDependents(project) {
  const result = new Set([project]);
  let grew = true;

  while (grew) {
    grew = false;

    for (const [name, { deps }] of workspace) {
      if (result.has(name)) continue;
      if (deps.some((dep) => result.has(projectByPackageName.get(dep)))) {
        result.add(name);
        grew = true;
      }
    }
  }

  return new Set([...result].filter((name) => releasedNames.includes(name)));
}

// Every workspace project a released project depends on (transitively) can
// affect it, so watch all of their roots.
const watched = new Map(); // root → released projects affected by changes there

for (const [name, { root }] of workspace) {
  const affected = withReleasedDependents(name);

  if (affected.size > 0) watched.set(root, affected);
}

// ── Version → args ───────────────────────────────────────────────────────────

const version = readJson(`${workspace.get(releasedNames[0]).root}/package.json`).version;
const prerelease = /^(?<major>\d+)\.\d+\.\d+-(?<preid>[0-9A-Za-z-]+)\.\d+$/.exec(version);

if (!prerelease) process.exit(0);

const { major, preid } = prerelease.groups;
const preidArgs = `--preid ${preid}`;

if (major !== '0') {
  console.log(preidArgs);
  process.exit(0);
}

const fromRef = process.argv[2] ?? `v${version}`;

try {
  git('rev-parse', '--verify', '--quiet', `${fromRef}^{commit}`);
} catch {
  warn(`ref "${fromRef}" not found; not checking for a new minor line.`);
  console.log(preidArgs);
  process.exit(0);
}

// Records: RS, subject, US, body, US, then the changed file names.
const log = git(
  'log', '--no-merges', '--name-only', '--format=%x1e%s%x1f%b%x1f',
  `${fromRef}..HEAD`, '--', ...watched.keys()
);
const commits = log
  .split('\x1e')
  .filter((record) => record.trim())
  .map((record) => {
    const [subject, body, files = ''] = record.split('\x1f');

    return { subject, body, files: files.split('\n').filter(Boolean) };
  });

// Copied from Nx (utils/git.js).
const CONVENTIONAL_COMMIT = /(?<type>[a-z]+)(\((?<scope>.+)\))?(?<breaking>!)?: (?<description>.+)/i;
const REVERT_HASH = /This reverts commit (?<hash>[\da-f]{40})./m;

const triggering = commits.filter(({ subject, body, files }) => {
  const header = CONVENTIONAL_COMMIT.exec(subject);
  const type = REVERT_HASH.test(body) ? 'revert' : (header?.groups.type ?? '__INVALID__');
  const isBreaking = Boolean(header?.groups.breaking) || body.includes('BREAKING CHANGE:');

  if (type !== 'feat' && !isBreaking) return false;

  const affected = new Set();

  for (const file of files) {
    for (const [root, projects] of watched) {
      if (file.startsWith(`${root}/`)) for (const p of projects) affected.add(p);
    }
  }

  const scopes = (header?.groups.scope ?? '').split(/[,/]/).map((s) => s.trim()).filter(Boolean);

  return scopes.length === 0 ? affected.size > 0 : scopes.some((s) => affected.has(s));
});

if (triggering.length > 0) {
  warn(`${triggering.length} feat/breaking commit(s) since ${fromRef} start a new minor line:`);

  for (const { subject } of triggering) console.error(`  - ${subject}`);

  console.log(`preminor ${preidArgs}`);
} else {
  console.log(preidArgs);
}
