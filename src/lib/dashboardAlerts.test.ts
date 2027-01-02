import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDashboardSystemAlerts,
  evaluateBackupReminder,
  evaluateStorageAlert,
  getLatestBackupIso,
} from './dashboardAlerts';

test('evaluateStorageAlert classifies ok, warning (>=80%), and critical (>=95%)', () => {
  const ok = evaluateStorageAlert({
    dbUsedBytes: 200,
    dbLimitBytes: 500,
    bucketUsedBytes: 100,
    bucketLimitBytes: 1000,
  });
  assert.equal(ok.level, 'ok');
  assert.equal(ok.worstPercent, 40);

  const warn = evaluateStorageAlert({
    dbUsedBytes: 400,
    dbLimitBytes: 500,
    bucketUsedBytes: 100,
    bucketLimitBytes: 1000,
  });
  assert.equal(warn.level, 'warning');
  assert.equal(warn.worstPercent, 80);

  const crit = evaluateStorageAlert({
    dbUsedBytes: 100,
    dbLimitBytes: 500,
    bucketUsedBytes: 960,
    bucketLimitBytes: 1000,
  });
  assert.equal(crit.level, 'critical');
  assert.equal(crit.worstPercent, 96);
  assert.match(crit.message, /Storage Foto\/Bukti/);
});

test('getLatestBackupIso ignores unverified backups and picks newest verified', () => {
  const latest = getLatestBackupIso([
    {createdAt: '2026-10-01T00:00:00.000Z', verified: true},
    {createdAt: '2026-12-20T00:00:00.000Z', verified: false},
    {createdAt: '2026-11-15T00:00:00.000Z', verified: true},
  ]);
  assert.equal(latest, '2026-11-15T00:00:00.000Z');
});

test('evaluateBackupReminder handles no data, never backed up, fresh, and overdue (>30d)', () => {
  const nowMs = Date.parse('2027-01-01T00:00:00.000Z');

  const empty = evaluateBackupReminder({backups: [], hasAnyData: false, nowMs});
  assert.equal(empty.overdue, false);

  const never = evaluateBackupReminder({backups: [], hasAnyData: true, nowMs});
  assert.equal(never.overdue, true);
  assert.equal(never.neverBackedUp, true);

  const fresh = evaluateBackupReminder({
    backups: [{createdAt: '2026-12-20T00:00:00.000Z', verified: true}],
    hasAnyData: true,
    nowMs,
  });
  assert.equal(fresh.overdue, false);
  assert.equal(fresh.daysSinceBackup, 12);

  const overdue = evaluateBackupReminder({
    backups: [{createdAt: '2026-11-25T00:00:00.000Z', verified: true}],
    hasAnyData: true,
    nowMs,
  });
  assert.equal(overdue.overdue, true);
  assert.equal(overdue.daysSinceBackup, 37);
});

test('buildDashboardSystemAlerts emits alerts only when threshold exceeded', () => {
  const none = buildDashboardSystemAlerts({
    storage: {level: 'ok', dbPercent: 10, bucketPercent: 5, worstPercent: 10, message: ''},
    backup: {overdue: false, neverBackedUp: false, daysSinceBackup: 3, latestBackupAt: '2026-12-29T00:00:00.000Z', message: ''},
  });
  assert.equal(none.length, 0);

  const both = buildDashboardSystemAlerts({
    storage: {level: 'warning', dbPercent: 85, bucketPercent: 10, worstPercent: 85, message: 'Warn'},
    backup: {overdue: true, neverBackedUp: false, daysSinceBackup: 35, latestBackupAt: '2026-11-27T00:00:00.000Z', message: 'Old'},
  });
  assert.equal(both.length, 2);
  assert.equal(both[0].target, 'backup_reset');
  assert.equal(both[1].target, 'backup_reset');
});
