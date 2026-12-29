import React from 'react';

/**
 * (27 Dec 2026) The sidebar while the portal's code is still loading after a browser refresh. It has the measurements of
 * the real sidebar (Header.tsx: same width, rows, spacing, folded group, collapsed state and scroll position), so nothing
 * moves when the real one takes its place. The real sidebar notes its rows here: per group, the sub-rows shown under each row.
 */
const SHAPE_KEY = 'sidebar.shape';
const DEFAULT_SHAPE = [[0, 0, 0, 0, 0, 0, 5], [0, 0, 3, 0, 0, 0, 0]];

export function keepSidebarShape(shape: string) {
  try { localStorage.setItem(SHAPE_KEY, shape); } catch { /* private mode */ }
}

function readShape(): number[][] {
  try {
    const s = JSON.parse(localStorage.getItem(SHAPE_KEY) || '');
    if (Array.isArray(s) && s.length && s.every((g) => Array.isArray(g) && g.length < 30 && g.every((n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) < 20))) return s;
  } catch { /* first visit, or private mode */ }
  return DEFAULT_SHAPE;
}

const WIDTHS = ['w-20', 'w-28', 'w-24', 'w-32', 'w-24', 'w-28'];

export default function SidebarPlaceholder() {
  const collapsed = (() => { try { return localStorage.getItem('sidebar.collapsed') === '1'; } catch { return false; } })();
  const toSavedScroll = (el: HTMLDivElement | null) => {
    try { if (el) el.scrollTop = Number(sessionStorage.getItem('sidebar.scroll')) || 0; } catch { /* private mode */ }
  };
  const w = collapsed ? 'w-[72px]' : 'w-[244px]';
  return (
    <>
      <div aria-hidden className={`hidden md:block shrink-0 ${w}`} />
      <div aria-hidden data-sidebar-placeholder className={`sb-sidebar-gradient fixed inset-y-0 left-0 z-40 hidden md:flex flex-col select-none overflow-hidden ${w}`}>
        <div className="shrink-0 w-full h-[4.5rem] px-[18px] flex items-center gap-3 border-b border-white/12 bg-white/[0.02]">
          <div className="skeleton-dark w-9 h-9 rounded-xl shrink-0" />
          {!collapsed && <div className="flex-1 flex flex-col gap-1.5"><div className="skeleton-dark h-3 w-32" /><div className="skeleton-dark h-2.5 w-24" /></div>}
        </div>
        <div ref={toSavedScroll} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden no-scrollbar py-3 px-3 flex flex-col gap-3">
          {readShape().map((group, g) => (
            <div key={g} className="flex flex-col gap-1">
              <div className={`px-3 ${collapsed ? 'h-0' : 'h-5 pb-1 flex items-center'}`}>{!collapsed && <div className="skeleton-dark h-2 w-20" />}</div>
              <div className="flex flex-col gap-1">
                {group.map((sub, i) => (
                  <React.Fragment key={i}>
                    <div data-row className="w-full px-2.5 py-2 border border-transparent flex items-center gap-2.5 text-[13px]">
                      <div className="skeleton-dark w-7 h-7 shrink-0" />
                      {!collapsed && <div className={`skeleton-dark h-2.5 ${WIDTHS[(g + i) % WIDTHS.length]}`} />}
                    </div>
                    {sub > 0 && !collapsed && (
                      <div className="ml-[22px] pl-2.5 flex flex-col gap-0.5 border-l border-white/12">
                        {Array.from({ length: sub }, (_, k) => (
                          <div key={k} data-row className="min-h-[33.5px] px-2.5 py-1.5 border border-transparent flex items-center gap-2 text-[13px]">
                            <div className="skeleton-dark w-3.5 h-3.5 shrink-0" />
                            <div className={`skeleton-dark h-2.5 ${WIDTHS[(k + 2) % WIDTHS.length]}`} />
                          </div>
                        ))}
                      </div>
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="shrink-0 p-3 border-t border-white/10 bg-black/10"><div data-row className="w-full py-2.5 px-4 rounded-xl bg-white/[0.08] border border-white/12 text-xs">&nbsp;</div></div>
      </div>
    </>
  );
}
