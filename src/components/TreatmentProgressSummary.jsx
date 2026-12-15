import React from 'react';

const COMPLETED_STATUSES = new Set(['completed']);
const IN_PROGRESS_STATUSES = new Set(['in_progress']);
const SKIPPED_STATUSES = new Set(['skipped']);

/**
 * A treatment's progress is calculated from its leaf workflow nodes.
 * Parent nodes are containers when they have children, so counting both
 * parents and children would inflate the denominator.
 */
const getTreatmentProgress = (treatment) => {
  const steps = Array.isArray(treatment?.treatment_progress_steps)
    ? treatment.treatment_progress_steps
    : [];

  if (steps.length === 0) {
    return {
      hasWorkflow: false,
      completed: 0,
      inProgress: 0,
      skipped: 0,
      total: 0,
      percentage: 0,
      isComplete: false,
    };
  }

  const parentIds = new Set(
    steps
      .map((step) => step?.parent_progress_step_id)
      .filter(Boolean)
  );

  let leafSteps = steps.filter((step) => !parentIds.has(step.id));

  // Defensive fallback for malformed/cyclic data: never show a blank summary.
  if (leafSteps.length === 0) {
    leafSteps = steps;
  }

  const completed = leafSteps.filter((step) =>
    COMPLETED_STATUSES.has(String(step?.status || '').trim().toLowerCase())
  ).length;

  const inProgress = leafSteps.filter((step) =>
    IN_PROGRESS_STATUSES.has(String(step?.status || '').trim().toLowerCase())
  ).length;

  const skipped = leafSteps.filter((step) =>
    SKIPPED_STATUSES.has(String(step?.status || '').trim().toLowerCase())
  ).length;

  const total = leafSteps.length;
  const percentage = total > 0
    ? Math.round((completed / total) * 100)
    : 0;

  return {
    hasWorkflow: true,
    completed,
    inProgress,
    skipped,
    total,
    percentage,
    isComplete: total > 0 && completed === total,
  };
};

const getTreatmentName = (treatment) =>
  treatment?.services?.name || treatment?.service_name || 'Phiếu điều trị';

const TreatmentProgressRow = ({ treatment }) => {
  const progress = getTreatmentProgress(treatment);
  const treatmentName = getTreatmentName(treatment);
  const occurrence = Number(treatment?._serviceOccurrence) || 1;

  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex min-w-0 items-center justify-between gap-3">
        <p
          className="min-w-0 truncate text-[11px] font-medium leading-4 text-slate-600"
          title={treatmentName}
        >
          {treatmentName}
          {occurrence > 1 ? ` · Lần ${occurrence}` : ''}
        </p>

        {progress.hasWorkflow ? (
          <span
            className={`shrink-0 text-[11px] font-semibold tabular-nums ${
              progress.isComplete ? 'text-emerald-700' : 'text-slate-700'
            }`}
          >
            {progress.percentage}%
          </span>
        ) : (
          <span className="shrink-0 text-[10px] font-medium text-slate-400">
            Chưa có quy trình
          </span>
        )}
      </div>

      {progress.hasWorkflow ? (
        <>
          <div
            className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
            role="progressbar"
            aria-label={`Tiến độ ${treatmentName}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress.percentage}
            aria-valuetext={`${progress.completed} trên ${progress.total} bước hoàn thành`}
          >
            <div
              className={`h-full rounded-full transition-[width] duration-300 ease-out motion-reduce:transition-none ${
                progress.isComplete ? 'bg-emerald-600' : 'bg-[#025899]'
              }`}
              style={{ width: `${progress.percentage}%` }}
            />
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] leading-4 text-slate-500">
            <span>
              <span className="font-semibold tabular-nums text-slate-700">
                {progress.completed}/{progress.total}
              </span>{' '}
              bước hoàn thành
            </span>
            {progress.inProgress > 0 && (
              <span>{progress.inProgress} đang thực hiện</span>
            )}
            {progress.skipped > 0 && (
              <span>{progress.skipped} đã bỏ qua</span>
            )}
            {progress.isComplete && (
              <span className="font-semibold text-emerald-700">Hoàn tất</span>
            )}
          </div>
        </>
      ) : (
        <div className="h-1.5 w-full rounded-full bg-slate-100" aria-hidden="true" />
      )}
    </div>
  );
};

/**
 * Displays one progress bar per treatment because a patient can have
 * multiple independent treatment records, each with its own workflow.
 */
const TreatmentProgressSummary = ({ treatments = [], error = null }) => {
  if (!Array.isArray(treatments) || treatments.length === 0) {
    return (
      <div className="mt-2 text-[11px] leading-4 text-slate-400" role={error ? 'alert' : undefined}>
        {error ? 'Không tải được tiến độ điều trị' : 'Chưa có phiếu điều trị'}
      </div>
    );
  }

  return (
    <div className="mt-2.5 w-full max-w-[320px] space-y-2.5">
      {treatments.map((treatment, index) => (
        <TreatmentProgressRow
          key={treatment?.id || `${getTreatmentName(treatment)}-${index}`}
          treatment={treatment}
        />
      ))}
    </div>
  );
};

export default TreatmentProgressSummary;
