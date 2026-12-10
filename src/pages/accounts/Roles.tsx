import { useState } from 'react';
import { ArrowLeft, Copy, Pencil, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { canManageAccounts, fitGrants, LEVEL_LABEL, levelsFor, RESOURCES, roleProblems, ROLE_SIDE_LABEL } from '../../accounts';
import { fmtDate, plural } from '../../lib';
import { useStore } from '../../store';
import { ICON_SM, Pill, Segmented } from '../../ui';
import type { AccessLevel, AccountRole, ResourceId, RoleSide } from '../../types';
import { NOTE, Refusal, Section, sentencesFor } from './shared';

/* Roles as levels per area, never loose tick boxes: No access < View < Edit < Manage, each level including the ones
   below it. Every choice is shown in the words of the area, because "Edit" on its own told nobody anything. */

const GROUPS = ['Work', 'Monitoring', 'Customer delivery', 'Settings'] as const;

export function RolesTab({ roleId, setRoleId }: { roleId: string | null; setRoleId: (id: string | null) => void }) {
  const store = useStore();
  const { roles, accounts, can, toast } = store;
  const [draft, setDraft] = useState<AccountRole | null>(null);
  const [phoneDetail, setPhoneDetail] = useState(false);
  const manage = can('accounts', 'manage');
  const why = manage ? undefined : 'Your account can’t manage roles';
  const role = roles.find((r) => r.id === roleId) ?? roles[0];
  const members = (id: string) => accounts.filter((a) => a.roleId === id).length;

  const [refusal, setRefusal] = useState<string | null>(null);

  const copy = (from: AccountRole) => {
    const id = `role-${Date.now().toString(36)}`;
    setRoleId(id);
    setPhoneDetail(true);
    setDraft({ ...from, id, name: `${from.name} (copy)`, builtIn: false, updatedAt: Date.now(), updatedBy: '' });
  };

  const save = (next: AccountRole) => {
    const done = store.saveRole(next);
    if (!done.ok) {
      setRefusal(done.text);
      return false;
    }
    setRefusal(null);
    toast(done.text, done.undo);
    if (done.ok) {
      setDraft(null);
      setRoleId(next.id);
    }
    return done.ok;
  };

  const showing = draft ?? role;

  return (
    <div className={cn('work', phoneDetail && 'has-case')}>
      <div role="region" aria-label="Role list" className="flex min-h-0 flex-col overflow-hidden border-r max-md:border-r-0 max-md:in-[.has-case]:hidden">
        <div className="flex flex-none items-center gap-2 border-b px-4 py-2">
          <h2 className="flex-1 text-sm leading-[22px] font-medium">
            Roles <span className="font-mono text-xs text-muted-foreground">{roles.length}</span>
          </h2>
          <Button
            variant="outline"
            size="sm"
            className="pointer-coarse:min-h-11"
            disabled={!manage}
            title={why}
            onClick={() => copy(roles.find((r) => r.id === 'analyst') ?? roles[0])}
          >
            <Plus {...ICON_SM} />
            New role from copy
          </Button>
        </div>
        <ul className="min-h-0 flex-1 overflow-auto [scrollbar-gutter:var(--sb-gutter)]">
          {roles.map((r) => {
            const on = r.id === showing?.id;
            return (
              <li key={r.id}>
                <button
                  type="button"
                  className={cn('flex w-full flex-col gap-0.5 border-b px-4 py-2.5 text-left transition-colors', on ? 'picked bg-picked text-foreground' : 'hover:bg-surface-2')}
                  aria-current={on ? 'true' : undefined}
                  onClick={() => {
                    setDraft(null);
                    setRefusal(null);
                    setRoleId(r.id);
                    setPhoneDetail(true);
                  }}
                >
                  <span className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-medium">{r.name}</span>
                    {canManageAccounts(r) && <Pill tone="accent">Manages accounts</Pill>}
                    <span className="font-mono text-xs text-muted-foreground">{plural(members(r.id), 'user')}</span>
                  </span>
                  <span className="flex items-center gap-2 text-xs leading-[18px] text-muted-foreground">
                    <span>{ROLE_SIDE_LABEL[r.side]}</span>
                    <span>·</span>
                    <span>{r.builtIn ? 'Built-in' : 'Custom'}</span>
                    <span>·</span>
                    <span>{plural(RESOURCES.filter((d) => r.grants[d.id] !== 'none').length, 'menu')}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <section className="case-pane" aria-label="Role details">
        {showing && (
          <RoleDetail
            key={showing.id + String(Boolean(draft))}
            role={showing}
            editing={Boolean(draft)}
            members={members(showing.id)}
            refusal={refusal}
            onEdit={() => {
              /* The store is the one that decides: a built-in role refuses and says so in its own words. */
              if (showing.builtIn) {
                setRefusal(store.saveRole(showing).text);
                return;
              }
              setRefusal(null);
              setDraft({ ...showing });
            }}
            onCopy={() => {
              setRefusal(null);
              copy(showing);
            }}
            onRemove={() => {
              const done = store.removeRole(showing.id);
              if (!done.ok) {
                setRefusal(done.text);
                return;
              }
              setRefusal(null);
              toast(done.text, done.undo);
              setRoleId(null);
            }}
            onCancel={() => {
              setDraft(null);
              if (!roles.some((r) => r.id === showing.id)) setRoleId(null);
            }}
            onBack={() => setPhoneDetail(false)}
            onSave={save}
          />
        )}
      </section>
    </div>
  );
}

function RoleDetail({
  refusal,
  role,
  editing,
  members,
  onEdit,
  onCopy,
  onRemove,
  onCancel,
  onSave,
  onBack,
}: {
  refusal: string | null;
  role: AccountRole;
  editing: boolean;
  members: number;
  onEdit: () => void;
  onCopy: () => void;
  onRemove: () => void;
  onCancel: () => void;
  onSave: (role: AccountRole) => boolean;
  onBack: () => void;
}) {
  const { roles, can } = useStore();
  const [form, setForm] = useState<AccountRole>(role);
  const manage = can('accounts', 'manage');
  const why = manage ? undefined : 'Your account can’t manage roles';
  const shown = editing ? form : role;
  const problems = editing ? roleProblems(form, roles.filter((r) => r.id !== form.id)) : [];
  const fresh = !roles.some((r) => r.id === role.id);

  const setSide = (side: RoleSide) => setForm({ ...form, side, grants: fitGrants(form.grants, side) });
  const setLevel = (id: ResourceId, level: AccessLevel) => setForm({ ...form, grants: { ...form.grants, [id]: level } });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Button variant="ghost" size="sm" className="mt-3 ml-2 hidden self-start text-ink-2 max-md:inline-flex pointer-coarse:min-h-11" onClick={onBack}>
        <ArrowLeft />
        Back to roles
      </Button>
      <header className="flex flex-none flex-wrap items-start gap-x-6 gap-y-3 border-b px-4 py-3">
        <div className="min-w-0 flex-[1_1_320px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-5 text-ink-2">
            <Pill tone={shown.side === 'customer' ? 'blue' : 'gray'}>{ROLE_SIDE_LABEL[shown.side]}</Pill>
            <span>{role.builtIn ? 'Built-in, read-only' : fresh ? 'New role, unsaved' : 'Custom'}</span>
            <span>{plural(members, 'user')} with this role</span>
            {!fresh && (
              <span className="text-muted-foreground">
                Last edited <span className="font-mono">{fmtDate(role.updatedAt)}</span> by {role.updatedBy}
              </span>
            )}
          </div>
          {editing ? (
            <div className="mt-2 flex flex-col gap-2">
              <label className="sr-only" htmlFor="role-name">
                Role name
              </label>
              <Input id="role-name" autoFocus value={form.name} className="max-w-md !text-lg" onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <label className="sr-only" htmlFor="role-desc">
                Role description
              </label>
              <Textarea id="role-desc" rows={2} value={form.description} placeholder="Who this role is for, in a few words" className="max-w-xl" onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
          ) : (
            <>
              <h2 className="mt-1.5 text-[22px] leading-8">{role.name}</h2>
              <p className="mt-0.5 max-w-prose text-[13px] leading-5 text-ink-2">{role.description}</p>
            </>
          )}
        </div>
        <div className="flex flex-none flex-wrap items-center gap-2 max-md:w-full">
          {editing ? (
            <>
              <Button className="pointer-coarse:min-h-11" disabled={problems.length > 0} title={problems[0]} onClick={() => onSave(form)}>
                Save role
              </Button>
              <Button variant="ghost" className="pointer-coarse:min-h-11" onClick={onCancel}>
                Cancel
              </Button>
            </>
          ) : (
            <>
              <Button className="pointer-coarse:min-h-11" disabled={!manage} title={why} onClick={onEdit}>
                <Pencil {...ICON_SM} />
                Edit role
              </Button>
              <Button variant="outline" className="pointer-coarse:min-h-11" disabled={!manage} title={why} onClick={onCopy}>
                <Copy {...ICON_SM} />
                Duplicate
              </Button>
              {!role.builtIn && (
                <Button variant="ghost" size="icon" className="text-muted-foreground pointer-coarse:size-11" aria-label={`Delete role ${role.name}`} title={why ?? 'Delete role'} disabled={!manage} onClick={onRemove}>
                  <Trash2 {...ICON_SM} />
                </Button>
              )}
            </>
          )}
        </div>
      </header>

      {editing && (
        <div className="flex flex-none flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2.5">
          <span className="text-[13px] leading-5 font-medium text-ink-2">This role is for</span>
          <Segmented
            label="Which side this role is for"
            options={[
              { id: 'soc', label: ROLE_SIDE_LABEL.soc },
              { id: 'customer', label: ROLE_SIDE_LABEL.customer },
            ]}
            value={form.side}
            onChange={(v) => setSide(v as RoleSide)}
          />
          <span className={NOTE}>{form.side === 'customer' ? 'Customer staff see only incidents and SLA for their own organization.' : 'The SOC team sees every menu at the levels given.'}</span>
          {problems.length > 0 && (
            <span className="ml-auto text-[13px] leading-5 text-bad" role="alert">
              {problems[0]}
            </span>
          )}
        </div>
      )}

      <div className="@container min-h-0 flex-1 overflow-auto [scrollbar-gutter:var(--sb-gutter)]">
        {refusal && (
          <div className="border-b p-4">
            <Refusal text={refusal}>
              {role.builtIn && manage && (
                <Button variant="outline" size="xs" className="pointer-coarse:min-h-11" onClick={onCopy}>
                  <Copy {...ICON_SM} />
                  Duplicate
                </Button>
              )}
            </Refusal>
          </div>
        )}
        <p className={cn(NOTE, 'border-b px-4 py-1.5')}>
          Every menu below is limited to the account’s customer access, except those marked Not limited by customer · The role sets what someone can do, customer access sets for whom
        </p>
        {GROUPS.map((group) => {
          const defs = RESOURCES.filter((d) => d.group === group);
          const any = defs.some((d) => shown.grants[d.id] !== 'none' || editing);
          if (!any) return null;
          return (
            <Section key={group} title={group}>
              <ul className="flex flex-col">
                {defs.map((def) => {
                  const level = shown.grants[def.id];
                  const choices = levelsFor(def.id, shown.side);
                  const only = choices.length <= 1;
                  const sentences = sentencesFor(def, shown);
                  if (!editing && level === 'none') return null;
                  return (
                    <li key={def.id} className="flex flex-wrap items-start gap-x-4 gap-y-1.5 border-b py-2.5 last:border-b-0 @[720px]:flex-nowrap">
                      <span className="flex-[1_1_180px] text-[13px] leading-5 font-medium @[720px]:max-w-[200px]">
                        {def.label}
                        {!def.scoped && <span className="block text-xs leading-[18px] font-normal text-muted-foreground">Not limited by customer</span>}
                      </span>
                      {editing ? (
                        only ? (
                          <span className="flex-[1_1_200px] text-[13px] leading-5 text-muted-foreground @[720px]:w-[260px] @[720px]:flex-none">
                            {shown.side === 'customer' ? 'Not available to customer roles' : 'No levels to choose for this menu'}
                          </span>
                        ) : (
                          <Segmented
                            className="flex-none"
                            label={`Level for ${def.label}`}
                            options={choices.map((l) => ({ id: l, label: LEVEL_LABEL[l] }))}
                            value={level}
                            onChange={(v) => setLevel(def.id, v as AccessLevel)}
                          />
                        )
                      ) : (
                        <span className="w-20 flex-none text-[13px] leading-5 font-medium">{LEVEL_LABEL[level]}</span>
                      )}
                      <span className="min-w-0 flex-[1_1_240px] text-[13px] leading-5 text-ink-2">
                        {sentences.length ? (
                          <ul className="flex flex-col gap-0.5">
                            {sentences.map((s, i) => (
                              <li key={i} className="flex gap-1.5">
                                <span className="text-muted-foreground" aria-hidden="true">
                                  ·
                                </span>
                                {s}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <span className="text-muted-foreground">Cannot see this menu</span>
                        )}
                        {editing && def.levels.length < 4 && !only && (
                          <span className={cn(NOTE, 'mt-0.5 block')}>
                            This menu only goes up to {LEVEL_LABEL[def.levels[def.levels.length - 1]]}
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Section>
          );
        })}
        {!editing && canManageAccounts(role) && (
          <Section title="This role is an account admin">
            <p className="text-[13px] leading-5 text-ink-2">
              “Admin” is not a name the system checks. It is any role that gives <span className="font-medium text-foreground">Users &amp; roles</span> at{' '}
              {LEVEL_LABEL.manage}. The system always keeps at least 1 active account admin.
            </p>
          </Section>
        )}
        {!editing && role.builtIn && (
          <Section title="This role is read-only">
            <p className="text-[13px] leading-5 text-ink-2">
              Built-in roles can be read and duplicated but not edited, so you can always compare with what the original grants · Select Duplicate, then edit the copy
            </p>
          </Section>
        )}
      </div>
    </div>
  );
}

