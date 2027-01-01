'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Input, Textarea } from '@resumeai/ui';

import { ConfirmDialog, type Confirmation } from '@/components/applications/confirm-dialog';
import { FormMessage } from '@/components/form-message';
import { ANNOUNCEMENT_KEY } from '@/components/onboarding/announcement-banner';
import { formatTime } from '@/lib/admin';
import {
  deleteFeatureFlag,
  getFeatureFlags,
  publishAnnouncement,
  removeAnnouncement,
  saveFeatureFlag,
  type FeatureFlag,
} from '@/lib/admin-api';
import { getAnnouncement } from '@/lib/onboarding-api';
import { CARD, Empty, Filter, Loaded, SectionHeading } from './parts';

const LABEL = 'block text-sm font-medium text-[var(--color-text)]';

function FlagForm({
  flag,
  onSaved,
}: {
  /** Missing for a new flag. */
  flag?: FeatureFlag;
  onSaved: () => void;
}): React.ReactElement {
  const t = useTranslations('AdminRelease');
  const client = useQueryClient();
  const id = React.useId();
  const [key, setKey] = React.useState(flag?.key ?? '');
  const [description, setDescription] = React.useState(flag?.description ?? '');
  const [rollout, setRollout] = React.useState(String(flag?.rollout_percentage ?? 100));
  const save = useMutation({
    mutationFn: saveFeatureFlag,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['admin'] });
      onSaved();
    },
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({
          key,
          description: description.trim() || null,
          enabled: flag?.enabled ?? false,
          rollout_percentage: Number(rollout),
        });
      }}
    >
      {flag ? null : (
        <div>
          <label htmlFor={`${id}-key`} className={LABEL}>
            {t('key')}
          </label>
          <Input
            id={`${id}-key`}
            className="mt-2"
            required
            maxLength={128}
            pattern="[a-z0-9][a-z0-9_.\-]*"
            title={t('smallLettersDigitsDotsDashesAnd')}
            autoCapitalize="none"
            value={key}
            onChange={(event) => {
              setKey(event.target.value);
            }}
          />
          <p className="mt-1.5 text-xs text-[var(--color-text-secondary)]">
            {t('theNameUsedInTheCode')}
          </p>
        </div>
      )}
      <div>
        <label htmlFor={`${id}-description`} className={LABEL}>
          {t('description')}
        </label>
        <Input
          id={`${id}-description`}
          className="mt-2"
          maxLength={500}
          value={description}
          onChange={(event) => {
            setDescription(event.target.value);
          }}
        />
      </div>
      <div>
        <label htmlFor={`${id}-rollout`} className={LABEL}>
          {t('percentageOfUsers')}
        </label>
        <Input
          id={`${id}-rollout`}
          className="mt-2"
          type="number"
          required
          min={0}
          max={100}
          value={rollout}
          onChange={(event) => {
            setRollout(event.target.value);
          }}
        />
      </div>
      {save.isError ? <FormMessage tone="error">{save.error.message}</FormMessage> : null}
      <Button type="submit" loading={save.isPending}>
        {flag ? t('saveFlag') : t('createFlag')}
      </Button>
    </form>
  );
}

export function FeatureFlags(): React.ReactElement {
  const t = useTranslations('AdminRelease');
  const client = useQueryClient();
  const [editing, setEditing] = React.useState<string | null>(null);
  const [created, setCreated] = React.useState(0);
  const [confirmation, setConfirmation] = React.useState<Confirmation | null>(null);
  const reload = (): Promise<void> => client.invalidateQueries({ queryKey: ['admin'] });
  const query = useQuery({ queryKey: ['admin', 'features'], queryFn: getFeatureFlags });
  const toggle = useMutation({
    mutationFn: (flag: FeatureFlag) =>
      saveFeatureFlag({
        key: flag.key,
        description: flag.description,
        rollout_percentage: flag.rollout_percentage,
        enabled: !flag.enabled,
      }),
    onSettled: reload,
  });
  return (
    <div className="space-y-5">
      <SectionHeading title={t('featureFlags')}>{t('turnFeaturesOnForEveryoneOr')}</SectionHeading>
      {toggle.isError ? <FormMessage tone="error">{toggle.error.message}</FormMessage> : null}
      <Loaded query={query}>
        {(flags) => (
          <>
            {flags.length === 0 ? <Empty>{t('thereAreNoFlagsYet')}</Empty> : null}
            <ul className="space-y-3">
              {flags.map((flag) => (
                <li key={flag.key} className={`${CARD} space-y-4`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 [overflow-wrap:anywhere]">
                      <h3 className="font-mono text-sm font-semibold text-[var(--color-text)]">
                        {flag.key}
                      </h3>
                      {flag.description ? (
                        <p className="text-sm text-[var(--color-text)]">{flag.description}</p>
                      ) : null}
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--color-text-secondary)]">
                        <Badge variant={flag.enabled ? 'success' : 'default'}>
                          {flag.enabled ? t('on') : t('off')}
                        </Badge>
                        {t('rolloutpercentageOfUsersChangedUpdatedat', {
                          rolloutPercentage: flag.rollout_percentage,
                          updatedAt: formatTime(flag.updated_at),
                        })}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label={t('turnEnabledKey', {
                          enabled: String(flag.enabled),
                          key: flag.key,
                        })}
                        disabled={toggle.isPending}
                        onClick={() => {
                          toggle.mutate(flag);
                        }}
                      >
                        {t('turnEnabled', {
                          enabled: String(flag.enabled),
                        })}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label={t('editKey', { key: flag.key })}
                        aria-expanded={editing === flag.key}
                        onClick={() => {
                          setEditing(editing === flag.key ? null : flag.key);
                        }}
                      >
                        {t('edit')}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label={t('deleteKey', { key: flag.key })}
                        onClick={() => {
                          setConfirmation({
                            title: t('deleteKey2', { key: flag.key }),
                            description: t('theFeatureIsOffForEveryone'),
                            action: t('deleteFlag'),
                            run: async () => {
                              await deleteFeatureFlag(flag.key);
                              await reload();
                            },
                          });
                        }}
                      >
                        {t('delete')}
                      </Button>
                    </div>
                  </div>
                  {editing === flag.key ? (
                    <FlagForm
                      flag={flag}
                      onSaved={() => {
                        setEditing(null);
                      }}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
            <section aria-labelledby="new-flag" className={`${CARD} space-y-4`}>
              <h3 id="new-flag" className="font-semibold text-[var(--color-text)]">
                {t('newFlag')}
              </h3>
              <FlagForm
                key={created}
                onSaved={() => {
                  setCreated(created + 1);
                }}
              />
            </section>
          </>
        )}
      </Loaded>
      <ConfirmDialog
        confirmation={confirmation}
        onClose={() => {
          setConfirmation(null);
        }}
      />
    </div>
  );
}

export function AnnouncementEditor(): React.ReactElement {
  const t = useTranslations('AdminRelease');
  const client = useQueryClient();
  const [message, setMessage] = React.useState('');
  const [tone, setTone] = React.useState('info');
  const [endsAt, setEndsAt] = React.useState('');
  const query = useQuery({ queryKey: ANNOUNCEMENT_KEY, queryFn: getAnnouncement });
  const reload = (): Promise<void> => client.invalidateQueries({ queryKey: ANNOUNCEMENT_KEY });
  const publish = useMutation({
    mutationFn: publishAnnouncement,
    onSuccess: async () => {
      await reload();
      setMessage('');
      setEndsAt('');
    },
  });
  const remove = useMutation({ mutationFn: removeAnnouncement, onSettled: reload });
  return (
    <div className="space-y-5">
      <SectionHeading title={t('announcement')}>{t('aBannerAtTheTopOf')}</SectionHeading>
      <Loaded query={query}>
        {(current) =>
          current ? (
            <section aria-label={t('currentAnnouncement')} className={`${CARD} space-y-3`}>
              <p className="text-[var(--color-text)] [overflow-wrap:anywhere]">{current.message}</p>
              <p className="text-xs text-[var(--color-text-secondary)]">
                {t('publishedCreatedatEndsat', {
                  createdAt: formatTime(current.created_at),
                  endsAt: current.ends_at
                    ? t('endsEndsat', { endsAt: formatTime(current.ends_at) })
                    : '',
                })}
              </p>
              <Button
                size="sm"
                variant="outline"
                loading={remove.isPending}
                onClick={() => {
                  remove.mutate();
                }}
              >
                {t('remove')}
              </Button>
            </section>
          ) : (
            <Empty>{t('noAnnouncementIsShown')}</Empty>
          )
        }
      </Loaded>
      {remove.isError ? <FormMessage tone="error">{remove.error.message}</FormMessage> : null}
      <form
        className={`${CARD} space-y-4`}
        onSubmit={(event) => {
          event.preventDefault();
          publish.mutate({
            message: message.trim(),
            tone: tone === 'warning' ? 'warning' : 'info',
            ends_at: endsAt ? new Date(endsAt).toISOString() : null,
          });
        }}
      >
        <h3 className="font-semibold text-[var(--color-text)]">{t('newAnnouncement')}</h3>
        <div>
          <label htmlFor="announcement-message" className={LABEL}>
            {t('message')}
          </label>
          <Textarea
            id="announcement-message"
            className="mt-2"
            rows={3}
            required
            maxLength={300}
            value={message}
            onChange={(event) => {
              setMessage(event.target.value);
            }}
          />
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <Filter
            label={t('style')}
            value={tone}
            onChange={setTone}
            options={[
              { value: 'info', label: t('information') },
              { value: 'warning', label: t('warning') },
            ]}
          />
          <div>
            <label htmlFor="announcement-end" className={LABEL}>
              {t('endsOptionalYourTime')}
            </label>
            <Input
              id="announcement-end"
              className="mt-2"
              type="datetime-local"
              value={endsAt}
              onChange={(event) => {
                setEndsAt(event.target.value);
              }}
            />
          </div>
        </div>
        {publish.isError ? <FormMessage tone="error">{publish.error.message}</FormMessage> : null}
        <Button type="submit" disabled={!message.trim()} loading={publish.isPending}>
          {t('publish')}
        </Button>
      </form>
    </div>
  );
}
