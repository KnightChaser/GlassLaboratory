import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector2 } from 'three';
import { PaneDamage } from '../src/glass/PaneDamage.ts';

test('local damage grows along retained seams and duplicate contacts are ignored', () => {
  const pane = new PaneDamage(3.356, 2.116);
  const p = new Vector2(1.5, 1);
  assert.equal(pane.hit(p, 0.6), 'tap');
  assert.equal(pane.pattern, undefined);
  pane.advance(0.25);
  assert.equal(pane.hit(p, 1.5), 'chip');
  assert.equal(pane.hit(p, 1.5), 'ignored');
  const pattern = pane.pattern;
  const chip = pane.lines().length;
  assert.ok(chip > 0);
  pane.advance(0.25);
  assert.equal(pane.hit(p, 4.2), 'crack');
  assert.ok(pane.lines().length > chip);
  pane.advance(0.25);
  assert.equal(pane.hit(p, 4.2), 'crack');
  pane.advance(0.25);
  assert.equal(pane.hit(p, 4.2), 'break');
  assert.equal(pane.pattern, pattern);
});

test('separate damage zones retain earlier cuts and conserve area', () => {
  const pane = new PaneDamage(3.356, 2.116);
  assert.equal(pane.hit(new Vector2(1, 1), 5), 'crack');
  const previous = pane.lines();
  pane.advance(0.25);
  assert.equal(pane.hit(new Vector2(2.5, 1), 5), 'crack');
  assert.ok(pane.lines().length > previous.length);
  assert.ok(Math.abs(pane.pattern.fragments.reduce((sum, f) => sum + f.area, 0) - 3.356 * 2.116) < 1e-8);
  pane.advance(0.25);
  assert.equal(pane.hit(new Vector2(2.5, 1), 10), 'break');
});
