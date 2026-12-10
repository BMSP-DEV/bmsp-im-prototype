import { useMemo, useRef, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { useStore } from '../../store';
import { nextPolicyId, policyKey, policyProblem, ruleFor } from '../../policies';
import { useNow } from '../../lib';
import { Field, ICON_SM, Sheet } from '../../ui';
import type { PolicyRule } from '../../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { NativeSelect } from '@/components/ui/native-select';
import { actionText, BLANK, mailText, nearest, RuleFields, sameValues, seenOf, seenText, tidy, valuesOf, valuesProblem, type RuleValues } from './shared';

export type RuleSheetOpen = { mode: 'add'; customerId: string | null; names?: string[] } | { mode: 'edit'; rule: PolicyRule };

/* Add several names at once, or edit one rule. Names are picked from what the customer's SIEM has raised;
   one that is typed is allowed but flagged, because Securonix matches the exact name. */
export function RuleSheet({ open, onClose, onSaved, onEdit }: { open: RuleSheetOpen; onClose: () => void; onSaved: (ids: string[]) => void; onEdit: (rule: PolicyRule) => void }) {
  const { customers, scope, policies, policySeen, savePolicies, toast, me } = useStore();
  const now = useNow(60_000);
  const inView = scope ? customers.filter((c) => scope.includes(c.id)) : customers;
  const editing = open.mode === 'edit' ? open.rule : null;

  const [customerId, setCustomerId] = useState<string>(editing?.customerId ?? (open.mode === 'add' ? open.customerId : null) ?? (inView.length === 1 ? inView[0].id : ''));
  const [names, setNames] = useState<string[]>(open.mode === 'add' ? (open.names ?? []) : []);
  const [name, setName] = useState(editing?.policy ?? '');
  const [values, setValues] = useState<RuleValues>(editing ? valuesOf(editing) : BLANK);
  const customer = customers.find((c) => c.id === customerId) ?? null;

  const list = editing ? [name] : names;
  const problems = customer ? list.map((n) => policyProblem(policies, customer, n, editing?.id)) : [];
  const blocking = !customer ? 'เลือกลูกค้า' : !list.length ? 'เลือกชื่อ Policy อย่างน้อย 1 ชื่อ' : (problems.find(Boolean) ?? valuesProblem(values));
  const dirty = editing ? name !== editing.policy || !sameValues(values, valuesOf(editing)) : names.length > 0 || !sameValues(values, BLANK);
  /* Jumping to an existing rule closes this form, so what was picked here is asked about first, like closing it. */
  const [leaving, setLeaving] = useState<PolicyRule | null>(null);
  const editInstead = (rule: PolicyRule) => (dirty ? setLeaving(rule) : onEdit(rule));

  const save = () => {
    if (!customer || blocking) return;
    const v = tidy(values);
    const at = Date.now();
    const rules: PolicyRule[] = editing
      ? [{ ...editing, ...v, policy: name.trim(), by: me.name, at }]
      : names.map((policy) => ({ id: nextPolicyId(), customerId: customer.id, policy, ...v, by: me.name, at }));
    const undo = savePolicies(rules);
    toast(editing ? `บันทึกกฎของ "${rules[0].policy}" แล้ว` : `ตั้งกฎ ${rules.length} ชื่อให้ ${customer.name} แล้ว`, undo);
    onSaved(rules.map((r) => r.id));
    onClose();
  };

  return (
    <Sheet
      title={editing ? 'แก้กฎ' : 'เพิ่ม Policy'}
      width={600}
      onClose={onClose}
      dirty={dirty}
      footer={
        leaving ? (
          <div className="flex w-full flex-wrap items-center gap-2" role="alert">
            <span className="flex-[1_1_240px] font-medium">ไปแก้กฎ "{leaving.policy}" แล้วที่เลือกไว้ในฟอร์มนี้จะหาย</span>
            <Button variant="outline" onClick={() => setLeaving(null)} autoFocus>
              กรอกต่อ
            </Button>
            <Button variant="outline" onClick={() => onEdit(leaving)}>
              ไปแก้กฎนี้
            </Button>
          </div>
        ) : (
          <div className="flex w-full flex-wrap items-center justify-end gap-x-3 gap-y-2">
            <p className={cn('mr-auto min-w-0 flex-[1_1_240px] text-[13px] leading-5', blocking && problems.some(Boolean) ? 'text-bad' : 'text-ink-2')} aria-live="polite">
              {blocking ?? (
                <>
                  {list.length > 1 ? `${list.length} ชื่อ` : 'ชื่อนี้'}ของ {customer?.name}: {actionText(values.action, values.severity, customer!)} · {mailText(values, customer!)}
                  {!values.active && ' · ปิดใช้งานไว้'}
                </>
              )}
            </p>
            <Button variant="outline" onClick={onClose}>
              ยกเลิก
            </Button>
            <Button disabled={Boolean(blocking)} onClick={save}>
              {editing ? 'บันทึก' : names.length > 1 ? `บันทึก ${names.length} กฎ` : 'บันทึก'}
            </Button>
          </div>
        )
      }
    >
      <FieldGroup className="gap-5 pt-4">
        {editing || inView.length === 1 ? (
          <Field label="ลูกค้า">
            <p className="text-sm leading-5 font-medium">{customer?.name}</p>
          </Field>
        ) : (
          <Field label="ลูกค้า">
            <NativeSelect
              wrapperClassName="w-full"
              value={customerId}
              onChange={(e) => {
                setCustomerId(e.target.value);
                setNames([]);
              }}
            >
              <option value="" disabled>
                เลือกลูกค้า
              </option>
              {inView.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}

        {editing ? (
          <Field label="ชื่อ Policy" hint={problems[0] ?? (customer ? seenText(seenOf(policySeen, customer.id, name), now) : undefined)}>
            <Input value={name} onChange={(e) => setName(e.target.value)} aria-invalid={Boolean(problems[0])} />
          </Field>
        ) : (
          customer && <NamePicker customerId={customer.id} names={names} setNames={setNames} problems={problems} onEdit={editInstead} />
        )}

        <RuleFields value={values} onChange={setValues} customer={customer} names={list.length} />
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
  const { policies, policySeen, customerOf } = useStore();
  const now = useNow(60_000);
  const customer = customerOf(customerId);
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
    <Field label="ชื่อ Policy" hint="เลือกได้หลายชื่อ ทุกชื่อได้ค่าเดียวกันข้างล่าง ชื่อต้องตรงกับที่ Securonix ใช้ ตัวพิมพ์เล็กใหญ่ไม่มีผล">
      {names.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="ชื่อที่เลือก">
          {names.map((n, i) => {
            const unseen = !seenOf(policySeen, customerId, n);
            return (
              <li
                key={n}
                className={cn('inline-flex max-w-full items-center gap-1.5 rounded-md border py-0.5 pr-0.5 pl-2 text-[13px] leading-5', problems[i] ? 'border-bad text-bad' : 'border-line-2')}
                title={problems[i] ?? (unseen ? 'ยังไม่เคยเห็นชื่อนี้ใน SIEM ของลูกค้านี้ ตรวจตัวสะกด' : undefined)}
              >
                {unseen && !problems[i] && <span className="size-2 flex-none rounded-full bg-warn" aria-label="ไม่เคยเห็นที่ลูกค้านี้" />}
                <span className="min-w-0 truncate">{n}</span>
                <Button variant="ghost" size="icon-xs" className="text-muted-foreground pointer-coarse:size-11" aria-label={`เอา ${n} ออก`} onClick={() => drop(n)}>
                  <X />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {problems.filter(Boolean).map((p) => (
        <p key={p} className="text-xs leading-[18px] text-bad" role="alert">
          {p} เอาออก หรือแก้กฎเดิมแทน
        </p>
      ))}
      {names.some((n, i) => !problems[i] && !seenOf(policySeen, customerId, n)) && (
        <p className="flex items-center gap-1.5 text-xs leading-[18px] text-ink-2">
          <span className="size-2 flex-none rounded-full bg-warn" aria-hidden="true" />
          ชื่อที่มีจุดนี้ยังไม่เคยเห็นใน SIEM ของ {customer.name} ตรวจตัวสะกดก่อนบันทึก
        </p>
      )}

      <div className="flex flex-col overflow-hidden rounded-lg border">
        <InputGroup className="rounded-none border-0 border-b shadow-none has-[[data-slot=input-group-control]:focus-visible]:ring-0 pointer-coarse:min-h-11">
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput
            ref={input}
            aria-label="ค้นหาหรือพิมพ์ชื่อ Policy"
            placeholder="ค้นหาหรือพิมพ์ชื่อ Policy แล้วกด Enter"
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
        <ul className="max-h-[248px] overflow-auto overscroll-contain" aria-label={`ชื่อที่ SIEM ของ ${customer.name} ส่งมา`}>
          {typedNew && (
            <li className="border-b px-3 py-2 last:border-b-0">
              <button type="button" className="flex w-full items-start gap-2 text-left pointer-coarse:min-h-11" onClick={() => add(query)}>
                <Plus {...ICON_SM} className="mt-[3px] flex-none text-muted-foreground" />
                <span className="flex min-w-0 flex-col">
                  <span className="text-[13px] leading-5">
                    เพิ่ม "<span className="font-medium">{query.trim()}</span>"
                  </span>
                  <span className="text-xs leading-[18px] text-warn">ยังไม่เคยเห็นใน SIEM ของลูกค้านี้ ตรวจตัวสะกด</span>
                </span>
              </button>
              {guess && (
                <p className="mt-1 pl-6 text-xs leading-[18px] text-ink-2">
                  หรือหมายถึง{' '}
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
                      ตั้งแล้ว: {actionText(rule.action, rule.severity, customer)}
                      {!rule.active && ' · ปิดใช้งานอยู่'}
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
                      <span className="text-xs leading-[18px] text-muted-foreground">{seenText(s, now)}</span>
                    </span>
                  </button>
                )}
                {rule && (
                  <Button variant="link" size="inline" className="mt-0.5 text-xs" onClick={() => onEdit(rule)}>
                    แก้กฎนี้
                  </Button>
                )}
              </li>
            );
          })}
          {!shown.length && !typedNew && <li className="px-3 py-3 text-[13px] text-muted-foreground">{seen.length ? 'ไม่มีชื่อที่ตรงกับคำค้น' : 'SIEM ของลูกค้านี้ยังไม่ส่งชื่อใดมา พิมพ์ชื่อเองได้'}</li>}
        </ul>
      </div>
    </Field>
  );
}
