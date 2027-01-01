import {
  MDRRMO_HOTLINE_REGEX,
  MIN_MDRRMO_HOTLINE_DIGITS,
  countHotlineDigits,
  mdrrmoLabelSchema,
} from '@bantayog/shared-validators'

type HotlineValidationErrors = Partial<Record<'mdrrmoLabel' | 'mdrrmoHotline', string>>

const MDRRMO_LABEL_MAX_LENGTH = mdrrmoLabelSchema.maxLength ?? 80

export interface HotlineFormValues {
  mdrrmoLabel: string
  mdrrmoHotline: string
}

export function normalizeHotlineForm(values: HotlineFormValues): HotlineFormValues {
  return {
    mdrrmoLabel: values.mdrrmoLabel.trim(),
    mdrrmoHotline: values.mdrrmoHotline.trim(),
  }
}

export const isHotline = (typed: string) =>
  MDRRMO_HOTLINE_REGEX.test(typed.trim()) && countHotlineDigits(typed) >= MIN_MDRRMO_HOTLINE_DIGITS

export function validateHotlineForm(values: HotlineFormValues): HotlineValidationErrors {
  const errors: HotlineValidationErrors = {}
  const normalized = normalizeHotlineForm(values)
  if (!normalized.mdrrmoLabel) {
    errors.mdrrmoLabel = 'Write who answers'
  } else if (normalized.mdrrmoLabel.length > MDRRMO_LABEL_MAX_LENGTH) {
    errors.mdrrmoLabel = `The name must be ${String(MDRRMO_LABEL_MAX_LENGTH)} characters or fewer`
  }
  if (!isHotline(normalized.mdrrmoHotline)) {
    errors.mdrrmoHotline = 'Write a full phone number, like (054) 721-1216'
  }
  return errors
}
