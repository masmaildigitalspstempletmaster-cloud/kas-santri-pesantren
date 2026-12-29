import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createNavStack,
  currentNavPage,
  popNavStack,
  pushNavStack,
  resolveBackAction,
} from './backNavigation';

test('nav stack pushes pages sequentially and avoids duplicate top entries', () => {
  let nav = createNavStack('dashboard');
  assert.equal(currentNavPage(nav), 'dashboard');

  nav = pushNavStack(nav, 'santri');
  nav = pushNavStack(nav, 'santri');
  nav = pushNavStack(nav, 'pembayaran');
  assert.deepEqual(nav.stack, ['dashboard', 'santri', 'pembayaran']);

  const firstPop = popNavStack(nav);
  assert.equal(firstPop.reachedRootExit, false);
  assert.equal(firstPop.page, 'santri');

  const secondPop = popNavStack(firstPop.next);
  assert.equal(secondPop.reachedRootExit, false);
  assert.equal(secondPop.page, 'dashboard');

  const exitPop = popNavStack(secondPop.next);
  assert.equal(exitPop.reachedRootExit, true);
  assert.equal(exitPop.page, 'dashboard');
});

test('navigating directly to dashboard resets stack so Back offers exit confirmation', () => {
  let nav = createNavStack('dashboard');
  nav = pushNavStack(nav, 'santri');
  nav = pushNavStack(nav, 'tagihan');
  nav = pushNavStack(nav, 'dashboard');
  assert.deepEqual(nav.stack, ['dashboard']);
  assert.equal(popNavStack(nav).reachedRootExit, true);
});

test('resolveBackAction prioritizes overlays before page navigation before exit confirmation', () => {
  assert.equal(
    resolveBackAction({openOverlayCount: 1, currentPage: 'santri', hasPreviousPage: true}),
    'close_overlay'
  );
  assert.equal(
    resolveBackAction({openOverlayCount: 2, currentPage: 'dashboard', hasPreviousPage: false}),
    'close_overlay'
  );
  assert.equal(
    resolveBackAction({openOverlayCount: 0, currentPage: 'tagihan', hasPreviousPage: true}),
    'navigate_back'
  );
  assert.equal(
    resolveBackAction({openOverlayCount: 0, currentPage: 'santri', hasPreviousPage: false}),
    'navigate_back'
  );
  assert.equal(
    resolveBackAction({openOverlayCount: 0, currentPage: 'dashboard', hasPreviousPage: false}),
    'confirm_exit'
  );
});
