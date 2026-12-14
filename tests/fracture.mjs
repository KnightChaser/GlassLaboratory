import assert from 'node:assert/strict';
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
