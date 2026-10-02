import { useEffect, useMemo, useState } from 'react';
import { Check, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { isLayoutType, type FormDefinition, type FormField } from './engine/form-definition';
import { computeCalculated, validateSubmission, validateValue, visibleFieldIds, type AnswerMap } from './engine/form-engine';
import { FieldInput } from './fields/FieldInput';
import type { UploadFn } from './upload';

interface Props {
  definition: FormDefinition;
  onSubmit: (data: AnswerMap) => void | Promise<void>;
  submitting?: boolean;
  submitLabel?: string;
  /** Existing answers (edit) — otherwise field defaults are used. */
  initial?: AnswerMap;
  /** Errors returned by the server, keyed by field key. */
  serverErrors?: Record<string, string>;
  upload?: UploadFn;
  /** Render without action buttons' submit (read-only preview). */
  preview?: boolean;
  /** When given, shows a "Save and finish later" button that hands over the answers so far. */
  onSaveDraft?: (values: AnswerMap) => void | Promise<void>;
  savingDraft?: boolean;
}

function initialValues(def: FormDefinition, initial?: AnswerMap): AnswerMap {
  const v: AnswerMap = {};
  for (const f of def.fields) {
    if (initial && f.key in initial) v[f.key] = initial[f.key];
    else if (f.defaultValue !== undefined) v[f.key] = f.defaultValue;
  }
  return v;
}

/** Renders any form definition: steps, conditional visibility, per-step + final validation. */
export function FormRenderer({ definition, onSubmit, submitting, submitLabel, initial, serverErrors, upload, preview, onSaveDraft, savingDraft }: Props) {
  const [values, setValues] = useState<AnswerMap>(() => initialValues(definition, initial));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => { if (serverErrors) setErrors(serverErrors); }, [serverErrors]);

  const visible = useMemo(() => visibleFieldIds(definition, values), [definition, values]);
  // Live totals for calculated fields. Display only: the server recomputes them when the form is submitted.
  const computed = useMemo(() => computeCalculated(definition, values, visible), [definition, values, visible]);
  const firstStep = definition.steps[0]!.id;
  const fieldsOfStep = (i: number): FormField[] =>
    definition.fields.filter((f) => (f.stepId ?? firstStep) === definition.steps[i]!.id && visible.has(f.id));

  // Steps whose questions are all hidden are skipped entirely.
  const activeSteps = useMemo(() => {
    const idx = definition.steps.map((_, i) => i).filter((i) => fieldsOfStep(i).length > 0);
    return idx.length ? idx : [0];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [definition, visible]);
  const position = Math.max(0, activeSteps.indexOf(stepIndex));
  const current = activeSteps[position] ?? 0;
  const isLast = position === activeSteps.length - 1;

  const setValue = (field: FormField, v: unknown) => {
    setValues((prev) => {
      const next = { ...prev };
      if (v === undefined) delete next[field.key]; else next[field.key] = v;
      return next;
    });
    if (errors[field.key]) setErrors((prev) => { const { [field.key]: _drop, ...rest } = prev; return rest; });
  };

  const validateStep = (i: number): Record<string, string> => {
    const errs: Record<string, string> = {};
    for (const f of fieldsOfStep(i)) {
      if (isLayoutType(f.type)) continue;
      const r = validateValue(f, values[f.key]);
      if (r.ok === 'empty') { if (f.required) errs[f.key] = 'This field is required'; }
      else if (!r.ok) errs[f.key] = r.error;
    }
    return errs;
  };

  const next = () => {
    const errs = validateStep(current);
    setErrors(errs);
    if (Object.keys(errs).length === 0) setStepIndex(activeSteps[position + 1]!);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (preview) return;
    if (!isLast) return next();
    const { data, errors: errs } = validateSubmission(definition, values);
    if (Object.keys(errs).length) {
      setErrors(errs);
      const bad = definition.fields.find((f) => errs[f.key]);
      if (bad) setStepIndex(Math.max(0, definition.steps.findIndex((s) => s.id === (bad.stepId ?? firstStep))));
      return;
    }
    void onSubmit(data);
  };

  const step = definition.steps[current]!;
  const multi = activeSteps.length > 1;

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      {multi && (
        <ol className="flex items-center gap-2" aria-label="Form progress">
          {activeSteps.map((si, i) => (
            <li key={si} className="flex items-center gap-2">
              <span className={cn(
                'grid size-6 place-items-center rounded-full text-xs font-semibold',
                i < position ? 'bg-primary text-primary-foreground' : i === position ? 'border-2 border-primary text-primary' : 'border text-muted-foreground',
              )}>
                {i < position ? <Check className="size-3" /> : i + 1}
              </span>
              {i < activeSteps.length - 1 && <span className="h-px w-5 bg-border" />}
            </li>
          ))}
        </ol>
      )}

      <div>
        {(multi || step.title) && <h2 className="text-2xl font-semibold">{step.title}</h2>}
        {step.description && <p className="mt-1 text-sm text-muted-foreground">{step.description}</p>}
      </div>

      <div className="space-y-5">
        {fieldsOfStep(current).map((f) => (
          <FieldInput key={f.id} field={f} value={f.type === 'calculated' ? computed[f.key] : values[f.key]} error={errors[f.key]} onChange={(v) => setValue(f, v)} upload={upload} disabled={submitting} />
        ))}
        {fieldsOfStep(current).length === 0 && <p className="text-sm text-muted-foreground">This form has no questions yet.</p>}
      </div>

      {!preview && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-2">
            {multi && position > 0 && <Button type="button" variant="ghost" onClick={() => setStepIndex(activeSteps[position - 1]!)}>Back</Button>}
            {onSaveDraft && <Button type="button" variant="outline" disabled={savingDraft || submitting} onClick={() => void onSaveDraft(values)}><Save /> {savingDraft ? 'Saving…' : 'Save and finish later'}</Button>}
          </div>
          <Button type="submit" disabled={submitting}>
            {isLast ? (submitting ? 'Submitting…' : submitLabel ?? definition.submitLabel ?? 'Submit') : 'Continue'}
          </Button>
        </div>
      )}
    </form>
  );
}
