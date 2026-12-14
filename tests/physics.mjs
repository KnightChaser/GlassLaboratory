// Node 22.6+ with node --experimental-strip-types --test tests/physics.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Quaternion, Vector3 } from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld.ts';

function tile(world, x, y) {
  const vertices = [-0.05, 0.05].flatMap(u => [-0.05, 0.05].flatMap(v =>
    [-0.006, 0.006].flatMap(w => [u, w, v])));
  return world.createShardBody(new Vector3(x, y, 0), new Quaternion(), new Float32Array(vertices), false);
}

async function drop(fps) {
  const world = await PhysicsWorld.create();
  const tank = world.createExtinguisherBody(new Vector3(0, 1.25, 0));
  const glass = tile(world, 3, 0.5);
  world.addStaticBox(new Vector3(0, -0.1, 0), new Vector3(10, 0.1, 10));
  assert.equal(tank.mass(), 6);
  assert.ok(Math.abs(glass.mass() - 0.3) < 1e-5);
  const hits = [];
  let ticks = 0;
  world.setCallbacks({
    onExtinguisherImpact: event => hits.push([ticks, event.speed, event.point.y]),
    onExtinguisherShardImpact: () => assert.fail('remote glass'),
  });
  for (let i = 0; i < fps * 6; i++) world.advance(1 / fps, () => ticks++);
  assert.equal(ticks, 720);
  assert.equal(hits.length, 1);
  assert.ok(hits[0][1] > 4 && hits[0][1] < 4.5);
  assert.ok(Math.abs(hits[0][2]) < 0.015);
  assert.ok(tank.isSleeping() && glass.isSleeping());
  return hits;
}

test('one impact at the floor and identical settling across frame rates', async () => {
  const baseline = await drop(60);
  for (const fps of [30, 144]) assert.deepEqual(await drop(fps), baseline);
});

test('real debris contact transfers motion and reports a local impact', async () => {
  const world = await PhysicsWorld.create();
  const tank = world.createExtinguisherBody(new Vector3(0, 1, 0));
  const glass = tile(world, 0, 0.5);
  tank.setLinvel(new Vector3(0, -2, 0), true);
  const hits = [];
  world.setCallbacks({
    onExtinguisherShardImpact: (id, hit) => {
      assert.equal(id, glass.handle);
      hits.push(hit);
    },
  });
  for (let i = 0; i < 24; i++) world.advance(1 / 120, () => {});
  assert.ok(hits.length > 0);
  assert.ok(Math.abs(hits[0].speed - 2) < 0.1);
  assert.ok(glass.linvel().y < -2.5);
});

test('wood contacts report impulse and sliding only while supported', async () => {
  const world = await PhysicsWorld.create();
  world.addStaticBox(new Vector3(0, -0.1, 0), new Vector3(10, 0.1, 10), 'world', 0.7, 0.06, 'wood');
  const tank = world.createExtinguisherBody(new Vector3(0, 1, 0));
  let hit;
  world.setCallbacks({ onExtinguisherImpact: event => { hit = event; } });
  assert.equal(world.surfaceMotion(tank), undefined);
  const step = () => world.advance(1 / 120, () => {});
  for (let i = 0; i < 720; i++) step();
  assert.equal(hit.surface, 'wood');
  assert.ok(hit.impulse > 10 && hit.impulse < 40);
  assert.equal(world.surfaceMotion(tank), undefined);
  tank.setLinvel(new Vector3(2, 0, 0), true);
  step();
  const motion = world.surfaceMotion(tank);
  assert.equal(motion.surface, 'wood');
  assert.ok(motion.slip > 1 && motion.roll < 0.1);
});
