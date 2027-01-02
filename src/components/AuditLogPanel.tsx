import React, {useMemo, useState} from 'react';
import {History, Search} from 'lucide-react';
import type {AppStateSnapshot} from '../types';
import {formatDateWIB} from '../lib/format';
import {AppPageShell, CompactFilterSelect, PageFilterBar} from './PageShell';
import {SegmentedControl} from './MotionUI';
import {RowDetailModal, type RowDetailData} from './RowDetailModal';
import {EntityNameWithEye, useQuickEntity} from './QuickEntityPopover';
import {QrScanIconButton, useQrScanner} from './QrScannerModal';

type AuditCategoryFilter = 'all' | 'keringanan' | 'tagihan' | 'pembayaran' | 'santri' | 'kas_setoran';

function classifyAuditCategory(entityTable: string, action: string): Exclude<AuditCategoryFilter, 'all'> {
  const key = `${entityTable} ${action}`.toUpperCase();
  if (key.includes('CONCESSION') || key.includes('KERINGANAN') || key.includes('PEMBEBASAN') || key.includes('POTONG_SEBAGIAN')) {
    return 'keringanan';
  }
  if (key.includes('PAYMENT') || key.includes('PEMBAYARAN') || key.includes('BATAL')) {
    return 'pembayaran';
  }
  if (key.includes('BILL') || key.includes('TAGIHAN') || key.includes('MONTHLY') || key.includes('CATALOG') || key.includes('NOMINAL')) {
    return 'tagihan';
  }
  if (key.includes('STUDENT') || key.includes('SANTRI') || key.includes('CLASS') || key.includes('ROOM') || key.includes('ACADEMIC')) {
    return 'santri';
  }
  return 'kas_setoran';
}

const CATEGORY_OPTIONS: {id: AuditCategoryFilter; label: string}[] = [
  {id: 'all', label: 'Semua'},
  {id: 'keringanan', label: 'Keringanan & Pembebasan'},
  {id: 'tagihan', label: 'Tagihan'},
  {id: 'pembayaran', label: 'Pembayaran'},
  {id: 'santri', label: 'Santri & Kelas'},
  {id: 'kas_setoran', label: 'Kas & Sistem'},
];

const CATEGORY_BADGE_TONE: Record<Exclude<AuditCategoryFilter, 'all'>, string> = {
  keringanan: 'bg-[var(--accent-plum-soft)] text-[var(--accent-plum)]',
  tagihan: 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]',
  pembayaran: 'bg-[var(--accent-mint-soft)] text-[var(--accent-mint)]',
  santri: 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]',
  kas_setoran: 'bg-[var(--surface-muted)] text-[var(--text-secondary)]',
};

const CATEGORY_LABELS: Record<Exclude<AuditCategoryFilter, 'all'>, string> = {
  keringanan: 'Keringanan',
  tagihan: 'Tagihan',
  pembayaran: 'Pembayaran',
  santri: 'Santri',
  kas_setoran: 'Kas / Sistem',
};

const AuditQrButton: React.FC<{onFound: (fullName: string) => void}> = ({onFound}) => {
  const {openScanner} = useQrScanner();
  return (
    <QrScanIconButton
      title="Scan QR Cari Log Santri"
      onClick={() =>
        openScanner({
          title: 'Scan QR Riwayat Audit',
          subtitle: 'Scan kartu/stiker untuk menyaring log aktivitas terkait santri.',
          onDetected: (student) => onFound(student.fullName),
        })
      }
      className="absolute right-1.5 top-1/2 -translate-y-1/2"
    />
  );
};

export const AuditLogPanel: React.FC<{state: AppStateSnapshot}> = ({state}) => {
  const {inspectUser} = useQuickEntity();
  const [detailRow, setDetailRow] = useState<RowDetailData | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<AuditCategoryFilter>('all');

  const counts = useMemo(() => {
    const map = {keringanan: 0, tagihan: 0, pembayaran: 0, santri: 0, kas_setoran: 0};
    for (const l of state.auditLogs) {
      map[classifyAuditCategory(l.entityTable, l.action)] += 1;
    }
    return map;
  }, [state.auditLogs]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.auditLogs.filter((l) => {
      const cat = classifyAuditCategory(l.entityTable, l.action);
      if (category !== 'all' && cat !== category) return false;
      if (!q) return true;
      return (
        l.summary.toLowerCase().includes(q) ||
        l.actorName.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.actorRole.toLowerCase().includes(q)
      );
    });
  }, [state.auditLogs, search, category]);

  return (
    <AppPageShell
      icon={<History className="h-6 w-6" />}
      title="Riwayat Audit"
      description="Pantau aktivitas admin termasuk pemotongan, pembebasan tunggakan, tagihan, dan transaksi."
      stats={[
        {label: 'Total Catatan', value: state.auditLogs.length, icon: <History className="h-4 w-4" />},
        {label: 'Keringanan / Bebas', value: counts.keringanan, tone: 'plum', icon: <History className="h-4 w-4" />},
        {label: 'Tagihan', value: counts.tagihan, tone: 'amber', icon: <History className="h-4 w-4" />},
        {label: 'Pembayaran', value: counts.pembayaran, tone: 'mint', icon: <History className="h-4 w-4" />},
      ]}
      mobileFilterBar={
        <PageFilterBar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Cari admin, aksi, santri, atau alasan..."
          qrMatchField="fullName"
          showReset={Boolean(search.trim() || category !== 'all')}
          onReset={() => {
            setSearch('');
            setCategory('all');
          }}
        >
          <CompactFilterSelect
            ariaLabel="Filter kategori riwayat audit"
            value={category}
            onChange={setCategory}
            options={CATEGORY_OPTIONS}
          />
        </PageFilterBar>
      }
      desktopFilterBar={
        <div className="layer-filter rounded-2xl p-2.5">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
            <div className="relative flex-1 lg:max-w-md">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama admin, aksi, santri, atau alasan..."
                className="w-full h-9 rounded-xl border border-[var(--border)] bg-[var(--surface-solid)] pl-10 pr-10 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] transition-colors"
              />
              <AuditQrButton onFound={(fullName) => setSearch(fullName)} />
            </div>
            <SegmentedControl
              ariaLabel="Filter kategori riwayat audit"
              size="sm"
              value={category}
              onChange={setCategory}
              options={CATEGORY_OPTIONS}
            />
          </div>
        </div>
      }
    >

      <div className="bento-card divide-y divide-[var(--border)] overflow-hidden">
        {filteredLogs.length === 0 ? (
          <p className="p-8 text-center text-xs text-[var(--text-muted)]">
            Belum ada catatan aktivitas yang sesuai pencarian/filter.
          </p>
        ) : (
          filteredLogs.map((l) => {
            const cat = classifyAuditCategory(l.entityTable, l.action);
            return (
              <div
                key={l.id}
                onClick={() =>
                  setDetailRow({
                    title: `Audit · ${CATEGORY_LABELS[cat]}`,
                    subtitle: `${l.actorName} (${l.actorRole})`,
                    badge: l.action,
                    badgeTone: cat === 'keringanan' ? 'plum' : cat === 'pembayaran' ? 'mint' : cat === 'tagihan' ? 'amber' : 'default',
                    fields: [
                      {
                        label: 'Pelaku',
                        value: (
                          <EntityNameWithEye
                            name={l.actorName}
                            ariaLabel={`Lihat profil ${l.actorName}`}
                            onInspect={(rect) => inspectUser({userName: l.actorName, rect})}
                          />
                        ),
                      },
                      {label: 'Peran', value: l.actorRole},
                      {label: 'Kategori', value: CATEGORY_LABELS[cat]},
                      {label: 'Kode Aksi', value: l.action, mono: true},
                      {label: 'Waktu WIB', value: formatDateWIB(l.createdAt, true), mono: true, fullWidth: true},
                    ],
                    notes: l.summary,
                  })
                }
                className="interactive-row p-4 flex items-start justify-between gap-3 text-xs cursor-pointer"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${CATEGORY_BADGE_TONE[cat]}`}>
                      {CATEGORY_LABELS[cat]}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--text-muted)]">{l.action}</span>
                  </div>
                  <div className="font-medium text-[var(--text-primary)] leading-snug">{l.summary}</div>
                  <div className="text-[var(--text-muted)] flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <span className="inline-flex max-w-[180px]">
                      <EntityNameWithEye
                        name={l.actorName}
                        ariaLabel={`Lihat profil ${l.actorName}`}
                        onInspect={(rect) => inspectUser({userName: l.actorName, rect})}
                      />
                    </span>
                    <span>· {l.actorRole}</span>
                  </div>
                </div>
                <span className="font-mono text-[10px] text-[var(--text-muted)] shrink-0 whitespace-nowrap">
                  {formatDateWIB(l.createdAt, true)}
                </span>
              </div>
            );
          })
        )}
      </div>
      <RowDetailModal detail={detailRow} onClose={() => setDetailRow(null)} />
    </AppPageShell>
  );
};
