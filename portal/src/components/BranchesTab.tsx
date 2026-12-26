import { createPortal } from 'react-dom';
import { ClearFiltersButton } from './ClearFiltersButton';
import { usePager } from '../utils/usePager';
import { Pager } from './Pager';
import { useSort, SortTh } from '../utils/sort';
import { csvFile } from '../utils/csv';
import { todayPP } from '../utils/time';
import React, { useState, useMemo, useDeferredValue } from 'react';
import { Branch, Device, User, UserRole, ThemeMode } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import { SPRING_TAB_PILL } from '../utils/animationRules';
import {
  RightDrawerFrame,
  SIM_HEADER_CLS,
  SIM_ICON_BOX_CLS,
  SIM_HEADER_TAG_CLS,
  SIM_CLOSE_BTN_CLS,
  SIM_FOOTER_CLS,
  SIM_BTN_CANCEL_CLS,
  SIM_BTN_PRIMARY_CLS,
} from './RightDrawerShell';
import {
  Building2,
  MapPin,
  Users,
  Search,

  Edit3,
  AlertTriangle,
  ArrowUpRight,
  LayoutGrid,
  List,
  X,
  Smartphone,
  Cpu,
  Volume2,
  CheckCircle2,
  FileSpreadsheet,
  Package,
} from 'lucide-react';
import { fmtNum } from '../utils/format';
import { mapUrlOf, safeMapLink, okLatLng, latLngFromText } from '../utils/mapLink';
import { getControlledBranches, isUserInPhnomPenh } from '../utils/fieldScope';
import {
  PillMotion,
  CAPSULE_TRACK_CLS,
  CAPSULE_PILL_CLS,
  CAPSULE_BTN_ACTIVE_CLS,
  CAPSULE_BTN_NAVY_ACTIVE_CLS,
  CAPSULE_BTN_INACTIVE_CLS,
  CAPSULE_COUNT_WARN_ACTIVE_CLS,
} from './PillMotion';

interface BranchesTabProps {
  branches: Branch[];
  devices: Device[];
  users: User[];
  role: UserRole;
  theme?: ThemeMode;
  activeBranchId?: string;
  onSelectBranchFilter: (branchCode: string) => void;
  onOpenNewBranchModal?: () => void;
  onSaveBranch?: (branch: Branch, updates: { name: string; staff: string; map?: { mapLink: string; lat: number | null; lng: number | null } }) => Promise<boolean>;
  /** Settings → Branch Stock Allocation: below this reserve a branch is Low Reserve (default 1). */
  minReserveUnits?: number;
}

/** The Reserve column: units ready to use. Head Office (100) holds central stock, the branches hold branch reserve. */
const inStock = (b: { code: string; reserveCount: number; hqCount: number }) => b.reserveCount + (b.code === '100' ? b.hqCount : 0);

export const BranchesTab: React.FC<BranchesTabProps> = ({
  branches,
  devices,
  users,
  role,
  onSelectBranchFilter,
  onOpenNewBranchModal: _onOpenNewBranchModal,
  theme = 'dark',
  activeBranchId,
  onSaveBranch,
  minReserveUnits = 1,
}) => {
  const minReserve = Number.isFinite(Number(minReserveUnits)) ? Math.max(0, Math.floor(Number(minReserveUnits))) : 1;
  const isLight = theme === 'light';
  const [searchQuery, setSearchQuery] = useState('');
  const deferredQuery = useDeferredValue(searchQuery);                 // typing stays instant; the list follows a moment later
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'LOW_RESERVE' | 'HEALTHY'>('ALL');
  const [displayLayout, setDisplayLayout] = useState<'TABLE' | 'GRID'>('TABLE');
  const [editBranchCode, setEditBranchCode] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editStaff, setEditStaff] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  // (SQL 34) map link + location of the branch
  const [editMap, setEditMap] = useState('');
  const [editLat, setEditLat] = useState('');
  const [editLng, setEditLng] = useState('');
  const [editMapErr, setEditMapErr] = useState('');
  const fillMapEdit = (b: Branch) => {
    setEditMap(b.mapLink || '');
    setEditLat(okLatLng(b.lat, b.lng) ? String(b.lat) : '');
    setEditLng(okLatLng(b.lat, b.lng) ? String(b.lng) : '');
    setEditMapErr('');
  };
  /** A pasted full Google Maps link (or "11.55, 104.92") fills the location when it carries one. */
  const takeLatLng = (text: string) => {
    const ll = latLngFromText(text);
    if (ll) { setEditLat(ll.lat.toFixed(6)); setEditLng(ll.lng.toFixed(6)); }
    return !!ll;
  };

  const openEditBranch = (b: Branch) => {
    setEditBranchCode(b.code);
    setEditName(b.name);
    setEditStaff((b.staff || []).join(', '));
    fillMapEdit(b);
  };

  const isAdminLike = role === 'SUPER_ADMIN' || role === 'ADMIN';
  const canEdit = isAdminLike && !!onSaveBranch;
  const activeDevices = useMemo(
    () => devices.filter((d) => !d.archived),
    [devices]
  );

  // Branch Control: Phnom Penh branches only, following active Staff Directory users (and own branch for Branch role)
  const controlledBranches = useMemo(() => {
    const ppBranches = getControlledBranches(branches, users, activeDevices);
    if (role === 'BRANCH' && activeBranchId) {
      const target = String(activeBranchId).trim();
      const own = ppBranches.filter(
        (b) => String(b.code || '').trim() === target || String(b.id || '').trim() === target
      );
      if (own.length > 0) return own;
    }
    return ppBranches;
  }, [branches, users, activeDevices, role, activeBranchId]);

  const strictDirectoryStaff = isAdminLike && users.length > 0;

  // High-Throughput Branch Aggregation: Single pass over activeDevices
  const { branchDataMap, metrics } = useMemo(() => {
    interface BranchAccumulator {
      posCount: number;
      sbCount: number;
      hqCount: number;
      reserveCount: number;
      completeCount: number;
      inFlightCount: number;
      faultyCount: number;
      totalDevices: number;
    }

    const bMap = new Map<string, BranchAccumulator>();
    for (let i = 0; i < controlledBranches.length; i++) {
      const acc: BranchAccumulator = {
        posCount: 0,
        sbCount: 0,
        hqCount: 0,
        reserveCount: 0,
        completeCount: 0,
        inFlightCount: 0,
        faultyCount: 0,
        totalDevices: 0,
      };
      if (controlledBranches[i].code) bMap.set(String(controlledBranches[i].code).trim(), acc);
      if (controlledBranches[i].id) bMap.set(String(controlledBranches[i].id).trim(), acc);
    }

    let totalDevices = 0;
    let totalReserve = 0;
    let totalLive = 0;
    let totalPos = 0;
    let totalSb = 0;
    let totalHq = 0;

    const len = activeDevices.length;
    for (let i = 0; i < len; i++) {
      const d = activeDevices[i];
      const acc = bMap.get(String(d.branchId || '').trim());
      if (!acc) continue;

      acc.totalDevices++;
      totalDevices++;

      if (d.type === 'POS Terminal') { acc.posCount++; totalPos++; }
      else if (d.type === 'Sound Box') { acc.sbCount++; totalSb++; }

      if (d.stage === 'HQ_STOCK') {
        acc.hqCount++;
        totalHq++;
      } else if (d.stage === 'BRANCH_RESERVE') {
        acc.reserveCount++;
        totalReserve++;
      } else if (d.stage === 'COMPLETE') {
        acc.completeCount++;
        totalLive++;
      } else if (d.stage === 'CONFIGURING') {
        acc.inFlightCount++;
      } else if (d.stage === 'FAULTY') {
        acc.faultyCount++;
      }
    }

    let totalStaff = 0;
    let lowReserveCount = 0;
    for (let i = 0; i < controlledBranches.length; i++) {
      const b = controlledBranches[i];
      const acc = bMap.get(b.code);
      const res = acc ? acc.reserveCount : 0;
      const staffFromDir = users.filter(
        (u) =>
          (String(u.branchId).trim() === String(b.code).trim() ||
           String(u.branchId).trim() === String(b.id).trim()) &&
          u.status !== 'Suspended' &&
          isUserInPhnomPenh(u)
      );
      const sCount = strictDirectoryStaff ? staffFromDir.length : (staffFromDir.length || (b.staff || []).length);
      totalStaff += sCount;
      if (b.code !== '100' && res < minReserve) lowReserveCount++;
    }

    return {
      branchDataMap: bMap,
      metrics: {
        totalBranches: controlledBranches.length,
        totalDevices,
        totalReserve,
        totalLive,
        totalPos,
        totalSb,
        totalStaff,
        totalHq,
        lowReserveCount,
      },
    };
  }, [controlledBranches, activeDevices, users, strictDirectoryStaff, minReserve]);

  const matchedBranches = useMemo(() => {
    return controlledBranches
      .map((b) => {
        const codeKey = String(b.code || '').trim();
        const idKey = String(b.id || '').trim();
        const acc = branchDataMap.get(codeKey) || (idKey ? branchDataMap.get(idKey) : undefined) || {
          posCount: 0,
          sbCount: 0,
          hqCount: 0,
          reserveCount: 0,
          completeCount: 0,
          inFlightCount: 0,
          faultyCount: 0,
          totalDevices: 0,
        };
        const staffList = users.filter(
          (u) =>
            (String(u.branchId).trim() === String(b.code).trim() ||
             String(u.branchId).trim() === String(b.id).trim()) &&
            u.status !== 'Suspended' &&
            isUserInPhnomPenh(u)
        );
        const lowReserve = b.code !== '100' && acc.reserveCount < minReserve;

        return {
          ...b,
          totalDevices: acc.totalDevices,
          posCount: acc.posCount,
          sbCount: acc.sbCount,
          hqCount: acc.hqCount,
          reserveCount: acc.reserveCount,
          completeCount: acc.completeCount,
          inFlightCount: acc.inFlightCount,
          faultyCount: acc.faultyCount,
          staffCount: strictDirectoryStaff ? staffList.length : (staffList.length || (b.staff || []).length),
          staffList,
          lowReserve,
        };
      })
      .filter((b) => {
        // Status filter
        if (statusFilter === 'LOW_RESERVE' && !b.lowReserve) return false;
        if (statusFilter === 'HEALTHY' && b.lowReserve) return false;

        // Search query
        if (!deferredQuery.trim()) return true;
        const q = deferredQuery.toLowerCase();
        return (
          b.code.toLowerCase().includes(q) ||
          b.name.toLowerCase().includes(q) ||
          (b.staff && b.staff.some((s) => s.toLowerCase().includes(q))) ||
          b.staffList.some((u) => u.name.toLowerCase().includes(q) || (u.empId && u.empId.toLowerCase().includes(q)))
        );
      });
  }, [controlledBranches, branchDataMap, users, strictDirectoryStaff, deferredQuery, statusFilter, minReserve]);
  const { sorted: enrichedBranches, sort: brSort, toggle: brToggle } = useSort<(typeof matchedBranches)[number]>(matchedBranches, {
    code: (b) => Number(b.code) || b.code, name: (b) => b.name, pos: (b) => b.posCount, sb: (b) => b.sbCount, total: (b) => b.totalDevices,
    reserve: inStock, live: (b) => b.completeCount, staff: (b) => b.staffCount, status: (b) => (b.lowReserve ? 1 : 0),
  });

  const pg = usePager(enrichedBranches.length, [searchQuery, statusFilter, brSort]);
  const pagedBranches = useMemo(() => enrichedBranches.slice(pg.start, pg.drawEnd), [enrichedBranches, pg.start, pg.drawEnd]);

  const editBranch = useMemo(
    () => enrichedBranches.find((b) => b.code === editBranchCode) || null,
    [enrichedBranches, editBranchCode]
  );

  const handleExportCsv = () => {
    const headers = [
      'No.',
      'Branch Name',
      'Branch Code',
      'POS Terminal',
      'Sound Box',
      'Total Units',
      'Branch Reserve',
      'HQ Stock',
      'Live Installed',
      'Staff Officers',
      'Reserve Status',
    ];
    const rows = enrichedBranches.map((b, idx) => [
      String(idx + 1),
      b.name,
      b.code,
      String(b.posCount),
      String(b.sbCount),
      String(b.totalDevices),
      String(b.reserveCount),
      String(b.hqCount || 0),
      String(b.completeCount),
      String(b.staffCount),
      b.lowReserve ? 'Low Reserve Alert' : 'Healthy',
    ]);
    const url = URL.createObjectURL(csvFile([headers, ...rows]));
    const link = document.createElement('a');
    link.href = url;
    link.download = `Branch_Codes_Inventory_Table_${todayPP()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-5">
      {/* KPI Overview Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="surface-card p-4 rounded-xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-zinc-100 text-zinc-800 border border-zinc-200 flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider">
              Connected Branches
            </div>
            <div className="text-lg font-bold font-figure text-slate-700">
              {metrics.totalBranches}
            </div>
            <div className="text-[10px] text-slate-400">Phnom Penh Network</div>
          </div>
        </div>

        <div className="surface-card p-4 rounded-xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider">
              Total Hardware Units
            </div>
            <div className="text-lg font-bold font-figure text-slate-700">
              {fmtNum(metrics.totalDevices)}
            </div>
            <div className="text-[10px] text-slate-400">
              {fmtNum(metrics.totalPos)} POS · {fmtNum(metrics.totalSb)} SB
            </div>
          </div>
        </div>

        <div className="surface-card p-4 rounded-xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider">
              Branch Reserves
            </div>
            <div className="text-lg font-bold font-figure text-slate-700">
              {fmtNum(metrics.totalReserve)}
            </div>
            <div className="text-[10px] text-slate-400">
              {metrics.totalHq > 0
                ? `Ready for Merchant (${fmtNum(metrics.totalHq)} HQ)`
                : 'Ready for Merchant'}
            </div>
          </div>
        </div>

        <div className="surface-card p-4 rounded-xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider">
              Live Installed
            </div>
            <div className="text-lg font-black font-figure text-emerald-700">
              {fmtNum(metrics.totalLive)}
            </div>
            <div className="text-[10px] text-slate-400">
              {metrics.totalDevices > 0
                ? `${Math.round((metrics.totalLive / metrics.totalDevices) * 100)}% deployed`
                : '0% deployed'}
            </div>
          </div>
        </div>

        <div className="surface-card p-4 rounded-xl border border-slate-200 shadow-xs flex items-center gap-3 col-span-2 sm:col-span-1">
          <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider">
              Assigned Staff
            </div>
            <div className="text-lg font-bold font-figure text-slate-700">
              {fmtNum(metrics.totalStaff)}
            </div>
            <div className="text-[10px] text-slate-400">Branch Field Officers</div>
          </div>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="surface-card shadow-md rounded-2xl overflow-hidden border border-slate-200/80">
        {/* Controls Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200/80 flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-3.5 bg-white">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#155484] text-white flex items-center justify-center shadow-xs shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-zinc-900 whitespace-nowrap">
                  Branch Codes Inventory Table
                </h2>
                <span className="text-xs font-mono font-bold text-slate-500 whitespace-nowrap">
                  · {enrichedBranches.length} Branches
                </span>
              </div>
              <p className="text-xs text-slate-500 truncate">
                Device unit breakdown, deployable reserves, and active merchant installations by branch
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <ClearFiltersButton active={!!searchQuery || statusFilter !== 'ALL'} onClear={() => { setSearchQuery(''); setStatusFilter('ALL'); }} />
            {/* Search Input */}
            <div className="relative w-48 sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search code, name, staff..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs font-medium border bg-slate-50 border-slate-200 text-slate-800 focus:bg-white focus:border-zinc-700 outline-none transition"
              />
            </div>

            {/* Status Filter */}
            <div
              className={CAPSULE_TRACK_CLS}
              role="tablist"
              aria-label="Branch status filter"
            >
              {[
                { id: 'ALL' as const, label: 'All', count: undefined, Icon: Building2, accent: 'text-[#004e75] dark:text-sky-400', dot: 'bg-[#004e75]' },
                { id: 'HEALTHY' as const, label: 'Healthy', count: undefined, Icon: CheckCircle2, accent: 'text-emerald-600 dark:text-emerald-400', dot: 'bg-emerald-500' },
                { id: 'LOW_RESERVE' as const, label: 'Low Reserve', count: metrics.lowReserveCount, Icon: AlertTriangle, accent: 'text-amber-500 dark:text-amber-400', dot: 'bg-amber-500' },
              ].map(({ id, label, count, dot }) => {
                const isActive = statusFilter === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setStatusFilter(id)}
                    className={`relative px-3 py-1.5 rounded-full text-xs transition-colors cursor-pointer select-none outline-none flex items-center gap-1.5 ${
                      isActive ? CAPSULE_BTN_ACTIVE_CLS : CAPSULE_BTN_INACTIVE_CLS
                    }`}
                  >
                    {isActive && (
                      <PillMotion
                        layoutId="branch-status-filter-pill"
                        aria-hidden
                        className={CAPSULE_PILL_CLS}
                        transition={SPRING_TAB_PILL}
                      />
                    )}
                    <span className={`w-2 h-2 rounded-full relative z-10 shrink-0 ${dot}`} aria-hidden />
                    <span className="relative z-10">{label}</span>
                    {count !== undefined && count > 0 && (
                      <span
                        className={`relative z-10 font-mono text-[10px] px-1.5 py-0.2 rounded-full transition-colors ${
                          isActive
                            ? CAPSULE_COUNT_WARN_ACTIVE_CLS
                            : 'bg-transparent border border-transparent text-amber-700 dark:text-amber-300 font-bold'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* View Switcher: Table (default) vs Cards */}
            <div
              className={CAPSULE_TRACK_CLS}
              role="tablist"
              aria-label="View switcher"
            >
              {[
                { id: 'TABLE' as const, label: 'Table', icon: List, accent: 'text-[#004e75] dark:text-sky-400' },
                { id: 'GRID' as const, label: 'Cards', icon: LayoutGrid, accent: 'text-sky-600 dark:text-sky-400' },
              ].map(({ id, label, icon: Icon, accent }) => {
                const isActive = displayLayout === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setDisplayLayout(id)}
                    className={`relative px-3 py-1.5 rounded-full text-xs transition-colors flex items-center gap-1.5 cursor-pointer select-none outline-none ${
                      isActive ? CAPSULE_BTN_NAVY_ACTIVE_CLS : CAPSULE_BTN_INACTIVE_CLS
                    }`}
                    title={id === 'TABLE' ? 'Table View (by Branch)' : 'Cards Grid'}
                  >
                    {isActive && (
                      <PillMotion
                        layoutId="branch-layout-view-pill"
                        aria-hidden
                        className={CAPSULE_PILL_CLS}
                        transition={SPRING_TAB_PILL}
                      />
                    )}
                    <Icon className={`w-3.5 h-3.5 relative z-10 transition-colors ${accent}`} />
                    <span className="relative z-10">{label}</span>
                  </button>
                );
              })}
            </div>

            {/* CSV Export */}
            <button
              type="button"
              onClick={handleExportCsv}
              className="btn btn-secondary"
              title="Export Branch Codes Table to CSV"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* View Mode 1: Table by Branch (Default) */}
        {displayLayout === 'TABLE' ? (
          <div className="overflow-x-auto overflow-y-hidden">
            <table className="data-table branches-table w-full min-w-[1040px] table-fixed">
              <colgroup>
                {['4.0%', '18.6%', '9.0%', '6.8%', '8.0%', '7.0%', '9.4%', '8.2%', '6.2%', '9.2%', '6.8%', ...(canEdit ? ['6.8%'] : [])].map((w, idx) => (
                  <col key={idx} style={{ width: w }} />
                ))}
              </colgroup>
              <thead className="glass-table-thead text-[11px] font-extrabold uppercase tracking-wider text-white">
                <tr>
                  <th className="text-right">No.</th>
                  <SortTh k="name" sort={brSort} onSort={brToggle}>Branch Name</SortTh>
                  <SortTh k="code" sort={brSort} onSort={brToggle} align="center" className="text-center whitespace-nowrap">Branch Code</SortTh>
                  <SortTh k="pos" sort={brSort} onSort={brToggle} align="center" className="text-center">POS</SortTh>
                  <SortTh k="sb" sort={brSort} onSort={brToggle} align="center" className="text-center">Sound Box</SortTh>
                  <SortTh k="total" sort={brSort} onSort={brToggle} align="center" className="text-center">Total</SortTh>
                  <SortTh k="reserve" sort={brSort} onSort={brToggle} align="center" className="text-center">Reserve</SortTh>
                  <SortTh k="live" sort={brSort} onSort={brToggle} align="center" className="text-center">Live</SortTh>
                  <SortTh k="staff" sort={brSort} onSort={brToggle} align="center" className="text-center">Staff</SortTh>
                  <SortTh k="status" sort={brSort} onSort={brToggle} align="center" className="text-center">Status</SortTh>
                  <th className="text-center">Map</th>
                  {canEdit && <th className="text-center">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 text-xs bg-white">
                {enrichedBranches.length === 0 ? (
                  <tr>
                    <td colSpan={canEdit ? 12 : 11} className="py-12 text-center text-slate-400">
                      <Building2 className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      <p className="font-semibold">No branches match your search or filter.</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Try clearing search terms or changing status filter.
                      </p>
                    </td>
                  </tr>
                ) : (
                  pagedBranches.map((b, rowIdx) => {
                    const totalUnits = Math.max(b.totalDevices, 1);
                    const completePct = Math.round((b.completeCount / totalUnits) * 100);

                    return (
                        <tr key={b.code} className="hover:bg-slate-50/90 transition-colors">
                          <td className="text-right text-slate-500 tabular-nums">{pg.start + rowIdx + 1}</td>

                          {/* Branch Name */}
                          <td className="min-w-0">
                            <div
                              className="khmer font-medium text-zinc-900 text-[12.5px] truncate"
                              title={`${b.name} · ${b.region || 'Phnom Penh'}`}
                            >
                              {b.name}
                            </div>
                          </td>

                          {/* Branch Code */}
                          <td className="text-center font-mono">
                            <span className="inline-block px-2 py-0.5 rounded-lg text-[11.5px] font-mono font-medium bg-slate-100 text-slate-700 whitespace-nowrap tabular-nums">
                              {b.code}
                            </span>
                          </td>

                          {/* POS Terminal Count */}
                          <td className="text-center">
                            <span className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                              <Cpu className="w-3.5 h-3.5 text-[#184e77] shrink-0" />
                              <span className="w-[38px] text-left">{fmtNum(b.posCount)}</span>
                            </span>
                          </td>

                          {/* Sound Box Count */}
                          <td className="text-center">
                            <span className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                              <Volume2 className="w-3.5 h-3.5 text-[#4F518C] shrink-0" />
                              <span className="w-[38px] text-left">{fmtNum(b.sbCount)}</span>
                            </span>
                          </td>

                          {/* Total Units */}
                          <td className="text-center font-mono font-semibold text-xs text-zinc-900 tabular-nums whitespace-nowrap">
                            {fmtNum(b.totalDevices)}
                          </td>

                          {/* Branch Reserve */}
                          <td className="text-center font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                            {b.code === '100' ? (
                              <span
                                title={`Head Office central stock: ${fmtNum(b.hqCount)}${b.reserveCount > 0 ? `, branch reserve: ${fmtNum(b.reserveCount)}` : ''}`}
                              >
                                {fmtNum(inStock(b))}
                              </span>
                            ) : (
                              <span>{fmtNum(b.reserveCount)}</span>
                            )}
                          </td>

                          {/* Live Installed */}
                          <td className="text-center whitespace-nowrap">
                            <span className="font-mono font-semibold text-emerald-700 text-xs tabular-nums">
                              {fmtNum(b.completeCount)}
                            </span>
                            <span className="text-[10.5px] text-slate-400 font-mono tabular-nums">
                              {' '}· {completePct}%
                            </span>
                          </td>

                          {/* Staff Count */}
                          <td className="text-center">
                            <span className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                              <Users className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="w-[24px] text-left">{fmtNum(b.staffCount)}</span>
                            </span>
                          </td>

                          {/* Reserve Status */}
                          <td className="text-center">
                            {b.lowReserve ? (
                              <span title={`Reserve ${fmtNum(b.reserveCount)} is below the minimum of ${minReserve} set in Settings`} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
                                <AlertTriangle className="w-2.5 h-2.5 text-amber-600 shrink-0" />
                                <span>Low Reserve</span>
                              </span>
                            ) : (
                              <span title={b.code === '100' ? 'Head Office is not checked for reserve' : `Reserve meets the minimum of ${minReserve} set in Settings`} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 whitespace-nowrap">
                                <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
                                <span>Healthy</span>
                              </span>
                            )}
                          </td>

                          {/* Map */}
                          <td className="text-center whitespace-nowrap">
                            {mapUrlOf(b) ? (
                              <a
                                href={mapUrlOf(b)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11.5px] font-medium transition inline-flex items-center gap-1"
                                title={`Open ${b.name} in Google Maps`}
                                aria-label={`Open ${b.name} in Google Maps`}
                              >
                                <MapPin className="w-3 h-3 text-slate-500 shrink-0" aria-hidden="true" />
                                <span>Map</span>
                              </a>
                            ) : <span className="text-slate-400">—</span>}
                          </td>

                          {/* Edit: the only action (branch name, staff, map) */}
                          {canEdit && (
                            <td className="text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => openEditBranch(b)}
                                className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11.5px] font-medium transition inline-flex items-center gap-1 cursor-pointer"
                                title={`Edit Branch Code ${b.code}`}
                              >
                                <Edit3 className="w-3 h-3 text-slate-500 shrink-0" aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                            </td>
                          )}
                        </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
          /* View Mode 2: Cards Grid */
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {pagedBranches.map((b, idx) => {
              const isHQ = b.code === '100';
              const totalUnits = Math.max(b.totalDevices, 1);
              const completePct = Math.round((b.completeCount / totalUnits) * 100);
              const reservePct = Math.round((b.reserveCount / totalUnits) * 100);

              return (
                <motion.div
                  key={b.code}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, delay: Math.min(idx * 0.02, 0.25) }}
                  whileHover={{ y: -2, transition: { duration: 0.15 } }}
                  className="surface-card shadow-md hover:shadow-lg p-5 relative overflow-hidden flex flex-col justify-between transition-all hover:border-zinc-400 rounded-xl border border-slate-200"
                >
                  <div
                    className={`absolute top-0 left-0 right-0 h-1 ${
                      isHQ
                        ? 'bg-slate-700'
                        : b.lowReserve
                        ? 'bg-amber-600'
                        : 'bg-[#18191e]'
                    }`}
                  />

                  <div>
                    <div className="flex items-start justify-between gap-3 mb-3.5">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-mono text-[11px] font-extrabold text-zinc-900">
                            Branch Code: {b.code}
                          </span>
                          {b.lowReserve && (
                            <span className="text-[10px] font-bold text-amber-700 flex items-center gap-1">
                              · <AlertTriangle className="w-3 h-3" /> Reserve Low
                            </span>
                          )}
                        </div>
                        <h3 className="text-base font-extrabold tracking-tight text-zinc-900">
                          {b.name}
                        </h3>
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{b.region || 'Phnom Penh'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2 mb-4">
                      <div className="surface-inset-light p-2.5 text-center">
                        <div className="text-base font-black font-figure text-zinc-900">
                          {b.totalDevices}
                        </div>
                        <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                          Total
                        </div>
                      </div>

                      <div className="surface-inset-light p-2.5 text-center">
                        <div className="text-base font-black font-figure text-zinc-900">
                          {fmtNum(inStock(b))}
                        </div>
                        <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                          Reserve
                        </div>
                      </div>

                      <div className="surface-inset-light p-2.5 text-center">
                        <div className="text-base font-black font-figure text-emerald-700">
                          {b.completeCount}
                        </div>
                        <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                          Live
                        </div>
                      </div>

                      <div className="surface-inset-light p-2.5 text-center">
                        <div className="text-base font-black font-figure text-slate-700">
                          {b.inFlightCount}
                        </div>
                        <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                          In-Flight
                        </div>
                      </div>
                    </div>

                    <div className="mb-3.5">
                      <div className="flex items-center justify-between text-[11px] font-mono mb-1.5">
                        <span className="text-slate-500">
                          POS: <strong className="text-zinc-900">{b.posCount}</strong> · Soundbox:{' '}
                          <strong className="text-zinc-900">{b.sbCount}</strong>
                        </span>
                        <span className="text-emerald-700 font-bold">
                          {completePct}% Installed
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full overflow-hidden flex bg-slate-200">
                        <div
                          style={{ width: `${completePct}%` }}
                          className="h-full bg-[#18191e]"
                        />
                        <div
                          style={{ width: `${reservePct}%` }}
                          className="h-full bg-slate-400"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-200/80 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
                      <Users className="w-3.5 h-3.5 text-zinc-700" />
                      <span>{b.staffCount} Staff Officers</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {canEdit && <button
                        type="button"
                        onClick={() => openEditBranch(b)}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold border bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700 transition inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3 text-slate-500" aria-hidden="true" />
                        <span>Edit</span>
                      </button>}
                      {mapUrlOf(b) && (
                        <a
                          href={mapUrlOf(b)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold border bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700 transition inline-flex items-center gap-1"
                          aria-label={`Open ${b.name} in Google Maps`}
                        >
                          <MapPin className="w-3 h-3 text-slate-500" aria-hidden="true" />
                          <span>Map</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectBranchFilter(b.code)}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold border bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700 transition flex items-center gap-1 cursor-pointer"
                      >
                        <span>Stock Ledger</span>
                        <ArrowUpRight className="w-3 h-3 text-slate-500" />
                      </button>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
        <Pager pg={pg} label="branches" />
      </div>

      {/* Edit Branch window: the update form only */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {editBranch && canEdit && onSaveBranch && (
              <RightDrawerFrame
                onClose={() => setEditBranchCode(null)}
                zClass="z-[9999]"
                isLight={isLight}
                ariaLabel={`Edit ${editBranch.name}`}
              >
                  {/* SIM-Style Corporate Blue Header Bar */}
                  <div className={SIM_HEADER_CLS}>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={SIM_ICON_BOX_CLS}>
                          <Building2 className="w-4 h-4 text-[#5cc8ff]" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="text-base font-bold text-white tracking-tight truncate">
                              {editBranch.name}
                            </h3>
                            <span className={SIM_HEADER_TAG_CLS}>
                              Branch Code {editBranch.code}
                            </span>
                          </div>
                          <p className="text-[11.5px] text-slate-300 mt-0.5 truncate">
                            Update branch name, staff and map location
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {mapUrlOf(editBranch) && (
                          <a
                            href={mapUrlOf(editBranch)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border bg-white/12 hover:bg-white/20 text-white border-transparent transition inline-flex items-center gap-1"
                            aria-label={`Open ${editBranch.name} in Google Maps`}
                          >
                            <MapPin className="w-3 h-3" aria-hidden="true" />
                            <span>Open Map</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditBranchCode(null)}
                          aria-label="Close"
                          className={SIM_CLOSE_BTN_CLS}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Modal Body */}
                  <div className="p-6 flex-1 min-h-0 overflow-y-auto space-y-4 text-xs">
                      <form
                        id="brEditForm"
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (editSaving) return;
                          // (SQL 34) map link: Google Maps only; location: both or neither, a real place
                          const link = editMap.trim();
                          if (link && !safeMapLink(link)) { setEditMapErr('Map link: paste a Google Maps link (https://…google… or maps.app.goo.gl).'); return; }
                          const la = editLat.trim(), lo = editLng.trim();
                          let lat: number | null = null, lng: number | null = null;
                          if (la || lo) {
                            lat = Number(la); lng = Number(lo);
                            if (!la || !lo || !okLatLng(lat, lng)) { setEditMapErr('Location: enter both latitude and longitude (e.g. 11.556312 and 104.928211), or leave both empty.'); return; }
                          }
                          setEditMapErr('');
                          const mapChanged = link !== (editBranch.mapLink || '') ||
                            lat !== (okLatLng(editBranch.lat, editBranch.lng) ? editBranch.lat : null) ||
                            lng !== (okLatLng(editBranch.lat, editBranch.lng) ? editBranch.lng : null);
                          setEditSaving(true);
                          try {
                            const ok = await onSaveBranch(editBranch, { name: editName, staff: editStaff, ...(mapChanged ? { map: { mapLink: link, lat, lng } } : {}) });
                            if (ok) setEditBranchCode(null);
                          } finally {
                            setEditSaving(false);
                          }
                        }}
                        className={`p-4 rounded-2xl border space-y-3 ${
                          isLight ? 'bg-sky-50/50 border-[#155484]/25 shadow-2xs' : 'bg-[#161a24] border-slate-700/70'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-[#155484] dark:text-sky-300 flex items-center gap-1.5">
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Branch Details</span>
                          </h4>
                          <span className="text-[10px] font-mono text-slate-500">Code locked</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                              Branch Name *
                            </label>
                            <input
                              type="text"
                              required
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="w-full px-3 py-2 rounded-xl text-xs border bg-white border-slate-200 text-slate-900 outline-none focus:border-[#155484]"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                              Assigned Staff (Comma Separated)
                            </label>
                            <input
                              type="text"
                              value={editStaff}
                              onChange={(e) => setEditStaff(e.target.value)}
                              placeholder="e.g. STAFF Golf (91008), STAFF Charlie (91004)"
                              className="w-full px-3 py-2 rounded-xl text-xs border bg-white border-slate-200 text-slate-900 outline-none focus:border-[#155484]"
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                          <div className="sm:col-span-2">
                            <label htmlFor="brMapLink" className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                              Google Map Link
                            </label>
                            <input
                              id="brMapLink"
                              type="url"
                              inputMode="url"
                              value={editMap}
                              onChange={(e) => { setEditMap(e.target.value); if (!editLat.trim() && !editLng.trim()) takeLatLng(e.target.value); }}
                              placeholder="https://maps.app.goo.gl/…"
                              className="w-full px-3 py-2 rounded-xl text-xs border bg-white border-slate-200 text-slate-900 outline-none focus:border-[#155484]"
                            />
                          </div>
                          <div>
                            <label htmlFor="brLat" className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                              Latitude
                            </label>
                            <input
                              id="brLat"
                              type="text"
                              inputMode="decimal"
                              value={editLat}
                              onChange={(e) => { if (!takeLatLng(e.target.value)) setEditLat(e.target.value); }}
                              placeholder="11.556312"
                              className="w-full px-3 py-2 rounded-xl text-xs font-mono border bg-white border-slate-200 text-slate-900 outline-none focus:border-[#155484]"
                            />
                          </div>
                          <div>
                            <label htmlFor="brLng" className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                              Longitude
                            </label>
                            <input
                              id="brLng"
                              type="text"
                              inputMode="decimal"
                              value={editLng}
                              onChange={(e) => setEditLng(e.target.value)}
                              placeholder="104.928211"
                              className="w-full px-3 py-2 rounded-xl text-xs font-mono border bg-white border-slate-200 text-slate-900 outline-none focus:border-[#155484]"
                            />
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Pasting a full Google Maps link, or "11.556312, 104.928211" in Latitude, fills both coordinates. The Merchant Visit app uses the location to fill "Distance from branch".
                        </p>
                        {editMapErr && <p role="alert" className="text-[11px] font-semibold text-rose-600">{editMapErr}</p>}
                      </form>
                  </div>

                  {/* Footer */}
                  <div className={SIM_FOOTER_CLS}>
                    <button
                      type="button"
                      onClick={() => setEditBranchCode(null)}
                      className={SIM_BTN_CANCEL_CLS}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      form="brEditForm"
                      disabled={editSaving || !editName.trim()}
                      className={SIM_BTN_PRIMARY_CLS}
                    >
                      {editSaving ? 'Saving…' : 'Save Changes'}
                    </button>
                  </div>
              </RightDrawerFrame>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
};
