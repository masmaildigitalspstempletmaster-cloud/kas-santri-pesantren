import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_UI_PREFS,
  TEXT_SCALE_PX,
  normalizeUiPrefs,
  uiPrefsStorageKey,
} from './uiPreferences';

test('normalizeUiPrefs accepts valid values and falls back cleanly', () => {
  assert.deepEqual(normalizeUiPrefs(null), DEFAULT_UI_PREFS);
  assert.deepEqual(
    normalizeUiPrefs({textScale: 'large', density: 'compact'}),
    {textScale: 'large', density: 'compact'}
  );
  assert.deepEqual(
    normalizeUiPrefs({textScale: 'huge' as never, density: 'loose' as never}),
    DEFAULT_UI_PREFS
  );
});

test('TEXT_SCALE_PX increases monotonically from compact to large', () => {
  assert.ok(TEXT_SCALE_PX.compact < TEXT_SCALE_PX.normal);
  assert.ok(TEXT_SCALE_PX.normal < TEXT_SCALE_PX.large);
});

test('uiPrefsStorageKey scopes preferences per user ID', () => {
  assert.equal(uiPrefsStorageKey('u-123'), 'kassantri_ui_prefs_u-123');
  assert.equal(uiPrefsStorageKey(''), 'kassantri_ui_prefs_default');
});
