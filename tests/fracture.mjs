import assert from 'node:assert/strict';
import { PaneSupport } from '../src/glass/PaneSupport.ts';
import test from 'node:test';
import { Vector2 } from 'three';
import { fracture, subdivide } from '../src/glass/GlassFracture.ts';

test('repeated edge and center strikes conserve glass area and centroid', () => {
  const { fragments } = fracture(3.356, 2.116, new Vector2(1.2, 0.9), 11);
  assert.ok(Math.abs(fragments.reduce((sum, f) => sum + f.area, 0) - 3.356 * 2.116) < 1e-8);
  for (let parent of fragments.filter(f => f.area > 0.02)) {
    for (let i = 0; i < 3 && parent.area > 0.006; i++) {
      const children = subdivide(parent, i % 2 ? parent.center : parent.vertices[0], 5);
      assert.ok(children.length >= 2 && children.length <= 4);
      const center = new Vector2();
      for (const child of children) {
        assert.ok(child.area >= 0.00022);
        center.addScaledVector(child.center, child.area / parent.area);
      }
      assert.ok(center.distanceTo(parent.center) < 1e-8);
      assert.ok(Math.abs(children.reduce((sum, c) => sum + c.area, 0) - parent.area) < 1e-8);
      parent = children.sort((a, b) => b.area - a.area)[0];
    }
  }
});

function bridge(length, area = 0.06) {
  return {
    fragments: [{ area: 0.03, frameLength: 0.4 }, { area, frameLength: 0 }],
    seams: [{ left: 0, right: 1, a: new Vector2(), b: new Vector2(length, 0) }],
  };
}

test('a narrow neck fails once under load but holds a small chip', () => {
  const support = new PaneSupport();
  support.evaluate(bridge(0.04), new Set([0, 1]));
  assert.equal(support.advance(0.09), undefined);
  assert.deepEqual(support.advance(0.6), new Set([1]));
  assert.equal(support.advance(1), undefined);
  support.evaluate(bridge(0.04, 0.01), new Set([0, 1]));
  assert.equal(support.advance(1), undefined);
});

test('parallel supports share weight until one is removed', () => {
  const support = new PaneSupport();
  const pane = bridge(0.1);
  pane.fragments.push(pane.fragments[0]);
  pane.seams.push({ ...pane.seams[0], left: 2 });
  support.evaluate(pane, new Set([0, 1, 2]));
  assert.equal(support.advance(1), undefined);
  support.evaluate(pane, new Set([0, 1]));
  assert.deepEqual(support.advance(1), new Set([1]));
});

test('repeated strikes weaken seams preferentially along travel', () => {
  const pane = bridge(0.3);
  for (const x of [1, -1]) {
    const support = new PaneSupport();
    for (let i = 0; i < 2; i++) {
      support.stress(pane, new Vector2(), new Vector2(x, 0), 3);
      support.evaluate(pane, new Set([0, 1]));
      assert.deepEqual(support.advance(1), i && x === 1 ? new Set([1]) : undefined);
    }
  }
});

test('a single remaining body slot splits a plate without losing area', () => {
  const { fragments } = fracture(3.356, 2.116, new Vector2(1, 1), 17);
  assert.ok(fragments.length <= 176);
  const plate = fragments.sort((a,b) => b.area - a.area)[0];
  const children = subdivide(plate, plate.center, 6, 2);
  assert.equal(children.length, 2);
  assert.ok(Math.abs(children[0].area + children[1].area - plate.area) < 1e-8);
});
