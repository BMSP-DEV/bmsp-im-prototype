import { ArrowDown, ArrowUp, Eye, EyeOff, MoreHorizontal, PencilLine, Plus, SkipForward, SlidersHorizontal, Undo2 } from 'lucide-react';
import { plural } from '../../lib';
import { REPORT_CADENCE_LABEL, REPORT_FORMAT_LABEL, REPORT_LANGUAGE_LABEL, SECTION_CATALOGUE, planEmails } from '../../reports';
import { ICON, ICON_SM, Pill, Popover } from '../../ui';
import type { ReportSectionId } from '../../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { NOTE } from '../parts';
import type { Edition, OutlineRow } from './model';

/* The outline is the plan's table of contents for this one edition: every slot in order with what became of it, and
   the actions that make sense on it. Two kinds of action live here and they must never be confused, so the ones that
   change the plan are kept under their own heading and say "Applies to all future editions". */

export interface OutlineActions {
  jump: (id: ReportSectionId) => void;
  write: (id: ReportSectionId) => void;
  skip: (id: ReportSectionId, skip: boolean) => void;
  setOn: (id: ReportSectionId, on: boolean) => void;
  move: (id: ReportSectionId, by: -1 | 1) => void;
  openPlan: () => void;
}

interface Mark {
  word: string;
  warn?: boolean;
  struck?: boolean;
}

function markOf(r: OutlineRow): Mark {
  if (r.use === 'blocked') return { word: 'Cannot build', warn: true };
  if (r.use === 'skipped') return { word: 'Skipped', struck: true };
  if (r.use === 'off') return { word: r.offInPlan ? 'Off in plan' : 'Not in this format', struck: true };
  if (r.use === 'empty') return r.required ? { word: 'To write', warn: true } : { word: 'Empty, left out', struck: true };
  if (r.warns.length) return { word: 'Warning', warn: true };
  return { word: r.fill === 'manual' ? 'Written' : 'Ready' };
}

export function Outline({
  e,
  rows,
  active,
  act,
  canReorder,
  canWrite,
  canPlan,
  onAdd,
}: {
  e: Edition;
  rows: OutlineRow[];
  active: ReportSectionId | null;
  act: OutlineActions;
  canReorder: boolean;
  /* Write and skip work on this edition; switching, moving and adding sections change the plan. */
  canWrite: boolean;
  canPlan: boolean;
  /* Sections of the catalogue this plan does not list yet; null when the plan cannot be changed. */
  onAdd: { options: ReportSectionId[]; add: (id: ReportSectionId) => void } | null;
}) {
  const to = planEmails(e.plan, e.customer);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-none flex-col gap-1 border-b px-4 py-2.5">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm leading-5 font-medium" title={e.plan.name}>
              {e.plan.name}
            </h2>
            <p className="truncate text-xs leading-[18px] text-ink-2" title={e.customer.name}>
              {e.customer.name}
            </p>
          </div>
          <Button variant="outline" size="sm" className="flex-none pointer-coarse:min-h-11" onClick={act.openPlan}>
            <SlidersHorizontal {...ICON_SM} className="muted" />
            {canPlan ? 'Plan settings' : 'View plan'}
          </Button>
        </div>
        <p className={cn(NOTE, 'truncate')} title={plural(to.length, 'recipient address', 'recipient addresses')}>
          {e.issue.onDemand ? 'On demand' : REPORT_CADENCE_LABEL[e.plan.cadence]} · {REPORT_FORMAT_LABEL[e.plan.format]} · {REPORT_LANGUAGE_LABEL[e.plan.language]} · Recipients <span className="font-mono">{to.length}</span>
        </p>
      </header>

      <h3 className="flex flex-none items-baseline gap-2 px-4 pt-3 pb-1 text-xs leading-[18px] font-medium text-ink-2">
        Report sections
        <span className="font-mono text-xs font-normal text-muted-foreground">{rows.filter((r) => r.use === 'in').length}/{rows.length}</span>
      </h3>

      <ul className="min-h-0 flex-1 overflow-y-auto pb-2">
        {rows.map((r, i) => {
          const mark = markOf(r);
          const on = active === r.id;
          const jumps = r.use !== 'off';
          const writes = canWrite && r.fill === 'manual' && r.use !== 'off' && r.use !== 'skipped';
          const skips = canWrite && r.use !== 'off' && !r.required;
          const plans = canPlan && (r.offInPlan || r.use !== 'off');
          return (
            <li key={r.id} className={cn('group flex items-start gap-1 border-b pr-1 pl-1', on && 'bg-surface-2')}>
              <button
                type="button"
                disabled={!jumps}
                aria-current={on ? 'true' : undefined}
                onClick={() => act.jump(r.id)}
                className={cn(
                  'flex min-w-0 flex-1 flex-col gap-0.5 rounded-md px-2 py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default pointer-coarse:min-h-11',
                  jumps && 'hover:bg-raised',
                )}
              >
                <span className="flex w-full items-baseline gap-2">
                  <span className={cn('min-w-0 flex-1 truncate text-[13px] leading-5', on && 'font-medium', mark.struck ? 'text-muted-foreground line-through' : 'text-foreground')} title={r.uiLabel}>
                    <span className="mr-1.5 font-mono text-[11px] text-muted-foreground">{i + 1}</span>
                    {r.uiLabel}
                  </span>
                  {mark.warn ? (
                    <Pill tone="amber" className="flex-none text-[11px] font-normal text-ink-2">
                      {mark.word}
                    </Pill>
                  ) : (
                    <span className="flex-none text-[11px] leading-[18px] text-muted-foreground">{mark.word}</span>
                  )}
                </span>
                {r.note && r.use !== 'off' && <span className="line-clamp-2 text-[11px] leading-4 text-ink-2">{r.note.text}</span>}
                {!r.note && r.warns.length > 0 && <span className="line-clamp-2 text-[11px] leading-4 text-ink-2">{r.warns[0].text}</span>}
              </button>
              {!r.fixed && (writes || skips || plans) && (
                <Popover
                  align="right"
                  width={248}
                  trigger={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Actions for ${r.uiLabel}`}
                      className="mt-1 flex-none text-muted-foreground opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:size-11 pointer-coarse:opacity-100"
                    >
                      <MoreHorizontal {...ICON} />
                    </Button>
                  }
                >
                  {(close) => (
                    <div className="flex flex-col py-0.5">
                      {writes && (
                        <MenuItem
                          icon={<PencilLine {...ICON_SM} />}
                          onClick={() => {
                            close();
                            act.write(r.id);
                          }}
                        >
                          Write this section
                        </MenuItem>
                      )}
                      {skips &&
                        (r.use === 'skipped' ? (
                          <MenuItem
                            icon={<Undo2 {...ICON_SM} />}
                            onClick={() => {
                              close();
                              act.skip(r.id, false);
                            }}
                          >
                            Put back in this edition
                          </MenuItem>
                        ) : (
                          <MenuItem
                            icon={<SkipForward {...ICON_SM} />}
                            onClick={() => {
                              close();
                              act.skip(r.id, true);
                            }}
                          >
                            Skip in this edition
                          </MenuItem>
                        ))}
                      {plans && (
                        <>
                          <p className="mt-1 border-t px-2 pt-1.5 pb-1 text-[11px] leading-4 text-muted-foreground">Edit plan · Applies to all future editions</p>
                          <MenuItem
                            icon={r.offInPlan ? <Eye {...ICON_SM} /> : <EyeOff {...ICON_SM} />}
                            onClick={() => {
                              close();
                              act.setOn(r.id, r.offInPlan);
                            }}
                          >
                            {r.offInPlan ? 'Turn on in plan' : 'Turn off in plan'}
                          </MenuItem>
                          <MenuItem
                            icon={<ArrowUp {...ICON_SM} />}
                            disabled={!canReorder || i <= 1}
                            onClick={() => {
                              close();
                              act.move(r.id, -1);
                            }}
                          >
                            Move up
                          </MenuItem>
                          <MenuItem
                            icon={<ArrowDown {...ICON_SM} />}
                            disabled={!canReorder || i === rows.length - 1}
                            onClick={() => {
                              close();
                              act.move(r.id, 1);
                            }}
                          >
                            Move down
                          </MenuItem>
                        </>
                      )}
                    </div>
                  )}
                </Popover>
              )}
            </li>
          );
        })}
      </ul>

      {onAdd && (
      <footer className="flex flex-none items-center gap-2 border-t px-3 py-2">
        <Popover
          width={300}
          place="top"
          trigger={
            <Button variant="outline" size="sm" disabled={!onAdd.options.length} className="pointer-coarse:min-h-11">
              <Plus {...ICON_SM} />
              Add section
            </Button>
          }
        >
          {(close) => (
            <div className="flex flex-col py-0.5">
              <p className="px-2 pt-1 pb-1.5 text-[11px] leading-4 text-muted-foreground">Add to plan {e.plan.name} · Applies to all future editions</p>
              {onAdd.options.map((id) => (
                <MenuItem
                  key={id}
                  icon={<Plus {...ICON_SM} />}
                  onClick={() => {
                    close();
                    onAdd.add(id);
                  }}
                >
                  {SECTION_CATALOGUE[id].labelEn}
                </MenuItem>
              ))}
            </div>
          )}
        </Popover>
        <span className={cn(NOTE, 'min-w-0 truncate')}>
          {onAdd.options.length ? `${plural(onAdd.options.length, 'more section')} in the catalogue` : 'All sections in use'}
        </span>
      </footer>
      )}
    </div>
  );
}

function MenuItem({ icon, children, onClick, disabled }: { icon: React.ReactNode; children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <Button variant="ghost" size="sm" disabled={disabled} onClick={onClick} className="h-8 justify-start gap-2 rounded-sm px-2 font-normal pointer-coarse:min-h-11">
      <span className="text-muted-foreground">{icon}</span>
      {children}
    </Button>
  );
}
