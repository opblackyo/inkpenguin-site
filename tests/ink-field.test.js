import test from 'node:test';
import assert from 'node:assert/strict';
import { createInkField } from '../src/ink-field.js';

for (const [width, height] of [[320, 740], [390, 844], [1280, 800], [2560, 1080]]) {
  test(`ink covers the viewport without retreating: ${width} × ${height}`, () => {
    const field = createInkField(width, height);
    for (let row = 0; row <= 12; row++) {
      for (let col = 0; col <= 12; col++) {
        const x = width * col / 12;
        const y = height * row / 12;
        assert.equal(field.coverage(x, y, 0), 0);
        assert.equal(field.coverage(x, y, 1), 1);
        let previous = 0;
        for (let step = 1; step <= 80; step++) {
          const coverage = field.coverage(x, y, step / 80);
          assert.ok(coverage >= previous, 'deposited ink must not move backwards');
          previous = coverage;
        }
      }
    }
    assert.ok(field.coverage(width / 2, height / 2, 0.1) > field.coverage(0, 0, 0.1));
  });
}

test('the rendered edge and surface contact share the same shape', () => {
  const field = createInkField(1280, 800);
  const radius = field.radius(0.4);
  for (const point of field.points(radius)) {
    assert.ok(Math.abs(field.distance(point.x, point.y) - radius) < 0.3);
  }
});
