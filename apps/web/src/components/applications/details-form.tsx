'use client';

import * as React from 'react';
import { translate } from '@/i18n/translate';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@resumeai/ui';

import { FormMessage } from '@/components/form-message';
import { dayToIso, isoToDay, PERIOD_LABELS, toDay } from '@/lib/applications';
import {
  APPLICATION_LIMITS,
  listResumeVersions,
  SALARY_PERIODS,
  type ApplicationChange,
  type ApplicationDetail,
  type ApplicationStatus,
  type SalaryPeriod,
} from '@/lib/applications-api';
import { listResumes } from '@/lib/resumes-api';
import { StatusSelect } from './status-select';

const NONE = 'none';
const LABEL = 'mb-1 block text-xs font-medium text-[var(--color-text-secondary)]';

interface Values {
  status: ApplicationStatus;
  applied: string;
  responded: string;
  followUp: string;
  salaryMin: string;
  salaryMax: string;
  currency: string;
  period: string;
  resumeId: string;
  versionId: string;
}

function toValues(item: ApplicationDetail): Values {
  return {
    status: item.status,
    applied: isoToDay(item.applied_at),
    responded: isoToDay(item.responded_at),
    followUp: item.follow_up_on ?? '',
    salaryMin: item.salary_min?.toString() ?? '',
    salaryMax: item.salary_max?.toString() ?? '',
    currency: item.salary_currency ?? '',
    period: item.salary_period ?? NONE,
    resumeId: item.resume?.resume_id ?? NONE,
    versionId: item.resume?.version_id ?? NONE,
  };
}

/** Only what the user changed, so that everything else keeps its exact value. */
function toChange(item: ApplicationDetail, values: Values): ApplicationChange {
  const before = toValues(item);
  const change: ApplicationChange = {};
  const amount = (text: string): number | null => (text === '' ? null : Number(text));
  if (values.status !== before.status) change.status = values.status;
  if (values.applied !== before.applied) {
    const other = values.responded === before.responded ? item.responded_at : null;
    change.applied_at = values.applied ? dayToIso(values.applied, other) : null;
  }
  // Clearing the first date clears the second one too.
  if (values.responded !== before.responded && !(before.applied && !values.applied)) {
    const other = values.applied === before.applied ? item.applied_at : null;
    change.responded_at = values.responded ? dayToIso(values.responded, other) : null;
  }
  if (values.followUp !== before.followUp) change.follow_up_on = values.followUp || null;
  if (values.salaryMin !== before.salaryMin) change.salary_min = amount(values.salaryMin);
  if (values.salaryMax !== before.salaryMax) change.salary_max = amount(values.salaryMax);
  const currency = values.currency.trim().toUpperCase();
  if (currency !== before.currency) change.salary_currency = currency || null;
  if (values.period !== before.period) {
    change.salary_period = values.period === NONE ? null : (values.period as SalaryPeriod);
  }
  if (values.versionId !== before.versionId) {
    change.resume_version_id = values.versionId === NONE ? null : values.versionId;
  }
  return change;
}

function findProblem(values: Values): string | null {
  for (const text of [values.salaryMin, values.salaryMax]) {
    if (text !== '' && (!/^\d+$/.test(text) || Number(text) > APPLICATION_LIMITS.salary)) {
      return translate('ApplicationsDetailsForm.enterTheSalaryAsAWhole');
    }
  }
  if (values.salaryMin && values.salaryMax && Number(values.salaryMin) > Number(values.salaryMax)) {
    return translate('ApplicationsDetailsForm.theLowestSalaryCannotBeMore');
  }
  if (values.currency.trim() && !/^[a-z]{3}$/i.test(values.currency.trim())) {
    return translate('ApplicationsDetailsForm.enterTheCurrencyAsThreeLetters');
  }
  if (values.resumeId !== NONE && values.versionId === NONE)
    return translate('ApplicationsDetailsForm.chooseAResumeVersion');
  return null;
}

function ResumeFields({
  values,
  onChange,
}: {
  values: Values;
  onChange: (change: Partial<Values>) => void;
}): React.ReactElement {
  const t = useTranslations('ApplicationsDetailsForm');
  const { resumeId, versionId } = values;
  const resumes = useQuery({ queryKey: ['resumes'], queryFn: listResumes });
  const versions = useQuery({
    queryKey: ['resume-versions', resumeId],
    queryFn: () => listResumeVersions(resumeId),
    enabled: resumeId !== NONE,
  });
  const newest = versions.data?.[0]?.id;

  // Start from the newest version of the resume that was just chosen.
  React.useEffect(() => {
    if (resumeId !== NONE && versionId === NONE && newest) onChange({ versionId: newest });
  }, [resumeId, versionId, newest, onChange]);

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="min-w-0">
        <p className={LABEL}>{t('resume')}</p>
        <Select
          value={resumeId}
          onValueChange={(value) => {
            onChange({ resumeId: value, versionId: NONE });
          }}
        >
          <SelectTrigger aria-label={t('resume')}>
            <span className="truncate">
              <SelectValue placeholder={resumes.isPending ? t('loading') : t('chooseAResume')} />
            </span>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>{t('none')}</SelectItem>
            {resumes.data?.map((resume) => (
              <SelectItem key={resume.id} value={resume.id}>
                {resume.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="min-w-0">
        <p className={LABEL}>{t('version')}</p>
        <Select
          value={versionId}
          disabled={resumeId === NONE || !versions.data}
          onValueChange={(value) => {
            onChange({ versionId: value });
          }}
        >
          <SelectTrigger aria-label={t('resumeVersion')}>
            <span className="truncate">
              <SelectValue />
            </span>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE} disabled>
              {resumeId !== NONE && versions.isPending ? t('loading') : t('none')}
            </SelectItem>
            {versions.data?.map((version) => (
              <SelectItem key={version.id} value={version.id}>
                {t('versionVersionValue', {
                  version: version.version,
                  value: new Date(version.created_at).toLocaleDateString(),
                })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {resumes.isError || versions.isError ? (
        <div className="sm:col-span-2">
          <FormMessage tone="error">{t('couldNotLoadYourResumesReopen')}</FormMessage>
        </div>
      ) : null}
    </div>
  );
}

export function DetailsForm({
  item,
  timeZone,
  onSave,
  onDirtyChange,
}: {
  item: ApplicationDetail;
  timeZone: string;
  onSave: (change: ApplicationChange) => Promise<void>;
  onDirtyChange: (dirty: boolean) => void;
}): React.ReactElement {
  const t = useTranslations('ApplicationsDetailsForm');
  const [values, setValues] = React.useState(() => toValues(item));
  const [saving, setSaving] = React.useState(false);
  const [message, setMessage] = React.useState<{ tone: 'error' | 'success'; text: string } | null>(
    null,
  );
  const id = React.useId();

  // After a save or a reload, show what is stored now. A new note or contact also changes `item`,
  // but must not clear what the user has not saved yet.
  const stored = JSON.stringify(toValues(item));
  const [shown, setShown] = React.useState(stored);
  if (stored !== shown) {
    setShown(stored);
    setValues(toValues(item));
  }

  const update = React.useCallback((change: Partial<Values>) => {
    setValues((current) => ({ ...current, ...change }));
  }, []);
  const change = toChange(item, values);
  const dirty = Object.keys(change).length > 0;
  React.useEffect(() => {
    onDirtyChange(dirty);
    if (dirty) setMessage(null);
  }, [dirty, onDirtyChange]);

  const today = toDay(new Date());
  const clearsHistory = Boolean(item.applied_at) && values.applied === '';
  const field = (key: 'applied' | 'responded' | 'followUp' | 'salaryMin' | 'salaryMax') => ({
    id: `${id}-${key}`,
    value: values[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      update({ [key]: event.target.value });
    },
  });

  async function handleSubmit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const problem = findProblem(values);
    if (problem) {
      setMessage({ tone: 'error', text: problem });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      await onSave(change);
      setMessage({ tone: 'success', text: t('changesSaved') });
    } catch (err: unknown) {
      setMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : t('couldNotSaveTheChanges'),
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form noValidate className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
      <div>
        <p className={LABEL}>{t('status')}</p>
        <StatusSelect
          value={values.status}
          label={t('status')}
          onChange={(status) => {
            update({ status });
          }}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-applied`} className={LABEL}>
            {t('appliedOn')}
          </label>
          <Input type="date" max={today} {...field('applied')} />
        </div>
        <div>
          <label htmlFor={`${id}-responded`} className={LABEL}>
            {t('responseOn')}
          </label>
          <Input
            type="date"
            max={today}
            disabled={values.applied === ''}
            {...field('responded')}
            value={clearsHistory ? '' : values.responded}
          />
        </div>
      </div>
      {clearsHistory ? (
        <p className="text-xs text-[var(--color-warning)]">{t('clearingTheDateYouAppliedAlso')}</p>
      ) : null}
      <div>
        <label htmlFor={`${id}-followUp`} className={LABEL}>
          {t('followUpOn')}
        </label>
        <Input type="date" min={today} aria-describedby={`${id}-hint`} {...field('followUp')} />
        <p id={`${id}-hint`} className="mt-1 text-xs text-[var(--color-text-secondary)]">
          {t('theReminderComesAt0900', { timeZone: timeZone.replaceAll('_', ' ') })}
        </p>
      </div>
      <fieldset className="grid min-w-0 gap-3 sm:grid-cols-2">
        <legend className="sr-only">{t('salary')}</legend>
        <div>
          <label htmlFor={`${id}-salaryMin`} className={LABEL}>
            {t('salaryFrom')}
          </label>
          <Input inputMode="numeric" {...field('salaryMin')} />
        </div>
        <div>
          <label htmlFor={`${id}-salaryMax`} className={LABEL}>
            {t('salaryTo')}
          </label>
          <Input inputMode="numeric" {...field('salaryMax')} />
        </div>
        <div>
          <label htmlFor={`${id}-currency`} className={LABEL}>
            {t('currency')}
          </label>
          <Input
            id={`${id}-currency`}
            maxLength={3}
            placeholder={t('eGUsd')}
            autoCapitalize="characters"
            value={values.currency}
            onChange={(event) => {
              update({ currency: event.target.value });
            }}
          />
        </div>
        <div>
          <p className={LABEL}>{t('paid')}</p>
          <Select
            value={values.period}
            onValueChange={(period) => {
              update({ period });
            }}
          >
            <SelectTrigger aria-label={t('salaryPeriod')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>{t('notSet')}</SelectItem>
              {SALARY_PERIODS.map((period) => (
                <SelectItem key={period} value={period}>
                  {PERIOD_LABELS[period]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </fieldset>
      <ResumeFields values={values} onChange={update} />
      {message ? <FormMessage tone={message.tone}>{message.text}</FormMessage> : null}
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={saving} disabled={!dirty}>
          {t('saveChanges')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={!dirty || saving}
          onClick={() => {
            setValues(toValues(item));
          }}
        >
          {t('undo')}
        </Button>
      </div>
    </form>
  );
}
