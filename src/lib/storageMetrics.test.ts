import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  computeUsageLevel,
  computeUsagePercent,
  formatBytes,
  getImageObjectPositionClass,
  resolveStorageLimits,
} from './storageMetrics.ts';

describe('storageMetrics', () => {
  it('resolves free and pro presets accurately', () => {
    const free = resolveStorageLimits({});
    assert.equal(free.plan, 'free');
    assert.equal(free.dbLimitMB, 500);
    assert.equal(free.bucketLimitMB, 1024);

    const pro = resolveStorageLimits({storagePlan: 'pro'});
    assert.equal(pro.plan, 'pro');
    assert.equal(pro.dbLimitMB, 8192);
    assert.equal(pro.bucketLimitMB, 102400);
  });

  it('clamps custom storage limits safely to at least 10 MB', () => {
    const custom = resolveStorageLimits({
      storagePlan: 'custom',
      storageDbLimitMB: 2,
      storageBucketLimitMB: 4096,
    });
    assert.equal(custom.dbLimitMB, 10);
    assert.equal(custom.bucketLimitMB, 4096);
  });

  it('computes usage percentages and alert thresholds', () => {
    assert.equal(computeUsagePercent(0, 100), 0);
    assert.equal(computeUsagePercent(50, 100), 50);
    assert.equal(computeUsagePercent(250, 100), 100);
    assert.equal(computeUsageLevel(69.9), 'aman');
    assert.equal(computeUsageLevel(70), 'waspada');
    assert.equal(computeUsageLevel(85), 'penuh');
  });

  it('formats bytes cleanly', () => {
    assert.equal(formatBytes(0), '0 B');
    assert.equal(formatBytes(512), '512 B');
    assert.equal(formatBytes(1024), '1.00 KB');
    assert.equal(formatBytes(1024 * 1024 * 500), '500 MB');
  });

  it('maps image focus positions to Tailwind object-position classes', () => {
    assert.equal(getImageObjectPositionClass('top'), 'object-top');
    assert.equal(getImageObjectPositionClass('bottom'), 'object-bottom');
    assert.equal(getImageObjectPositionClass('center'), 'object-center');
    assert.equal(getImageObjectPositionClass(undefined), 'object-center');
  });
});
