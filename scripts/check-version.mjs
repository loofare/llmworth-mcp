import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const src = readFileSync(new URL('../src/version.ts', import.meta.url), 'utf8');
const server = JSON.parse(readFileSync(new URL('../server.json', import.meta.url), 'utf8'));
const matches = [...src.matchAll(/VERSION = '([^']+)'/g)].map((m) => m[1]);

if (matches.length !== 1) {
  console.error('check-version: expected exactly one VERSION literal in src/version.ts');
  process.exit(1);
}
if (matches[0] !== pkg.version) {
  console.error(`check-version: src/version.ts has ${matches[0]} but package.json has ${pkg.version}`);
  process.exit(1);
}
if (server.version !== pkg.version || server.packages?.[0]?.version !== pkg.version) {
  console.error(
    `check-version: server.json has ${server.version}/${server.packages?.[0]?.version} but package.json has ${pkg.version}`,
  );
  process.exit(1);
}
console.log(`check-version: ok (${pkg.version}) across package.json, src/version.ts, server.json`);
