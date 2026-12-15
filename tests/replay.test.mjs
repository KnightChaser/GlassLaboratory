import assert from 'node:assert/strict';
import test from 'node:test';
import { Mesh, Vector2, Vector3 } from 'three';
import { PaneDamage } from '../src/glass/PaneDamage.ts';
import { extrude } from '../src/glass/GlassFracture.ts';
import { attachedGeometry } from '../src/glass/AttachedGeometry.ts';
import { replay } from './replay.mjs';

function run(seed) {
  const pane = new PaneDamage(3.356, 2.116);
  const results = replay(ticks => pane.advance(ticks/120),
    (x,y,speed) => pane.hit(new Vector2(x + 1.678, y - 0.762), speed), seed);
  assert.deepEqual(results, ['tap','crack','ignored','crack','crack','break']);
  return pane.pattern;
}

test('timed impacts reproduce the same seams and restore the random source', () => {
  const before = Math.random;
  const first = run(1007);
  assert.deepEqual(first, run(1007));
  assert.notDeepEqual(first.seams, run(1008).seams);
  assert.equal(Math.random, before);
});

test('retained glass only renders edge triangles on exposed cuts', () => {
  const { fragments, seams } = run(1007);
  const parts = fragments.map(f => {
    const mesh = new Mesh(extrude(f,3.356,2.116,0.012).geometry);
    mesh.position.set(f.center.x,f.center.y,0);
    return {mesh};
  });
  const remaining = new Set(parts.keys());
  const build = () => attachedGeometry(parts, seams, remaining, new Vector3(), 0.012);
  assert.equal(build().groups[1].count, 0);
  remaining.delete(0);
  const count = seams.filter(s => s.left === 0 || s.right === 0).length;
  assert.ok(count > 0);
  assert.equal(build().groups[1].count, 6 * count);
});
