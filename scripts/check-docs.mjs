#!/usr/bin/env node
// Checks that the English, Japanese, and Chinese READMEs, the Agent Skill, and llms.txt agree with each
// other and with the package: versions, links, code blocks, inline code, API names, the README API
// reference against the public API, and relative link targets.
// Usage: node scripts/check-docs.mjs  (no dependencies; exits non-zero with one line per problem)
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const problems = [];
const problem = (file, message) => problems.push(`${file}: ${message}`);

const pkg = JSON.parse(read('Packages/com.tik-choco.mistlib/package.json'));
const engine = read('Packages/com.tik-choco.mistlib/Runtime/API/MistVersion.cs').match(/Engine\s*=\s*"([^"]+)"/)[1];
// enum name -> Map(member -> value), from the package source.
const enums = Object.fromEntries([...read('Packages/com.tik-choco.mistlib/Runtime/API/MistEvent.cs')
  .matchAll(/enum\s+(\w+)[^{]*\{([^}]*)\}/g)]
  .map((m) => [m[1], new Map([...m[2].matchAll(/(\w+)\s*=\s*(\d+)/g)].map((x) => [x[1], Number(x[2])]))]));
const eventNames = [...enums.MistEventType.keys()];
const publicTypes = new Set([...fs.readdirSync(path.join(root, 'Packages/com.tik-choco.mistlib/Runtime/API'))
  .filter((f) => f.endsWith('.cs'))
  .flatMap((f) => [...read(`Packages/com.tik-choco.mistlib/Runtime/API/${f}`)
    .matchAll(/public\s+(?:sealed\s+|static\s+)*(?:class|enum|struct)\s+(\w+)/g)].map((m) => m[1]))]);

const readmes = ['README.md', 'README.ja.md', 'README.zh.md'];
const skillDir = 'skills/mistlib-unity';
const skillFiles = [`${skillDir}/SKILL.md`,
  ...fs.readdirSync(path.join(root, skillDir, 'references')).map((f) => `${skillDir}/references/${f}`)];
const allDocs = [...readmes, ...skillFiles, 'AGENTS.md', 'COMPATIBILITY.md', 'eval/README.md'];

const codeBlocks = (text) => [...text.matchAll(/^```(\w*)\n([\s\S]*?)^```/gm)].map((m) => ({ lang: m[1], body: m[2] }));
const prose = (text) => text.replace(/^```\w*\n[\s\S]*?^```/gm, '');
const versions = (text) => new Set(text.match(/\b\d+\.\d+\.\d+(?:-beta\.\d+)?\b/g) ?? []);
const inlineCode = (text) => new Set([...prose(text).matchAll(/`([^`\n]+)`/g)].map((m) => m[1]));
const links = (text) => [...prose(text).matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]);
const headings = (text) => (prose(text).match(/^#{2,3} /gm) ?? []).length;
const diff = (a, b) => [...a].filter((x) => !b.has(x));

// Links that differ only by language: README language switches, same-page anchors, and the
// localized READMEs or anchors of mistlib-examples.
function comparableLinks(text) {
  return new Set(links(text)
    .filter((u) => !u.startsWith('#') && !/^README(\.\w+)?\.md$/.test(u))
    .map((u) => u.replace(/\/blob\/main\/README(\.[\w-]+)?\.md/, '').replace(/^(https:\/\/github\.com\/[^#]+)#.*$/, '$1'))
    .map((u) => u.replace(/^(?!https?:)([^#]*)#.*$/, '$1')));
}

// 1. The three READMEs carry the same facts.
const docs = Object.fromEntries(readmes.map((f) => [f, read(f)]));
const [en, ...translations] = readmes;
for (const file of translations) {
  const a = docs[en], b = docs[file];
  if (headings(a) !== headings(b)) problem(file, `has ${headings(b)} sections, ${en} has ${headings(a)}`);
  const ca = codeBlocks(a), cb = codeBlocks(b);
  if (ca.length !== cb.length) problem(file, `has ${cb.length} code blocks, ${en} has ${ca.length}`);
  ca.forEach((block, i) => {
    if (cb[i] && cb[i].body !== block.body) problem(file, `code block ${i + 1} differs from ${en}`);
  });
  for (const [what, fn] of [['versions', versions], ['inline code', inlineCode], ['links', comparableLinks]]) {
    const missing = diff(fn(a), fn(b)), extra = diff(fn(b), fn(a));
    if (missing.length) problem(file, `${what} missing compared with ${en}: ${missing.join(', ')}`);
    if (extra.length) problem(file, `${what} not in ${en}: ${extra.join(', ')}`);
  }
  const anchors = (t) => links(t).filter((u) => u.startsWith('#')).length;
  if (anchors(a) !== anchors(b)) problem(file, `has ${anchors(b)} same-page links, ${en} has ${anchors(a)}`);
}

// 2. Package facts appear where they must.
const installUrl = docs[en].match(/"com\.tik-choco\.mistlib":\s*"([^"]+)"/)?.[1];
if (!installUrl) problem(en, 'no Git URL in the manifest example');
const skill = read(`${skillDir}/SKILL.md`);
const front = skill.match(/^---\nname: ([\w-]+)\ndescription: (.+)\n---\n/);
if (!front) problem(`${skillDir}/SKILL.md`, 'missing front matter with name and description');
else {
  if (front[1] !== path.basename(skillDir)) problem(`${skillDir}/SKILL.md`, `name ${front[1]} does not match its directory`);
  if (front[2].length > 1024) problem(`${skillDir}/SKILL.md`, 'description is longer than 1024 characters');
}
const compatibility = read('COMPATIBILITY.md');
const examplesEngine = compatibility.match(/mistlib-examples\][^|]*\|\s*(\d+\.\d+\.\d+(?:-beta\.\d+)?)/)?.[1];
if (!examplesEngine) problem('COMPATIBILITY.md', 'no engine version for mistlib-examples in "Related releases"');
for (const file of [...readmes, `${skillDir}/SKILL.md`]) {
  const text = file in docs ? docs[file] : skill;
  for (const needle of [pkg.version, engine, examplesEngine, installUrl, 'MistClient', 'MistEngine',
    file in docs ? 'skills/mistlib-unity/SKILL.md' : null, 'eval/browser_peer.html']) {
    if (needle && !text.includes(needle)) problem(file, `does not mention ${needle}`);
  }
}
if (pkg.version !== engine) problem('package.json', `version ${pkg.version} differs from engine ${engine}`);

// 3. The skill states nothing the READMEs and COMPATIBILITY.md do not.
const known = new Set([...readmes.flatMap((f) => [...versions(docs[f])]), ...versions(compatibility)]);
for (const file of skillFiles) {
  const text = read(file);
  for (const v of versions(text)) if (!known.has(v)) problem(file, `version ${v} is not in the READMEs or COMPATIBILITY.md`);
  for (const m of text.matchAll(/\b(MistEventType|MistDeliveryMethod)\.(\w+)/g)) {
    if (!enums[m[1]].has(m[2])) problem(file, `unknown ${m[1]}.${m[2]}`);
  }
  // "2 `PeerConnected`" and "`PeerConnected` (2)" must carry the package's value.
  for (const m of text.matchAll(/\b(\d+) `(\w+)`|`(\w+)` \((\d+)\)/g)) {
    const [name, value] = m[2] ? [m[2], Number(m[1])] : [m[3], Number(m[4])];
    for (const [enumName, members] of Object.entries(enums)) {
      if (members.has(name) && members.get(name) !== value) {
        problem(file, `${enumName}.${name} is ${members.get(name)}, not ${value}`);
      }
    }
  }
  for (const block of codeBlocks(text).filter((b) => b.lang === 'csharp')) {
    for (const m of block.body.matchAll(/\bnew (Mist\w+)|\b(Mist\w+)\./g)) {
      const type = m[1] ?? m[2];
      if (!publicTypes.has(type)) problem(file, `C# uses ${type}, which the package does not define`);
    }
  }
}
// The skill's event table must list every event with the package's value.
for (const enumName of ['MistEventType', 'MistDeliveryMethod']) {
  for (const [name, value] of enums[enumName]) {
    if (!skill.includes(`${value} \`${name}\``)) problem(`${skillDir}/SKILL.md`, `does not list ${enumName} ${value} \`${name}\``);
  }
}

// 4. The README API reference names every public member of the package API.
const apiSection = prose(docs[en]).match(/^## API reference\n([\s\S]*?)(?=^## )/m)?.[1];
if (!apiSection) problem(en, 'no "## API reference" section');
else {
  const apiCode = [...apiSection.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]).join('\n');
  const apiDir = 'Packages/com.tik-choco.mistlib/Runtime/API';
  for (const f of fs.readdirSync(path.join(root, apiDir)).filter((x) => x.endsWith('.cs'))) {
    const source = read(`${apiDir}/${f}`);
    const members = [
      // types, then methods, properties, events, fields, and constants (constructors do not match)
      ...[...source.matchAll(/public\s+(?:sealed\s+|static\s+)*(?:class|enum|struct)\s+(\w+)/g)].map((m) => m[1]),
      ...[...source.matchAll(/public\s+(?:static\s+|const\s+|readonly\s+|event\s+)*[\w.<>\[\],?]+\s+(\w+)\s*(?:[({;=]|$)/gm)].map((m) => m[1]),
    ];
    for (const name of new Set(members)) {
      if (!new RegExp(`\\b${name}\\b`).test(apiCode)) problem(en, `API reference does not mention ${name} (${apiDir}/${f})`);
    }
  }
}

// 5. llms.txt states the same versions, install URL, and entry points, and its repository links exist.
const llms = read('llms.txt');
for (const needle of [pkg.version, engine, examplesEngine, installUrl, 'MistClient', 'MistEngine']) {
  if (needle && !llms.includes(needle)) problem('llms.txt', `does not mention ${needle}`);
}
for (const v of versions(llms)) if (!known.has(v)) problem('llms.txt', `version ${v} is not in the READMEs or COMPATIBILITY.md`);
for (const m of llms.matchAll(/https:\/\/github\.com\/tik-choco-lab\/mistlib-unity\/blob\/main\/([^)#\s]+)(#[^)\s]+)?/g)) {
  if (!fs.existsSync(path.join(root, m[1]))) problem('llms.txt', `links to missing file ${m[1]}`);
  if (m[2] === '#api-reference' && !apiSection) problem('llms.txt', 'links to a missing API reference');
}
for (const m of llms.matchAll(/`just ([\w-]+)/g)) {
  if (!new RegExp(`^${m[1]}\\b`, 'm').test(read('Justfile'))) problem('llms.txt', `names missing recipe just ${m[1]}`);
}

// 6. Relative links resolve.
for (const file of allDocs) {
  for (const target of links(read(file))) {
    if (/^(https?:|mailto:|#)/.test(target)) continue;
    const resolved = path.join(root, path.dirname(file), decodeURIComponent(target.split('#')[0]));
    if (!fs.existsSync(resolved)) problem(file, `broken link ${target}`);
  }
}

if (problems.length) {
  for (const p of problems) console.error(p);
  console.error(`docs check failed: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log(`docs check passed: ${readmes.length} READMEs, ${skillFiles.length} skill files, llms.txt, and the API reference agree ` +
  `(package ${pkg.version}, engine ${engine}, mistlib-examples engine ${examplesEngine})`);
