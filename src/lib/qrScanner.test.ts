import test from 'node:test';
import assert from 'node:assert/strict';
import type {Student} from '../types';
import {describeQrMatch, extractQrPayload, resolveStudentFromQr} from './qrScanner';

const SAMPLE_STUDENTS: Student[] = [
  {
    id: 'st-1',
    nis: 'ALH26120001',
    nik: '3201010101010001',
    fullName: 'Ahmad Fulan',
    gender: 'L',
    classId: 'cls-1',
    roomId: 'rm-1',
    guardianName: 'Budi',
    guardianPhone: '081234567890',
    address: 'Jl. Pendidikan No. 1',
    entryYear: 2026,
    status: 'aktif',
    depositBalance: 50000,
    qrToken: 'TOKEN-ALH-0001',
  },
  {
    id: 'st-2',
    nis: 'ALH26120002',
    nik: '3201010101010002',
    fullName: 'Siti Aisyah',
    gender: 'P',
    classId: 'cls-1',
    roomId: 'rm-2',
    guardianName: 'Hasan',
    guardianPhone: '081234567891',
    address: 'Jl. Pesantren No. 2',
    entryYear: 2026,
    status: 'lulus',
    depositBalance: 0,
    qrToken: 'TOKEN-ALH-0002',
  },
  {
    id: 'st-3',
    nis: 'ALH26120003',
    nik: '3201010101010003',
    fullName: 'Muhammad Ali',
    gender: 'L',
    classId: 'cls-2',
    roomId: 'rm-1',
    guardianName: 'Umar',
    guardianPhone: '081234567892',
    address: 'Jl. Masjid No. 3',
    entryYear: 2026,
    status: 'aktif',
    depositBalance: 0,
    qrToken: 'TOKEN-ALH-0003',
  },
  {
    id: 'st-4',
    nis: 'ALH26120004',
    nik: '3201010101010004',
    fullName: 'Muhammad Ali',
    gender: 'L',
    classId: 'cls-2',
    roomId: 'rm-1',
    guardianName: 'Yusuf',
    guardianPhone: '081234567893',
    address: 'Jl. Masjid No. 4',
    entryYear: 2026,
    status: 'aktif',
    depositBalance: 0,
    qrToken: 'TOKEN-ALH-0004',
  },
];

test('extractQrPayload strips SANTRI: prefix and whitespace', () => {
  assert.equal(extractQrPayload('  SANTRI:TOKEN-ALH-0001  '), 'TOKEN-ALH-0001');
  assert.equal(extractQrPayload('santri:token-alh-0002'), 'token-alh-0002');
  assert.equal(extractQrPayload('https://example.com/?qr=TOKEN-ALH-0001'), 'TOKEN-ALH-0001');
  assert.equal(extractQrPayload('https://example.com/?nis=ALH26120002'), 'ALH26120002');
  assert.equal(extractQrPayload('   '), '');
});

test('resolveStudentFromQr matches official SANTRI:<qrToken> payload', () => {
  const res = resolveStudentFromQr('SANTRI:TOKEN-ALH-0001', SAMPLE_STUDENTS);
  assert.ok(res);
  assert.equal(res.student.id, 'st-1');
  assert.equal(res.matchedBy, 'qrToken');
  assert.equal(describeQrMatch(res.matchedBy), 'Kode QR Kartu');
});

test('resolveStudentFromQr matches case-insensitive qrToken and archived student', () => {
  const res = resolveStudentFromQr('token-alh-0002', SAMPLE_STUDENTS);
  assert.ok(res);
  assert.equal(res.student.id, 'st-2');
  assert.equal(res.student.status, 'lulus');
  assert.equal(res.matchedBy, 'qrToken');
});

test('resolveStudentFromQr falls back to NIS and internal ID', () => {
  const byNis = resolveStudentFromQr('alh26120001', SAMPLE_STUDENTS);
  assert.ok(byNis);
  assert.equal(byNis.student.id, 'st-1');
  assert.equal(byNis.matchedBy, 'nis');

  const byId = resolveStudentFromQr('st-3', SAMPLE_STUDENTS);
  assert.ok(byId);
  assert.equal(byId.student.nis, 'ALH26120003');
  assert.equal(byId.matchedBy, 'id');
});

test('resolveStudentFromQr matches unique name and rejects ambiguous duplicate name', () => {
  const unique = resolveStudentFromQr('ahmad fulan', SAMPLE_STUDENTS);
  assert.ok(unique);
  assert.equal(unique.student.id, 'st-1');
  assert.equal(unique.matchedBy, 'name');

  const dup = resolveStudentFromQr('Muhammad Ali', SAMPLE_STUDENTS);
  assert.equal(dup, null);
});

test('resolveStudentFromQr returns null for blank or unknown payload', () => {
  assert.equal(resolveStudentFromQr('', SAMPLE_STUDENTS), null);
  assert.equal(resolveStudentFromQr('SANTRI:TIDAK-ADA', SAMPLE_STUDENTS), null);
  assert.equal(resolveStudentFromQr('SANTRI:TOKEN-ALH-0001', []), null);
});
