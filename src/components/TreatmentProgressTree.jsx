import React, { useMemo } from 'react';

const STATUS_OPTIONS = [
  { value: 'pending', label: 'Chưa thực hiện' },
  { value: 'in_progress', label: 'Đang thực hiện' },
  { value: 'completed', label: 'Hoàn thành' },
  { value: 'skipped', label: 'Bỏ qua' },
];

const STATUS_STYLE = {
  pending: 'bg-slate-300',
  in_progress: 'bg-amber-500',
  completed: 'bg-emerald-600',
  skipped: 'bg-slate-400',
};

const buildChildren = (steps) => {
  const map = new Map();
  steps.forEach((step) => {
    const key = step.parent_progress_step_id || null;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(step);
  });
  map.forEach((items) => items.sort((a, b) => Number(a.step_order) - Number(b.step_order)));
  return map;
};

export default function TreatmentProgressTree({ steps = [], onUpdate }) {
  const childrenMap = useMemo(() => buildChildren(steps), [steps]);
  const roots = childrenMap.get(null) || [];
  const leaves = steps.filter((step) => !(childrenMap.get(step.id) || []).length);
  const counts = {
    completed: leaves.filter((step) => step.status === 'completed').length,
    in_progress: leaves.filter((step) => step.status === 'in_progress').length,
    pending: leaves.filter((step) => !['completed', 'in_progress', 'skipped'].includes(step.status)).length,
    skipped: leaves.filter((step) => step.status === 'skipped').length,
  };
  const total = leaves.length;
  const done = counts.completed + counts.skipped;
  const percent = total ? Math.round((done / total) * 100) : 0;

  const renderNode = (step, depth = 0, index = 0) => {
    const children = childrenMap.get(step.id) || [];
    const isLeaf = children.length === 0;
    return (
      <li key={step.id} className="min-w-0">
        <div className={`grid min-w-0 gap-2 border-b border-slate-100 py-2.5 sm:grid-cols-[minmax(0,1fr)_132px_132px_148px] sm:items-center ${depth === 0 ? 'bg-white' : ''}`}>
          <div className="flex min-w-0 items-start gap-2">
            <span className="mt-0.5 w-6 shrink-0 text-right text-[11px] tabular-nums text-slate-400">{index + 1}.</span>
            <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${STATUS_STYLE[step.status] || STATUS_STYLE.pending}`} aria-hidden="true" />
            <div className="min-w-0">
              <p className={`break-words text-sm ${depth === 0 ? 'font-semibold text-slate-800' : 'text-slate-700'}`}>{step.step_name}</p>
              {step.note && <p className="mt-0.5 text-xs text-slate-500">{step.note}</p>}
              {children.length > 0 && <p className="mt-0.5 text-[11px] text-slate-400">{children.length} bước trực tiếp</p>}
            </div>
          </div>
          <label className="grid grid-cols-[76px_minmax(0,1fr)] items-center gap-2 text-[11px] text-slate-500 sm:block">
            <span className="sm:mb-1 sm:block">Ngày dự kiến</span>
            <input type="date" value={step.planned_date || ''} onChange={(event) => onUpdate(step, { planned_date: event.target.value || null })} className="input-portal min-h-8 w-full py-1 text-xs" />
          </label>
          <label className="grid grid-cols-[76px_minmax(0,1fr)] items-center gap-2 text-[11px] text-slate-500 sm:block">
            <span className="sm:mb-1 sm:block">Ngày thực tế</span>
            <input type="date" value={step.actual_date || ''} onChange={(event) => onUpdate(step, { actual_date: event.target.value || null })} className="input-portal min-h-8 w-full py-1 text-xs" />
          </label>
          <label className="grid grid-cols-[76px_minmax(0,1fr)] items-center gap-2 text-[11px] text-slate-500 sm:block">
            <span className="sm:mb-1 sm:block">Trạng thái</span>
            <select value={step.status || 'pending'} onChange={(event) => onUpdate(step, { status: event.target.value })} className="input-portal min-h-8 w-full py-1 text-xs">
              {STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
        </div>
        {children.length > 0 && (
          <ol className="ml-3 border-l border-slate-200 pl-3 sm:ml-5 sm:pl-4">
            {children.map((child, childIndex) => renderNode(child, depth + 1, childIndex))}
          </ol>
        )}
      </li>
    );
  };

  if (!steps.length) return null;

  return (
    <section className="mt-4 border-t border-slate-200 pt-3" aria-label="Tiến độ quy trình điều trị">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-slate-700">Tiến độ quy trình</p>
        <span className="text-xs tabular-nums text-slate-500">{done}/{total} công việc hoàn tất · {percent}%</span>
      </div>
      <div className="mb-3 flex h-2 w-full overflow-hidden rounded-sm bg-slate-100" role="progressbar" aria-label="Tiến độ điều trị" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        {total > 0 && <>
          <span className="h-full bg-emerald-600" style={{ width: `${(counts.completed / total) * 100}%` }} />
          <span className="h-full bg-amber-500" style={{ width: `${(counts.in_progress / total) * 100}%` }} />
          <span className="h-full bg-slate-300" style={{ width: `${(counts.pending / total) * 100}%` }} />
          <span className="h-full bg-slate-400" style={{ width: `${(counts.skipped / total) * 100}%` }} />
        </>}
      </div>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
        <span><span className="mr-1 inline-block h-2 w-2 bg-emerald-600" />Hoàn thành {counts.completed}</span>
        <span><span className="mr-1 inline-block h-2 w-2 bg-amber-500" />Đang thực hiện {counts.in_progress}</span>
        <span><span className="mr-1 inline-block h-2 w-2 bg-slate-300" />Chưa thực hiện {counts.pending}</span>
        <span><span className="mr-1 inline-block h-2 w-2 bg-slate-400" />Bỏ qua {counts.skipped}</span>
      </div>
      <ol className="divide-y divide-slate-100">
        {roots.map((root, index) => renderNode(root, 0, index))}
      </ol>
    </section>
  );
}
