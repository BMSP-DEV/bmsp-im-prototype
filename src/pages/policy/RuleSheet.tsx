import { useMemo, useRef, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { useStore } from '../../store';
import { DEFAULT_SITE, defaultReach, effectiveRule, nextPolicyId, POLICY_ACTION_LABEL, policyKey, policyProblem, ruleFor, samePolicy } from '../../policies';
import { plural, useNow } from '../../lib';
import { Field, ICON_SM, Sheet } from '../../ui';
import type { Customer, PolicyRule, PolicySeen } from '../../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { NativeSelect } from '@/components/ui/native-select';
import { actionText, BLANK, mailText, nearest, RuleFields, sameValues, seenOf, seenText, templateOf, tidy, valuesOf, valuesProblem, type RuleValues } from './shared';

/* customerId DEFAULT_SITE adds or edits a default policy. values starts an override from the default's settings. */
export type RuleSheetOpen = { mode: 'add'; customerId: string | null; names?: string[]; values?: RuleValues } | { mode: 'edit'; rule: PolicyRule };

/* A Site count with up to three codes, e.g. "4 Sites (KKF, MNR, SNK …)". */
export const sitesText = (list: Customer[]) => `${plural(list.length, 'Site')}${list.length ? ` (${list.slice(0, 3).map((c) => c.code).join(', ')}${list.length > 3 ? ' …' : ''})` : ''}`;

/* Every name any Site's SIEM raised, once, with the counts added up, for picking default policy names. */
export function seenAcross(seen: PolicySeen[]): PolicySeen[] {
  const by = new Map<string, PolicySeen>();
  for (const s of seen) {
    const k = policyKey(s.policy);
    const was = by.get(k);
    by.set(k, was ? { ...was, events: was.events + s.events, cases: was.cases + s.cases, lastAt: Math.max(was.lastAt, s.lastAt) } : { ...s, customerId: DEFAULT_SITE });
  }
  return [...by.values()];
}

/* Add several names at once, or edit one rule. Names are picked from what the customer's SIEM has raised;
   one that is typed is allowed but flagged, because Securonix matches the exact name. */
export function RuleSheet({ open, onClose, onSaved, onEdit }: { open: RuleSheetOpen; onClose: () => void; onSaved: (ids: string[]) => void; onEdit: (rule: PolicyRule) => void }) {
  const { customers, scope, policies, policySeen, policyDefaults, policyDefaultUse, savePolicies, saveDefaultPolicies, templates, toast, me, can } = useStore();
  const canDefaults = can('policy', 'manage');
  const now = useNow(60_000);
  const inView = scope ? customers.filter((c) => scope.includes(c.id)) : customers;
  const editing = open.mode === 'edit' ? open.rule : null;

  const [customerId, setCustomerId] = useState<string>(editing?.customerId ?? (open.mode === 'add' ? open.customerId : null) ?? (inView.length === 1 ? inView[0].id : ''));
  const [names, setNames] = useState<string[]>(open.mode === 'add' ? (open.names ?? []) : []);
  const [name, setName] = useState(editing?.policy ?? '');
  const [values, setValues] = useState<RuleValues>(editing ? valuesOf(editing) : (open.mode === 'add' && open.values) || BLANK);
  const start = editing ? valuesOf(editing) : (open.mode === 'add' && open.values) || BLANK;
  const isDefault = customerId === DEFAULT_SITE;
  const customer = customers.find((c) => c.id === customerId) ?? null;

  const list = editing ? [name] : names;
  const defaultProblem = (n: string) => {
    if (!n.trim()) return 'Enter a policy name.';
    const clash = policyDefaults.find((r) => r.id !== editing?.id && samePolicy(r.policy, n));
    return clash ? `"${clash.policy}" already has a default policy: ${POLICY_ACTION_LABEL[clash.action]}.` : null;
  };
  const problems = isDefault ? list.map(defaultProblem) : customer ? list.map((n) => policyProblem(policies, customer, n, editing?.id)) : [];
  const blocking = !customer && !isDefault ? 'Choose a customer.' : !list.length ? 'Choose at least one policy name.' : (problems.find(Boolean) ?? valuesProblem(values));
  const dirty = editing ? name !== editing.policy || !sameValues(values, valuesOf(editing)) : names.length > 0 || !sameValues(values, start);
  /* A default reaches every Site in view that has defaults on and no rule of its own for the name. */
  const reach = isDefault ? list.map((n) => defaultReach({ policy: n, id: editing?.id ?? '' }, policies, policyDefaultUse, inView)) : [];
  const reachSites = [...new Set(reach.flatMap((r) => r.applies))];
  const ownSites = [...new Set(reach.flatMap((r) => r.overridden))];
  const offSites = [...new Set(reach.flatMap((r) => r.off))];
  /* Overriding a default: what this Site gets now, so the person sees what their own rule replaces. */
  const overrides = !isDefault && customer ? list.map((n) => effectiveRule(policies, policyDefaults, policyDefaultUse, customer.id, n)).filter((e) => e.def && e.state !== 'overridden') : [];
  /* Jumping to an existing rule closes this form, so what was picked here is asked about first, like closing it. */
  const [leaving, setLeaving] = useState<PolicyRule | null>(null);
  const editInstead = (rule: PolicyRule) => (dirty ? setLeaving(rule) : onEdit(rule));

  const save = () => {
    if ((!customer && !isDefault) || blocking) return;
    const v = tidy(values);
    const at = Date.now();
    const rules: PolicyRule[] = editing
      ? [{ ...editing, ...v, policy: name.trim(), by: me.name, at }]
      : names.map((policy) => ({ id: nextPolicyId(), customerId: isDefault ? DEFAULT_SITE : customer!.id, policy, ...v, by: me.name, at }));
    if (isDefault) {
      const undo = saveDefaultPolicies(rules);
      toast(`${editing ? `Saved the default policy for "${rules[0].policy}"` : `Added ${plural(rules.length, 'default policy', 'default policies')}`}. In effect at ${sitesText(reachSites)}.`, undo);
    } else {
      const undo = savePolicies(rules);
      toast(editing ? `Saved the rule for "${rules[0].policy}"` : `Set rules for ${plural(rules.length, 'name')} at ${customer!.name}${overrides.length ? '. This Site’s rule now overrides the default.' : ''}`, undo);
    }
    onSaved(rules.map((r) => r.id));
    onClose();
  };

  return (
    <Sheet
      title={isDefault ? (editing ? 'Edit default policy' : 'Add default policy') : editing ? 'Edit rule' : overrides.length ? 'Set a rule for this Site' : 'Add policy'}
      width={600}
      onClose={onClose}
      dirty={dirty}
      footer={
        leaving ? (
          <div className="flex w-full flex-wrap items-center gap-2" role="alert">
            <span className="flex-[1_1_240px] font-medium">Editing the rule for "{leaving.policy}" discards what you entered in this form.</span>
            <Button variant="outline" onClick={() => setLeaving(null)} autoFocus>
              Keep editing
            </Button>
            <Button variant="outline" onClick={() => onEdit(leaving)}>
              Edit that rule
            </Button>
          </div>
        ) : (
          <div className="flex w-full flex-wrap items-center justify-end gap-x-3 gap-y-2">
            <p className={cn('mr-auto min-w-0 flex-[1_1_240px] text-[13px] leading-5', blocking && problems.some(Boolean) ? 'text-bad' : 'text-ink-2')} aria-live="polite">
              {blocking ??
                (isDefault ? (
                  <>
                    Applies now at <b className="font-medium text-foreground">{sitesText(reachSites)}</b> with no copy per Site
                    {ownSites.length > 0 && <> · own rule wins at {sitesText(ownSites)}</>}
                    {offSites.length > 0 && <> · defaults off at {sitesText(offSites)}</>}
                  </>
                ) : (
                  <>
                    {list.length > 1 ? `${list.length} names` : 'This name'} at {customer?.name}: {actionText(values.action, values.severity, customer!)} · {mailText(values, customer!)}
                    {values.action !== 'ignore' && ` · ${templateOf(values.templateId, templates).name} report`}
                    {!values.active && ' · off'}
                  </>
                ))}
            </p>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={Boolean(blocking)} onClick={save}>
              {isDefault ? `Save for ${plural(reachSites.length, 'Site')}` : editing ? 'Save' : names.length > 1 ? `Save ${names.length} rules` : 'Save'}
            </Button>
          </div>
        )
      }
    >
      <FieldGroup className="gap-5 pt-4">
        {editing || (inView.length === 1 && !canDefaults) || overrides.length > 0 ? (
          <Field label={isDefault ? 'Applies to' : 'Customer'} hint={isDefault ? 'Default policy: every Site with defaults on, unless the Site has its own rule for the name' : undefined}>
            <p className="text-sm leading-5 font-medium">{isDefault ? 'All Sites' : customer?.name}</p>
          </Field>
        ) : (
          <Field label="Customer" hint={isDefault ? 'Default policy: every Site with defaults on, unless the Site has its own rule for the name. Only roles that may delete rules can set defaults.' : undefined}>
            <NativeSelect
              wrapperClassName="w-full"
              value={customerId}
              onChange={(e) => {
                setCustomerId(e.target.value);
                setNames([]);
              }}
            >
              <option value="" disabled>
                Choose a customer
              </option>
              {canDefaults && <option value={DEFAULT_SITE}>All Sites (default policy)</option>}
              {inView.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}

        {editing ? (
          <Field label="Policy name" hint={problems[0] ?? (customer ? seenText(seenOf(policySeen, customer.id, name), now) : isDefault ? seenText(seenOf(seenAcross(policySeen), DEFAULT_SITE, name), now).replace('this customer’s SIEM', 'any SIEM') : undefined)}>
            <Input value={name} onChange={(e) => setName(e.target.value)} aria-invalid={Boolean(problems[0])} />
          </Field>
        ) : (
          (customer || isDefault) && <NamePicker customerId={isDefault ? DEFAULT_SITE : customer!.id} names={names} setNames={setNames} problems={problems} onEdit={editInstead} />
        )}

        {overrides.length > 0 && (
          <p className="rounded-lg border bg-surface-2 px-3 py-2 text-[13px] leading-5 text-ink-2">
            {overrides.map((o) => (
              <span key={o.def!.id} className="block">
                Default policy for "{o.def!.policy}": {actionText(o.def!.action, o.def!.severity, customer)}
                {o.state === 'in-effect' ? ' (in effect here now)' : ' (not in effect here now)'}.
              </span>
            ))}
            Saving gives {customer?.name} its own rule, which takes priority over the default. Later edits to the default do not change it.
          </p>
        )}

        <RuleFields value={values} onChange={setValues} customer={customer} names={list.length} forDefault={isDefault} sample={{ customerId: isDefault ? null : customerId || null, names: list }} />
      </FieldGroup>
    </Sheet>
  );
}

function NamePicker({
  customerId,
  names,
  setNames,
  problems,
  onEdit,
}: {
  customerId: string;
  names: string[];
  setNames: (n: string[]) => void;
  problems: (string | null)[];
  onEdit: (rule: PolicyRule) => void;
}) {
  const store = useStore();
  const now = useNow(60_000);
  const isDefault = customerId === DEFAULT_SITE;
  const policies = isDefault ? store.policyDefaults : store.policies;
  const policySeen = useMemo(() => (isDefault ? seenAcross(store.policySeen) : store.policySeen), [isDefault, store.policySeen]);
  const customer = isDefault ? null : store.customerOf(customerId);
  const where = customer ? `${customer.name}’s SIEM` : 'any Site’s SIEM';
  const inheritedOf = (n: string) => (customer ? effectiveRule(store.policies, store.policyDefaults, store.policyDefaultUse, customer.id, n) : null);
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  /* Names still open come first, busiest first; names that already have a rule sink below them. */
  const seen = useMemo(
    () => policySeen.filter((s) => s.customerId === customerId).sort((a, z) => Number(Boolean(ruleFor(policies, customerId, a.policy))) - Number(Boolean(ruleFor(policies, customerId, z.policy))) || z.events - a.events),
    [policySeen, policies, customerId],
  );
  const has = (n: string) => names.some((x) => policyKey(x) === policyKey(n));
  const add = (n: string) => {
    const clean = n.trim();
    if (!clean || has(clean)) return;
    /* A typed name that matches a seen one takes the SIEM's spelling. */
    setNames([...names, seenOf(policySeen, customerId, clean)?.policy ?? clean]);
    setQuery('');
    input.current?.focus();
  };
  const drop = (n: string) => setNames(names.filter((x) => x !== n));
  const q = policyKey(query);
  const shown = seen.filter((s) => !q || policyKey(s.policy).includes(q));
  const typedNew = q && !seen.some((s) => policyKey(s.policy) === q) && !has(query);
  const guess = typedNew ? nearest(query, seen.map((s) => s.policy)) : null;

  return (
    <Field label="Policy name" hint={`Pick one or more; all get the settings below. Names must match Securonix exactly, ignoring letter case.${isDefault ? ' The list joins the names from every Site.' : ''}`}>
      {names.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Selected names">
          {names.map((n, i) => {
            const unseen = !seenOf(policySeen, customerId, n);
            return (
              <li
                key={n}
                className={cn('inline-flex max-w-full items-center gap-1.5 rounded-md border py-0.5 pr-0.5 pl-2 text-[13px] leading-5', problems[i] ? 'border-bad text-bad' : 'border-line-2')}
                title={problems[i] ?? (unseen ? 'Not seen in this customer’s SIEM yet. Check the spelling.' : undefined)}
              >
                {unseen && !problems[i] && <span className="size-2 flex-none rounded-full bg-warn" aria-label="Not seen at this customer" />}
                <span className="min-w-0 truncate">{n}</span>
                <Button variant="ghost" size="icon-xs" className="text-muted-foreground pointer-coarse:size-11" aria-label={`Remove ${n}`} onClick={() => drop(n)}>
                  <X />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {problems.filter(Boolean).map((p) => (
        <p key={p} className="text-xs leading-[18px] text-bad" role="alert">
          {p} Remove it, or edit the existing rule instead.
        </p>
      ))}
      {names.some((n, i) => !problems[i] && !seenOf(policySeen, customerId, n)) && (
        <p className="flex items-center gap-1.5 text-xs leading-[18px] text-ink-2">
          <span className="size-2 flex-none rounded-full bg-warn" aria-hidden="true" />
          Names with this dot are not seen in {where} yet. Check the spelling before saving.
        </p>
      )}

      <div className="flex flex-col overflow-hidden rounded-lg border">
        <InputGroup className="rounded-none border-0 border-b shadow-none has-[[data-slot=input-group-control]:focus-visible]:ring-0 pointer-coarse:min-h-11">
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput
            ref={input}
            aria-label="Search or type a policy name"
            placeholder="Search or type a policy name, then press Enter"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                const exact = seen.find((s) => policyKey(s.policy) === q);
                if (exact && ruleFor(policies, customerId, exact.policy)) return;
                add(query);
              }
              if (e.key === 'Backspace' && !query && names.length) drop(names[names.length - 1]);
            }}
          />
        </InputGroup>
        <ul className="max-h-[248px] overflow-auto overscroll-contain" aria-label={`Names from ${where}`}>
          {typedNew && (
            <li className="border-b px-3 py-2 last:border-b-0">
              <button type="button" className="flex w-full items-start gap-2 text-left pointer-coarse:min-h-11" onClick={() => add(query)}>
                <Plus {...ICON_SM} className="mt-[3px] flex-none text-muted-foreground" />
                <span className="flex min-w-0 flex-col">
                  <span className="text-[13px] leading-5">
                    Add "<span className="font-medium">{query.trim()}</span>"
                  </span>
                  <span className="text-xs leading-[18px] text-warn">Not seen in this customer’s SIEM yet. Check the spelling.</span>
                </span>
              </button>
              {guess && (
                <p className="mt-1 pl-6 text-xs leading-[18px] text-ink-2">
                  Or did you mean{' '}
                  <Button variant="link" size="inline" className="text-xs" onClick={() => setQuery(guess)}>
                    {guess}
                  </Button>
                </p>
              )}
            </li>
          )}
          {shown.map((s) => {
            const rule = ruleFor(policies, customerId, s.policy);
            const picked = has(s.policy);
            return (
              <li key={s.policy} className="flex items-start gap-2 border-b px-3 py-2 last:border-b-0">
                {rule ? (
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="text-[13px] leading-5 text-ink-2">{s.policy}</span>
                    <span className="text-xs leading-[18px] text-muted-foreground">
                      Set: {actionText(rule.action, rule.severity, customer)}
                      {!rule.active && ' · off'}
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    aria-pressed={picked}
                    className="group flex min-w-0 flex-1 items-start gap-2 text-left pointer-coarse:min-h-11"
                    onClick={() => (picked ? drop(names.find((n) => policyKey(n) === policyKey(s.policy))!) : add(s.policy))}
                  >
                    <span
                      className={cn('mt-[3px] flex size-4 flex-none items-center justify-center rounded-[4px] border border-line-2', picked && 'border-picked bg-picked text-background')}
                      aria-hidden="true"
                    >
                      {picked && <svg viewBox="0 0 12 12" className="size-3"><path d="M2.5 6.2 5 8.5l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>}
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="text-[13px] leading-5 group-hover:underline group-hover:underline-offset-3">{s.policy}</span>
                      <span className="text-xs leading-[18px] text-muted-foreground">
                        {seenText(s, now).replace('this customer’s SIEM', 'any SIEM')}
                        {(() => {
                          const e = inheritedOf(s.policy);
                          return e?.state === 'in-effect' ? ` · default in effect: ${actionText(e.def!.action, e.def!.severity, customer)}. Picking it overrides here.` : '';
                        })()}
                      </span>
                    </span>
                  </button>
                )}
                {rule && (
                  <Button variant="link" size="inline" className="mt-0.5 text-xs" onClick={() => onEdit(rule)}>
                    Edit rule
                  </Button>
                )}
              </li>
            );
          })}
          {!shown.length && !typedNew && <li className="px-3 py-3 text-[13px] text-muted-foreground">{seen.length ? 'No names match your search' : 'This customer’s SIEM has not sent any names yet. You can type one.'}</li>}
        </ul>
      </div>
    </Field>
  );
}
