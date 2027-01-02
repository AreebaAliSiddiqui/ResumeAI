'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import {
  DndContext,
  DragOverlay,
  KeyboardCode,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import { ArrowRightLeft, CalendarClock, GripVertical } from 'lucide-react';
import {
  Badge,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  cn,
} from '@resumeai/ui';

import { formatSalary, formatShortDay, isFollowUpDue, STATUS_LABELS } from '@/lib/applications';
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
  type ApplicationSummary,
} from '@/lib/applications-api';

const ICON_BUTTON =
  'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-2)] hover:text-[var(--color-text)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--color-focus-ring)] disabled:opacity-50';

interface CardProps {
  item: ApplicationSummary;
  today: string;
  busy: boolean;
  onOpen: () => void;
  onMove: (status: ApplicationStatus) => void;
}

const stopPropagation = (event: React.SyntheticEvent): void => {
  event.stopPropagation();
};

/** With a pointer, the column under it. With the keyboard there is none, so the closest. */
const findColumn: CollisionDetection = (args) =>
  args.pointerCoordinates ? pointerWithin(args) : closestCenter(args);

/** Moves a whole column at a time, instead of 25 pixels. */
const jumpToColumn: KeyboardCoordinateGetter = (event, { active, currentCoordinates, context }) => {
  const step =
    event.code === (KeyboardCode.Right as string)
      ? 1
      : event.code === (KeyboardCode.Left as string)
        ? -1
        : 0;
  if (step === 0) return undefined;
  event.preventDefault();
  const from =
    context.over?.id ?? (context.active?.data.current?.status as ApplicationStatus | undefined);
  const next = APPLICATION_STATUSES[APPLICATION_STATUSES.indexOf(from as ApplicationStatus) + step];
  const column = next && context.droppableRects.get(next);
  const card = context.collisionRect;
  if (!column || !card || !active) return currentCoordinates;
  return { x: column.left + (column.width - card.width) / 2, y: column.top + 48 };
};

function CardText({ item, today }: Pick<CardProps, 'item' | 'today'>): React.ReactElement {
  const t = useTranslations('ApplicationsBoard');
  const salary = formatSalary(item);
  const due = isFollowUpDue(item, today);
  return (
    <>
      {item.job_company ? (
        <p className="text-xs text-[var(--color-text-secondary)] [overflow-wrap:anywhere]">
          {item.job_company}
        </p>
      ) : null}
      {salary ? <p className="text-xs text-[var(--color-text-secondary)]">{salary}</p> : null}
      {item.follow_up_on ? (
        <Badge variant={due ? 'warning' : 'outline'}>
          <CalendarClock className="h-3 w-3 shrink-0" aria-hidden="true" />
          {due ? t('followUpNow') : t('followUp')}: {formatShortDay(item.follow_up_on)}
        </Badge>
      ) : null}
    </>
  );
}

function BoardCard({ item, today, busy, onOpen, onMove }: CardProps): React.ReactElement {
  const t = useTranslations('ApplicationsBoard');
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: item.id,
    data: { status: item.status },
    disabled: busy,
  });
  const moved = React.useRef(false);
  return (
    <li ref={setNodeRef} className={cn('list-none', isDragging && 'opacity-40')}>
      <article
        {...listeners}
        aria-label={item.job_title}
        aria-busy={busy || undefined}
        className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3 shadow-[var(--shadow-xs)]"
      >
        <div className="flex items-start gap-1">
          <button
            type="button"
            onClick={onOpen}
            className="min-w-0 flex-1 rounded-[var(--radius-sm)] py-1 text-left text-sm font-semibold text-[var(--color-text)] [overflow-wrap:anywhere] hover:text-[var(--color-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--color-focus-ring)]"
          >
            {item.job_title}
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                disabled={busy}
                aria-label={t('moveJobtitleToAnotherColumn', { jobTitle: item.job_title })}
                className={ICON_BUTTON}
              >
                <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              // The menu is inside the card for React, so pressing it would drag the card.
              onMouseDown={stopPropagation}
              onTouchStart={stopPropagation}
              onCloseAutoFocus={(event) => {
                // The card is in another column by then, and gets the focus there.
                if (moved.current) event.preventDefault();
                moved.current = false;
              }}
            >
              <DropdownMenuLabel>{t('moveTo')}</DropdownMenuLabel>
              {APPLICATION_STATUSES.filter((status) => status !== item.status).map((status) => (
                <DropdownMenuItem
                  key={status}
                  onSelect={() => {
                    moved.current = true;
                    onMove(status);
                  }}
                >
                  {STATUS_LABELS[status]}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            data-drag-handle={item.id}
            aria-label={t('dragJobtitle', { jobTitle: item.job_title })}
            className={cn(ICON_BUTTON, 'cursor-grab')}
          >
            <GripVertical className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <CardText item={item} today={today} />
      </article>
    </li>
  );
}

function Column({
  status,
  count,
  children,
}: {
  status: ApplicationStatus;
  count: number;
  children: React.ReactNode;
}): React.ReactElement {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <section
      ref={setNodeRef}
      aria-labelledby={`column-${status}`}
      className={cn(
        'flex w-64 shrink-0 flex-col gap-3 rounded-[var(--radius-lg)] border bg-[var(--color-surface-2)] p-3 xl:w-auto xl:min-w-0 xl:flex-1',
        isOver ? 'border-[var(--color-primary)]' : 'border-[var(--color-border)]',
      )}
    >
      <h2
        id={`column-${status}`}
        className="flex items-center justify-between text-sm font-semibold text-[var(--color-text)]"
      >
        {STATUS_LABELS[status]}
        <Badge variant="outline">{count}</Badge>
      </h2>
      <ul className="flex min-h-24 flex-1 flex-col gap-2">{children}</ul>
    </section>
  );
}

export function ApplicationBoard({
  items,
  today,
  busyIds,
  onOpen,
  onMove,
}: {
  items: ApplicationSummary[];
  today: string;
  busyIds: ReadonlySet<string>;
  onOpen: (id: string) => void;
  onMove: (item: ApplicationSummary, status: ApplicationStatus) => void;
}): React.ReactElement {
  const t = useTranslations('ApplicationsBoard');
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const focusCard = React.useRef<string | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // Holding still for a moment starts a drag, so that swiping still scrolls.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: jumpToColumn }),
  );
  const title = (id: string | number): string =>
    items.find((item) => item.id === id)?.job_title ?? t('application');

  // A moved card is created again in its new column, which would lose the focus.
  React.useEffect(() => {
    if (!focusCard.current) return;
    document.querySelector<HTMLElement>(`[data-drag-handle="${focusCard.current}"]`)?.focus();
    focusCard.current = null;
  }, [items]);

  function move(item: ApplicationSummary, status: ApplicationStatus): void {
    focusCard.current = item.id;
    onMove(item, status);
  }

  function handleDragEnd({ active, over }: DragEndEvent): void {
    setActiveId(null);
    const item = items.find(({ id }) => id === active.id);
    if (item && over && over.id !== item.status) move(item, over.id as ApplicationStatus);
  }

  const activeItem = items.find(({ id }) => id === activeId);
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={findColumn}
      onDragStart={({ active }) => {
        setActiveId(String(active.id));
      }}
      onDragCancel={() => {
        setActiveId(null);
      }}
      onDragEnd={handleDragEnd}
      accessibility={{
        screenReaderInstructions: {
          draggable: t('pressSpaceToPickUpThe'),
        },
        announcements: {
          onDragStart: ({ active }) => t('pickedUpId', { id: title(active.id) }),
          onDragOver: ({ active, over }) =>
            over
              ? t('idIsOverValue', {
                  id: title(active.id),
                  value: STATUS_LABELS[over.id as ApplicationStatus],
                })
              : t('idIsNotOverAColumn', { id: title(active.id) }),
          onDragEnd: ({ active, over }) =>
            over
              ? t('droppedIdInValue', {
                  id: title(active.id),
                  value: STATUS_LABELS[over.id as ApplicationStatus],
                })
              : t('idWasNotMoved', { id: title(active.id) }),
          onDragCancel: ({ active }) => t('cancelledIdWasNotMoved', { id: title(active.id) }),
        },
      }}
    >
      <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0">
        {APPLICATION_STATUSES.map((status) => {
          const column = items.filter((item) => item.status === status);
          return (
            <Column key={status} status={status} count={column.length}>
              {column.map((item) => (
                <BoardCard
                  key={item.id}
                  item={item}
                  today={today}
                  busy={busyIds.has(item.id)}
                  onOpen={() => {
                    onOpen(item.id);
                  }}
                  onMove={(next) => {
                    move(item, next);
                  }}
                />
              ))}
            </Column>
          );
        })}
      </div>
      <DragOverlay dropAnimation={null}>
        {activeItem ? (
          <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-primary)] bg-[var(--color-surface)] p-3 shadow-[var(--shadow-md)]">
            <p className="text-sm font-semibold text-[var(--color-text)] [overflow-wrap:anywhere]">
              {activeItem.job_title}
            </p>
            <CardText item={activeItem} today={today} />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
