import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const files = readdirSync('public/assets', { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile());
assert.ok(files.length, 'Missing runtime assets');
function verify(source, output) {
  assert.ok(readFileSync(source).equals(readFileSync(output)), 'Distribution mismatch: ' + output);
}
for (const file of files) {
  const path = join(file.parentPath, file.name);
  verify(path, join('dist', path.slice('public/'.length)));
}
verify('CREDITS.md', 'dist/CREDITS.md');
verify('node_modules/three/LICENSE', 'dist/licenses/three.txt');
verify('node_modules/@dimforge/rapier3d-compat/LICENSE', 'dist/licenses/rapier.txt');
assert.ok(!existsSync('dist/tests'), 'Development fixtures in output');
console.log('Verified ' + files.length + ' asset copies, credits and both engine notices.');
