import { useMemo, useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import { useStore } from '../../store';
import { nextPolicyId, policyKey, ruleFor } from '../../policies';
import { useNow } from '../../lib';
import { Field, ON, Pill, Segmented, Sheet, type Tone } from '../../ui';
import type { Customer, PolicyRule, PolicySeen } from '../../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { NativeSelect } from '@/components/ui/native-select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { actionText, BLANK, fmtCount, mailText, nearest, RuleFields, sameValues, seenOf, seenText, tidy, valuesOf, valuesProblem, type RuleValues } from './shared';

const LIMIT = 1000;
const MAX_NAME = 200;
/* A paste from a spreadsheet often starts with its heading. */
const HEADERS = ['policy', 'policy name', 'policyname', 'ชื่อ policy'];

type OnExisting = 'skip' | 'update';
type Verdict = { kind: 'new' | 'update' | 'skip' | 'invalid'; text: string; warn: string | null; guess: string | null; existing?: PolicyRule };
type Row = { key: number; name: string };

const VERDICT: Record<Verdict['kind'], { label: string; tone: Tone }> = {
  new: { label: 'เพิ่มใหม่', tone: 'green' },
  update: { label: 'อัปเดตของเดิม', tone: 'blue' },
  skip: { label: 'ข้าม', tone: 'gray' },
  invalid: { label: 'ไม่ถูกต้อง', tone: 'red' },
};

/* One line, one name. A paste from a spreadsheet brings its other columns along, so only the first is kept. */
const parse = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.split('\t')[0].trim())
    .filter(Boolean);

/* Every row is judged against the rules as they are now, so the grid stays right while others edit. */
function check(rows: Row[], rules: PolicyRule[], customer: Customer, seen: PolicySeen[], values: RuleValues, onExisting: OnExisting): Verdict[] {
  const first = new Map<string, number>();
  const seenNames = seen.filter((s) => s.customerId === customer.id).map((s) => s.policy);
  return rows.map((row, i) => {
    const name = row.name.trim();
    const key = policyKey(name);
    const none = { warn: null, guess: null };
    if (!name) return { kind: 'invalid', text: 'ไม่มีชื่อ ใส่ชื่อหรือเอาแถวนี้ออก', ...none };
    if (i === 0 && HEADERS.includes(key)) return { kind: 'skip', text: 'หัวคอลัมน์ ไม่ใช่ชื่อ Policy', ...none };
    if (name.length > MAX_NAME) return { kind: 'invalid', text: `ยาวเกิน ${MAX_NAME} ตัวอักษร น่าจะวางมาผิดคอลัมน์`, ...none };
    if (first.has(key)) return { kind: 'skip', text: `ซ้ำกับแถวที่ ${first.get(key)! + 1}`, ...none };
    first.set(key, i);
    const unseen = !seenOf(seen, customer.id, name);
    const warn = unseen ? 'ยังไม่เคยเห็นที่ลูกค้านี้ ตรวจตัวสะกด' : null;
    const guess = unseen ? nearest(name, seenNames) : null;
    const existing = ruleFor(rules, customer.id, name);
    if (!existing) return { kind: 'new', text: actionText(values.action, values.severity, customer), warn, guess };
    const was = `${actionText(existing.action, existing.severity, customer)}${existing.active ? '' : ' (ปิดใช้งาน)'}`;
    if (onExisting === 'skip') return { kind: 'skip', text: `มีกฎอยู่แล้ว: ${was}`, warn: null, guess: null, existing };
    if (sameValues(valuesOf(existing), values)) return { kind: 'skip', text: 'ค่าเดิมตรงกับค่าใหม่อยู่แล้ว', warn: null, guess: null, existing };
    return { kind: 'update', text: `${was} → ${actionText(values.action, values.severity, customer)}`, warn: null, guess: null, existing };
  });
}

type Filter = 'all' | Verdict['kind'] | 'warn';

/* Bulk add, old E4.4: up to 1,000 names for one customer, by paste or by ticking what the SIEM raised.
   Nothing is saved until every row passes, and then everything is saved at once. */
export function BulkSheet({ customerId: initialCustomer, names: initialNames, onClose, onSaved }: { customerId: string | null; names?: string[]; onClose: () => void; onSaved: (ids: string[]) => void }) {
  const { customers, scope, policies, policySeen, savePolicies, toast, me } = useStore();
  const now = useNow(60_000);
  const inView = scope ? customers.filter((c) => scope.includes(c.id)) : customers;
  const [customerId, setCustomerId] = useState(initialCustomer ?? (inView.length === 1 ? inView[0].id : ''));
  const [source, setSource] = useState<'paste' | 'pick'>(initialNames?.length ? 'pick' : 'paste');
  const [text, setText] = useState('');
  const [ticked, setTicked] = useState<string[]>(initialNames ?? []);
  const [pickQuery, setPickQuery] = useState('');
  const [values, setValues] = useState<RuleValues>(BLANK);
  const [onExisting, setOnExisting] = useState<OnExisting>('skip');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const customer = customers.find((c) => c.id === customerId) ?? null;

  /* Names still open come first, busiest first; names that already have a rule sink below them. */
  const seen = useMemo(
    () => policySeen.filter((s) => s.customerId === customerId).sort((a, z) => Number(Boolean(ruleFor(policies, customerId, a.policy))) - Number(Boolean(ruleFor(policies, customerId, z.policy))) || z.events - a.events),
    [policySeen, policies, customerId],
  );
  const input = source === 'paste' ? parse(text) : ticked;
  const verdicts = useMemo(() => (rows && customer ? check(rows, policies, customer, policySeen, values, onExisting) : []), [rows, customer, policies, policySeen, values, onExisting]);
  const count = (k: Filter) => (k === 'all' ? verdicts.length : k === 'warn' ? verdicts.filter((v) => v.warn).length : verdicts.filter((v) => v.kind === k).length);
  const toSave = count('new') + count('update');
  const invalid = count('invalid');

  const inputProblem = !customer ? 'เลือกลูกค้า' : !input.length ? (source === 'paste' ? 'วางรายชื่อ หนึ่งชื่อต่อบรรทัด' : 'ติ๊กชื่อที่จะตั้งกฎ') : input.length > LIMIT ? `ครั้งละไม่เกิน ${fmtCount(LIMIT)} ชื่อ ตอนนี้มี ${fmtCount(input.length)} ชื่อ` : valuesProblem(values);
  const dirty = Boolean(text.trim()) || ticked.length > 0 || rows !== null;

  const toCheck = () => {
    if (inputProblem) return;
    setRows(input.map((name, key) => ({ key, name })));
    setFilter('all');
  };
  /* Back to the list keeps every edit made in the grid: the rows become the pasted text. */
  const back = () => {
    if (rows) setText(rows.map((r) => r.name).join(String.fromCharCode(10)));
    setSource('paste');
    setRows(null);
  };
  const edit = (key: number, name: string) => setRows((list) => list!.map((r) => (r.key === key ? { ...r, name } : r)));
  const remove = (key: number) => setRows((list) => list!.filter((r) => r.key !== key));

  const save = () => {
    if (!rows || !customer || invalid || !toSave) return;
    const v = tidy(values);
    const at = Date.now();
    const out: PolicyRule[] = [];
    verdicts.forEach((verdict, i) => {
      if (verdict.kind === 'new') out.push({ id: nextPolicyId(), customerId: customer.id, policy: rows[i].name.trim(), ...v, by: me.name, at });
      if (verdict.kind === 'update' && verdict.existing) out.push({ ...verdict.existing, ...v, by: me.name, at });
    });
    const undo = savePolicies(out);
    const added = count('new');
    const updated = count('update');
    toast(`${customer.name}: ${[added && `เพิ่ม ${added} กฎ`, updated && `อัปเดต ${updated} กฎ`].filter(Boolean).join(' · ')}`, undo);
    onSaved(out.map((r) => r.id));
    onClose();
  };

  const tickable = seen.filter((s) => !ruleFor(policies, customerId, s.policy));
  const q = policyKey(pickQuery);
  const pickShown = seen.filter((s) => !q || policyKey(s.policy).includes(q));
  const shownRows = rows ? rows.map((r, i) => ({ row: r, verdict: verdicts[i], index: i })).filter(({ verdict }) => filter === 'all' || (filter === 'warn' ? verdict.warn : verdict.kind === filter)) : [];

  return (
    <Sheet
      title={rows ? `ตรวจ ${fmtCount(rows.length)} ชื่อ` : 'เพิ่มหลายชื่อ'}
      width={rows ? 920 : 640}
      onClose={onClose}
      dirty={dirty}
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-x-3 gap-y-2">
          <p className={cn('mr-auto min-w-0 flex-[1_1_240px] text-[13px] leading-5', rows && invalid ? 'text-bad' : 'text-ink-2')} aria-live="polite">
            {rows
              ? invalid
                ? `ต้องแก้ ${invalid} แถวก่อน ยังไม่มีอะไรถูกบันทึก`
                : toSave
                  ? 'บันทึกพร้อมกันทั้งชุด ถ้ามีแถวใดไม่ผ่านจะไม่บันทึกเลย'
                  : 'ไม่มีแถวที่ต้องบันทึก'
              : (inputProblem ?? `${fmtCount(input.length)} ชื่อ · ${actionText(values.action, values.severity, customer!)} · ${mailText(values, customer!)}`)}
          </p>
          {rows ? (
            <>
              <Button variant="outline" onClick={back}>
                กลับไปแก้รายชื่อ
              </Button>
              <Button disabled={Boolean(invalid) || !toSave} onClick={save}>
                บันทึก {toSave} กฎ
              </Button>
            </>
          ) : (
            <Button disabled={Boolean(inputProblem)} onClick={toCheck}>
              ตรวจ {fmtCount(input.length)} ชื่อ
            </Button>
          )}
        </div>
      }
    >
      {!rows ? (
        <FieldGroup className="gap-5 pt-4">
          <Field label="ลูกค้า">
            <NativeSelect
              wrapperClassName="w-full"
              value={customerId}
              onChange={(e) => {
                setCustomerId(e.target.value);
                setTicked([]);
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

          <Field label="ชื่อ Policy">
            <Segmented
              label="ที่มาของรายชื่อ"
              value={source}
              onChange={setSource}
              options={[
                { id: 'paste', label: 'วางรายชื่อ' },
                { id: 'pick', label: 'เลือกจากที่ SIEM ส่งมา' },
              ]}
            />
            {source === 'paste' ? (
              <>
                <Textarea
                  rows={8}
                  aria-label="รายชื่อ Policy หนึ่งชื่อต่อบรรทัด"
                  placeholder="หนึ่งชื่อต่อบรรทัด วางจาก Excel ได้ ระบบใช้คอลัมน์แรก"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  className="max-h-[320px]"
                />
                <p className={cn('text-xs leading-[18px]', input.length > LIMIT ? 'text-bad' : 'text-muted-foreground')}>
                  <span className="font-mono">{fmtCount(input.length)}</span> ชื่อ · ครั้งละไม่เกิน <span className="font-mono">{fmtCount(LIMIT)}</span> ชื่อ บรรทัดว่างไม่นับ
                </p>
              </>
            ) : !customer ? (
              <p className="text-[13px] text-muted-foreground">เลือกลูกค้าก่อน</p>
            ) : (
              <div className="flex flex-col overflow-hidden rounded-lg border">
                <div className="flex items-center gap-2 border-b px-3 py-1.5">
                  <InputGroup className="h-8 flex-1 border-0 shadow-none has-[[data-slot=input-group-control]:focus-visible]:ring-0 pointer-coarse:min-h-11">
                    <InputGroupAddon>
                      <Search />
                    </InputGroupAddon>
                    <InputGroupInput aria-label="ค้นหาชื่อ" placeholder="ค้นหาชื่อ" value={pickQuery} onChange={(e) => setPickQuery(e.target.value)} />
                  </InputGroup>
                  <Button variant="link" size="inline" className="text-xs" disabled={!tickable.length} onClick={() => setTicked(tickable.map((s) => s.policy))}>
                    เลือกทุกชื่อที่ยังไม่ได้ตั้ง ({tickable.length})
                  </Button>
                  {ticked.length > 0 && (
                    <Button variant="link" size="inline" className="text-xs" onClick={() => setTicked([])}>
                      ล้าง
                    </Button>
                  )}
                </div>
                <ul className="max-h-[300px] overflow-auto overscroll-contain">
                  {pickShown.map((s) => {
                    const rule = ruleFor(policies, customerId, s.policy);
                    const on = ticked.includes(s.policy);
                    return (
                      <li key={s.policy} className="border-b last:border-b-0">
                        <label className="flex cursor-pointer items-start gap-2.5 px-3 py-2 hover:bg-surface-2 pointer-coarse:min-h-11">
                          <Checkbox className="mt-0.5" checked={on} onCheckedChange={() => setTicked(on ? ticked.filter((t) => t !== s.policy) : [...ticked, s.policy])} />
                          <span className="flex min-w-0 flex-col">
                            <span className="text-[13px] leading-5">{s.policy}</span>
                            <span className="text-xs leading-[18px] text-muted-foreground">
                              {rule ? `ตั้งแล้ว: ${actionText(rule.action, rule.severity, customer)}${rule.active ? '' : ' · ปิดใช้งาน'}` : seenText(s, now)}
                            </span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                  {!pickShown.length && <li className="px-3 py-3 text-[13px] text-muted-foreground">{seen.length ? 'ไม่มีชื่อที่ตรงกับคำค้น' : 'SIEM ของลูกค้านี้ยังไม่ส่งชื่อใดมา'}</li>}
                </ul>
              </div>
            )}
          </Field>

          <div className="flex flex-col gap-5 border-t pt-5">
            <h3 className="text-base leading-6 font-medium">ค่าของทุกชื่อในชุดนี้</h3>
            <RuleFields value={values} onChange={setValues} customer={customer} names={input.length} />
            <Field label="ถ้าชื่อนี้มีกฎอยู่แล้ว">
              <Segmented
                label="ถ้าชื่อนี้มีกฎอยู่แล้ว"
                value={onExisting}
                onChange={setOnExisting}
                options={[
                  { id: 'skip', label: 'ข้าม ไม่แก้ของเดิม' },
                  { id: 'update', label: 'อัปเดตเป็นค่าใหม่' },
                ]}
              />
            </Field>
          </div>
        </FieldGroup>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3 pt-4 max-md:flex-none">
          <p className="text-[13px] leading-5 text-ink-2">
            <span className="font-medium text-foreground">{customer!.name}</span> · {actionText(values.action, values.severity, customer!)} · {mailText(values, customer!)}
            {!values.active && ' · ปิดใช้งานไว้'} · ถ้ามีกฎอยู่แล้ว{onExisting === 'skip' ? 'ข้าม' : 'อัปเดต'}{' '}
            <Button variant="link" size="inline" onClick={back}>
              แก้ค่า
            </Button>
          </p>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="กรองตามผลตรวจ">
            {(
              [
                ['all', 'ทั้งหมด'],
                ['new', 'เพิ่มใหม่'],
                ['update', 'อัปเดต'],
                ['skip', 'ข้าม'],
                ['invalid', 'ไม่ถูกต้อง'],
                ['warn', 'ควรตรวจตัวสะกด'],
              ] as [Filter, string][]
            ).map(([id, label]) => {
              const n = count(id);
              return (
                <Button
                  key={id}
                  variant="outline"
                  size="sm"
                  aria-pressed={filter === id}
                  className={cn(filter === id && ON, id === 'invalid' && n > 0 && filter !== id && 'border-bad text-bad hover:text-bad dark:border-bad')}
                  onClick={() => setFilter(id)}
                >
                  {label}
                  <span className="font-mono text-xs">{fmtCount(n)}</span>
                </Button>
              );
            })}
          </div>

          <div className="min-h-0 flex-1 overflow-auto rounded-lg border max-md:flex-none max-md:overflow-visible">
            <Table containerClassName="contents">
              <TableHeader className="max-md:hidden">
                <TableRow>
                  <TableHead className="w-12">แถว</TableHead>
                  <TableHead>ชื่อ Policy</TableHead>
                  <TableHead className="w-[38%]">ผลตรวจ</TableHead>
                  <TableHead className="w-12">
                    <span className="sr-only">เอาออก</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shownRows.map(({ row, verdict, index }) => {
                  const seenRow = seenOf(policySeen, customerId, row.name);
                  return (
                    <TableRow key={row.key} className="align-top hover:bg-transparent max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-2 max-md:border-b max-md:px-3 max-md:py-2.5">
                      <TableCell className="h-auto py-2.5 pt-[18px] font-mono text-xs text-muted-foreground align-top max-md:hidden">{index + 1}</TableCell>
                      <TableCell className="h-auto py-2 whitespace-normal align-top max-md:border-0 max-md:p-0">
                        <Input
                          value={row.name}
                          onChange={(e) => edit(row.key, e.target.value)}
                          aria-label={`ชื่อ Policy แถวที่ ${index + 1}`}
                          aria-invalid={verdict.kind === 'invalid'}
                          className="h-8 text-[13px] pointer-coarse:min-h-11"
                        />
                        <p className="mt-1 truncate text-xs leading-[18px] text-muted-foreground">{seenRow ? seenText(seenRow, now) : verdict.kind === 'invalid' ? '' : 'ยังไม่เคยเห็นใน SIEM ของลูกค้านี้'}</p>
                      </TableCell>
                      <TableCell className="h-auto py-2 pt-[13px] whitespace-normal align-top max-md:col-start-1 max-md:border-0 max-md:p-0 max-md:pt-1">
                        <div className="flex flex-col gap-0.5">
                          <Pill tone={VERDICT[verdict.kind].tone}>{VERDICT[verdict.kind].label}</Pill>
                          <span className={cn('text-xs leading-[18px]', verdict.kind === 'invalid' ? 'text-bad' : 'text-ink-2')}>{verdict.text}</span>
                          {verdict.warn && (
                            <span className="flex flex-wrap items-center gap-x-1.5 text-xs leading-[18px] text-warn">
                              {verdict.warn}
                              {verdict.guess && (
                                <Button variant="link" size="inline" className="text-xs" onClick={() => edit(row.key, verdict.guess!)}>
                                  ใช้ "{verdict.guess}"
                                </Button>
                              )}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="h-auto py-2 align-top max-md:col-start-2 max-md:row-start-1 max-md:border-0 max-md:p-0">
                        <Button variant="ghost" size="icon-sm" className="text-muted-foreground pointer-coarse:size-11" aria-label={`เอาแถวที่ ${index + 1} ออก`} onClick={() => remove(row.key)}>
                          <Trash2 />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            {!shownRows.length && <p className="px-4 py-6 text-center text-[13px] text-muted-foreground">{rows.length ? 'ไม่มีแถวในกลุ่มนี้' : 'ไม่เหลือแถวแล้ว กลับไปเพิ่มรายชื่อ'}</p>}
          </div>
          <p className="text-xs leading-[18px] text-muted-foreground">
            แก้ชื่อในตารางได้เลย ระบบตรวจใหม่ทันที · กฎของชื่อที่ยังไม่เคยเห็นจะเริ่มทำงานเมื่อ SIEM ส่งชื่อนั้นมาครั้งแรก
          </p>
        </div>
      )}
    </Sheet>
  );
}
