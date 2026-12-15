import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const approved = JSON.parse(readFileSync('docs/media-sha256.json', 'utf8'));
function verifyMedia(root) {
  const names = readdirSync(root, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => relative(root, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .filter(name => root === 'public/assets' || !/^[^/]+\.(js|css)$/.test(name));
  assert.deepEqual(names.sort(), Object.keys(approved).sort(), 'Unexpected or missing media in ' + root);
  for (const name of names) {
    const digest = createHash('sha256').update(readFileSync(join(root, name))).digest('hex');
    assert.equal(digest, approved[name], 'Review source and license for ' + name);
  }
}
verifyMedia('public/assets');
verifyMedia('dist/assets');
function verify(source, output) {
  assert.ok(readFileSync(source).equals(readFileSync(output)), 'Distribution mismatch: ' + output);
}
verify('CREDITS.md', 'dist/CREDITS.md');
verify('node_modules/three/LICENSE', 'dist/licenses/three.txt');
verify('node_modules/@dimforge/rapier3d-compat/LICENSE', 'dist/licenses/rapier.txt');
assert.ok(!existsSync('dist/tests'), 'Development fixtures in output');
console.log('Verified ' + Object.keys(approved).length + ' asset copies, credits and both engine notices.');
