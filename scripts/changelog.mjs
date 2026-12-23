import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const FILE = 'CHANGELOG.md';
const text = readFileSync(FILE, 'utf8');

function fail(message) {
  console.error(`release: ${message}`);
  process.exit(1);
}

function section(name) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`## [${name}]`));
  if (start < 0) {
    fail(`no [${name}] section in ${FILE}`);
  }
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith('## ['));
  const body = rest.slice(0, end < 0 ? undefined : end).join('\n').trim();
  if (!body) {
    fail(`[${name}] section in ${FILE} is empty`);
  }
  return body;
}

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

function check() {
  section('Unreleased');
  if (git('branch', '--show-current') !== 'master') {
    fail('not on master');
  }
  git('fetch', 'origin', 'master');
  if (git('rev-list', '--count', 'HEAD..origin/master') !== '0') {
    fail('master is behind origin/master, pull first');
  }
}

function stamp() {
  section('Unreleased');
  const version = process.env.npm_new_version;
  if (!version) {
    fail('npm_new_version is not set, run this through npm version');
  }
  const date = new Date().toLocaleDateString('sv-SE');
  writeFileSync(FILE, text.replace(/^## \[Unreleased\].*$/m, `## [${version}] - ${date}`));
}

function notes() {
  console.log(section(JSON.parse(readFileSync('package.json', 'utf8')).version));
}

const command = { check, stamp, notes }[process.argv[2]];
if (!command) {
  fail('usage: node scripts/changelog.mjs check|stamp|notes');
}
command();
