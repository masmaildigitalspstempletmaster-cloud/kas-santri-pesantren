import assert from 'node:assert/strict';
import test from 'node:test';
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  CARD_ASPECT_RATIO,
  CARD_HEIGHT_MM,
  CARD_PALETTES,
  CARD_WIDTH_MM,
  DEFAULT_BLEED_MM,
  STICKER_SIZE_PRESETS,
  buildCustomCardPalette,
  buildQrMatrix,
  computeA4Grid,
  computeProportionalHeightMm,
  exportA4SheetPdf,
  exportCardTwoSidedPdf,
  exportStickerPdf,
  getCardPageSizeMm,
  getStudentQrPayload,
  parseInstitutionLabel,
} from './studentCardPdf';
import type {Student} from '../types';

const SAMPLE_STUDENT: Student = {
  id: 'st-test-1',
  nik: '3201010101010001',
  nis: 'ALH26120007',
  fullName: 'Ahmad Fulan',
  gender: 'L',
  qrToken: 'TOKEN-ALH-26120007',
  address: 'Jl. Pendidikan No. 123, Sukamaju, Kec. Sejahtera',
  classId: 'cls-1',
  roomId: 'rm-1',
  entryYear: 2026,
  guardianName: 'H. Abdullah',
  guardianPhone: '081234567890',
  status: 'aktif',
  depositBalance: 0,
};

test('ISO ID-1 card dimensions and sticker presets preserve aspect ratio', () => {
  assert.equal(CARD_WIDTH_MM, 85.6);
  assert.equal(CARD_HEIGHT_MM, 53.98);
  for (const preset of STICKER_SIZE_PRESETS) {
    const expectedH = Number((preset.widthMm * CARD_ASPECT_RATIO).toFixed(2));
    assert.equal(preset.heightMm, expectedH);
  }
  assert.equal(computeProportionalHeightMm(60), Number((60 * CARD_ASPECT_RATIO).toFixed(2)));
});

test('getCardPageSizeMm adds bleed cleanly on all four sides', () => {
  const noBleed = getCardPageSizeMm(CARD_WIDTH_MM, CARD_HEIGHT_MM, false);
  assert.deepEqual(noBleed, {widthMm: 85.6, heightMm: 53.98, bleedMm: 0});

  const withBleed = getCardPageSizeMm(CARD_WIDTH_MM, CARD_HEIGHT_MM, true, DEFAULT_BLEED_MM);
  assert.deepEqual(withBleed, {widthMm: 91.6, heightMm: 59.98, bleedMm: 3});
});

test('computeA4Grid fits 2×4 = 8 standard ID-1 cards cleanly within A4 margins', () => {
  const grid = computeA4Grid({
    itemWidthMm: CARD_WIDTH_MM,
    itemHeightMm: CARD_HEIGHT_MM,
    gapMm: 6,
    marginMm: 10,
  });
  assert.equal(grid.cols, 2);
  assert.equal(grid.rows, 4);
  assert.equal(grid.perPage, 8);
  assert.equal(grid.cells.length, 8);
  for (const c of grid.cells) {
    assert.ok(c.xMm >= 0 && c.xMm + CARD_WIDTH_MM <= A4_WIDTH_MM);
    assert.ok(c.yMm >= 0 && c.yMm + CARD_HEIGHT_MM <= A4_HEIGHT_MM);
  }
});

test('computeA4Grid increases capacity for smaller sticker preset', () => {
  const grid = computeA4Grid({
    itemWidthMm: 60,
    itemHeightMm: computeProportionalHeightMm(60),
    gapMm: 5,
    marginMm: 10,
  });
  assert.ok(grid.cols >= 3);
  assert.ok(grid.rows >= 6);
  assert.ok(grid.perPage >= 18);
});

test('parseInstitutionLabel separates prefix and main name cleanly', () => {
  assert.deepEqual(parseInstitutionLabel('Pondok Pesantren Al-Huda'), {
    prefix: 'Pondok Pesantren',
    main: 'Al-Huda',
  });
  assert.deepEqual(parseInstitutionLabel('Ponpes Nurul Iman'), {
    prefix: 'Ponpes',
    main: 'Nurul Iman',
  });
  assert.deepEqual(parseInstitutionLabel('Al-Huda'), {
    prefix: 'Pondok Pesantren',
    main: 'Al-Huda',
  });
});

test('buildCustomCardPalette keeps valid derived hex tones', () => {
  const custom = buildCustomCardPalette(CARD_PALETTES[0], {primary: '#123456', gold: '#c89b3c'});
  assert.equal(custom.primary, '#123456');
  assert.equal(custom.gold, '#C89B3C');
  assert.match(custom.primaryDark, /^#[0-9A-F]{6}$/);
  assert.match(custom.goldLight, /^#[0-9A-F]{6}$/);
});

test('QR payload matches app scanner format and generates crisp EC-H matrix', () => {
  const payload = getStudentQrPayload(SAMPLE_STUDENT);
  assert.equal(payload, 'SANTRI:TOKEN-ALH-26120007');
  const matrix = buildQrMatrix(payload);
  assert.ok(matrix.size >= 25);
  assert.equal(matrix.data.length, matrix.size * matrix.size);
});

test('all 3 vector PDF exporters produce non-empty valid PDF blobs', async () => {
  const palette = CARD_PALETTES[0];
  const settings = {institutionName: 'Pondok Pesantren Al-Huda'};

  const twoSided = await exportCardTwoSidedPdf({
    student: SAMPLE_STUDENT,
    settings,
    palette,
    includeBleed: true,
    returnBlobOnly: true,
  });
  assert.ok(twoSided.size > 1500);
  const twoHeader = await twoSided.slice(0, 5).text();
  assert.equal(twoHeader, '%PDF-');

  const sticker = await exportStickerPdf({
    student: SAMPLE_STUDENT,
    palette,
    widthMm: 72,
    includeBleed: true,
    returnBlobOnly: true,
  });
  assert.ok(sticker.size > 1000);
  assert.equal(await sticker.slice(0, 5).text(), '%PDF-');

  const sheet = await exportA4SheetPdf({
    students: [SAMPLE_STUDENT, {...SAMPLE_STUDENT, id: 'st-test-2', nis: 'ALH26120008', fullName: 'Siti Aisyah'}],
    settings,
    palette,
    mode: 'kartu_dua_sisi',
    gapMm: 6,
    showCropMarks: true,
    returnBlobOnly: true,
  });
  assert.ok(sheet.size > 2000);
  assert.equal(await sheet.slice(0, 5).text(), '%PDF-');
});
