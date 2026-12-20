// Apply the reviewed compatibility patch once; fail closed on upstream drift.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const patch = path.join(root, 'patches/expo-modules-jsi-swift.patch');
const run = (args) => spawnSync('git', ['apply', ...args, patch], { cwd: root, encoding: 'utf8' });
if (run(['--reverse', '--check']).status === 0) process.exit(0);
const check = run(['--check']);
if (check.status !== 0) throw new Error('Swift compatibility patch does not match installed dependency. Review upstream changes before building.');
const result = run([]);
if (result.status !== 0) throw new Error('Swift compatibility patch failed.');
console.log('Applied reviewed Expo Swift compatibility patch.');
