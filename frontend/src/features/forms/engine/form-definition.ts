/**
 * CLIENT COPY of backend/src/modules/forms/form-definition.ts (the apps share no code).
 * Used for rendering, instant validation and conditional visibility only.
 * The backend re-validates every submission and is authoritative - keep both in sync.
 */
import { z } from 'zod';

export const INPUT_FIELD_TYPES = [
  'text', 'textarea', 'number', 'email', 'phone', 'url', 'password',
  'date', 'time', 'datetime',
  'dropdown', 'multiselect', 'radio', 'checkbox',
  'file', 'image', 'rating', 'address', 'signature',
] as const;
export const LAYOUT_FIELD_TYPES = ['section', 'info'] as const;
export const FIELD_TYPES = [...INPUT_FIELD_TYPES, ...LAYOUT_FIELD_TYPES] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const OPTION_TYPES: readonly FieldType[] = ['dropdown', 'multiselect', 'radio'];
export const isLayoutType = (t: FieldType) => (LAYOUT_FIELD_TYPES as readonly string[]).includes(t);

export const RULE_OPS = ['eq', 'neq', 'in', 'notIn', 'contains', 'gt', 'gte', 'lt', 'lte', 'filled', 'empty'] as const;

export const ruleSchema = z.object({
  /** key of the field whose answer is tested */
  field: z.string().min(1).max(40),
  op: z.enum(RULE_OPS),
  value: z.union([z.string().max(200), z.number(), z.boolean(), z.array(z.string().max(200)).max(50)]).optional(),
});

export const conditionSchema = z.object({
  combinator: z.enum(['all', 'any']).default('all'),
  rules: z.array(ruleSchema).min(1).max(10),
});
export type Rule = z.infer<typeof ruleSchema>;
export type Condition = z.infer<typeof conditionSchema>;

const optionSchema = z.object({ label: z.string().trim().min(1).max(100), value: z.string().trim().min(1).max(100) });

export const fieldSchema = z.object({
  id: z.string().min(1).max(40),
  type: z.enum(FIELD_TYPES),
  /** machine key the answer is stored under */
  key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, 'Use lowercase letters, numbers and underscores'),
  label: z.string().trim().max(200),
  helpText: z.string().max(500).optional(),
  placeholder: z.string().max(200).optional(),
  /** Info-block body / section description (plain text). */
  content: z.string().max(2000).optional(),
  required: z.boolean().default(false),
  defaultValue: z.union([z.string().max(500), z.number(), z.boolean(), z.array(z.string().max(200)).max(50)]).optional(),
  options: z.array(optionSchema).max(100).optional(),
  validation: z
    .object({
      min: z.number().optional(),
      max: z.number().optional(),
      minLength: z.number().int().min(0).max(10000).optional(),
      maxLength: z.number().int().min(1).max(10000).optional(),
    })
    .optional(),
  stepId: z.string().max(40).optional(),
  visibleWhen: conditionSchema.optional(),
});
export type FormField = z.infer<typeof fieldSchema>;

export const stepSchema = z.object({
  id: z.string().min(1).max(40),
  title: z.string().trim().min(1).max(100),
  description: z.string().max(300).optional(),
});

export const formDefinitionSchema = z
  .object({
    steps: z.array(stepSchema).min(1).max(10),
    fields: z.array(fieldSchema).max(100),
    submitLabel: z.string().max(40).optional(),
    successMessage: z.string().max(500).optional(),
  })
  .superRefine((def, ctx) => {
    const issue = (message: string, path: (string | number)[]) => ctx.addIssue({ code: 'custom', message, path });
    const stepIds = new Set(def.steps.map((s) => s.id));
    const keys = new Set<string>();
    const ids = new Set<string>();

    def.fields.forEach((f, i) => {
      if (ids.has(f.id)) issue('Duplicate field id', ['fields', i, 'id']);
      ids.add(f.id);
      if (keys.has(f.key)) issue(`Duplicate key "${f.key}"`, ['fields', i, 'key']);
      keys.add(f.key);
      if (f.stepId && !stepIds.has(f.stepId)) issue('Unknown step', ['fields', i, 'stepId']);
      if (!isLayoutType(f.type) && f.label.length === 0) issue('Question needs a label', ['fields', i, 'label']);
      if (OPTION_TYPES.includes(f.type)) {
        if (!f.options?.length) issue('Add at least one option', ['fields', i, 'options']);
        const vals = f.options?.map((o) => o.value) ?? [];
        if (new Set(vals).size !== vals.length) issue('Option values must be unique', ['fields', i, 'options']);
      }
    });

    def.fields.forEach((f, i) => {
      f.visibleWhen?.rules.forEach((r, j) => {
        if (!keys.has(r.field)) issue(`Rule refers to unknown field "${r.field}"`, ['fields', i, 'visibleWhen', 'rules', j, 'field']);
        if (r.field === f.key) issue('A field cannot depend on itself', ['fields', i, 'visibleWhen', 'rules', j, 'field']);
      });
    });
  });

export type FormDefinition = z.infer<typeof formDefinitionSchema>;

/** Definition a brand-new form starts with. */
export const emptyDefinition = (): FormDefinition => ({
  steps: [{ id: 'step_1', title: 'Your details' }],
  fields: [],
});
