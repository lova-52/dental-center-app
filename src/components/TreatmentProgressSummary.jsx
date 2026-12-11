import React from 'react';

const TreatmentProgressSummary = ({ treatments = [] }) => {
  if (!treatments.length) return null;

  return (
    <div className="mt-2 max-w-[420px] space-y-2.5" aria-label="Tiến độ điều trị của bệnh nhân">
      {treatments.map((treatment) => {
        const steps = treatment.treatment_progress_steps || [];
        const parentIds = new Set(steps.map((step) => step.parent_progress_step_id).filter(Boolean));
        const leaves = steps.filter((step) => !parentIds.has(step.id));
        const counts = {
          completed: leaves.filter((step) => step.status === 'completed').length,
          inProgress: leaves.filter((step) => step.status === 'in_progress').length,
          skipped: leaves.filter((step) => step.status === 'skipped').length,
          pending: leaves.filter((step) => !['completed', 'in_progress', 'skipped'].includes(step.status)).length,
        };
        const total = leaves.length;
        const resolved = counts.completed + counts.skipped;
        const percent = total ? Math.round((resolved / total) * 100) : 0;
        const serviceName = treatment.services?.name || 'Phiếu điều trị';
        const occurrence = treatment._serviceOccurrence > 1 ? ` · Lần ${treatment._serviceOccurrence}` : '';

        return (
          <div key={treatment.id} className="min-w-0">
            <div className="mb-1 flex min-w-0 items-center justify-between gap-2 text-[11px]">
              <span className="min-w-0 truncate font-medium text-slate-600" title={`${serviceName}${occurrence}`}>
                {serviceName}{occurrence}
              </span>
              <span className="shrink-0 tabular-nums text-slate-500">
                {total ? `${resolved}/${total} · ${percent}%` : 'Chưa có quy trình'}
              </span>
            </div>
            {total > 0 ? (
              <>
                <div
                  className="flex h-1.5 w-full overflow-hidden rounded-sm bg-slate-100"
                  role="progressbar"
                  aria-label={`Tiến độ ${serviceName}${occurrence}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percent}
                >
                  <span className="h-full bg-emerald-600" style={{ width: `${counts.completed / total * 100}%` }} />
                  <span className="h-full bg-amber-500" style={{ width: `${counts.inProgress / total * 100}%` }} />
                  <span className="h-full bg-slate-300" style={{ width: `${counts.pending / total * 100}%` }} />
                  <span className="h-full bg-slate-400" style={{ width: `${counts.skipped / total * 100}%` }} />
                </div>
                <div className="mt-1 flex flex-wrap gap-x-2.5 text-[10px] leading-4 text-slate-400">
                  <span>Hoàn thành {counts.completed}</span>
                  <span>Đang làm {counts.inProgress}</span>
                  <span>Chưa làm {counts.pending}</span>
                  {counts.skipped > 0 && <span>Bỏ qua {counts.skipped}</span>}
                </div>
              </>
            ) : (
              <div className="h-1.5 w-full rounded-sm bg-slate-100" />
            )}
          </div>
        );
      })}
    </div>
  );
};

export default TreatmentProgressSummary;
