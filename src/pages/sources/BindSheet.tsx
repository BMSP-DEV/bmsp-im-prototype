import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useStore } from '../../store';
import { nextSourceId, SOURCE_CATEGORY_LABEL } from '../../sources';
import { Field, Sheet } from '../../ui';
import type { LogSource, SourceCategory, UnmappedGroup } from '../../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { blankSource, CATEGORIES, hostKey, ipProblem, num } from './model';
import { ERR, ProductList, useCustomersInView } from './SourceSheet';

type BindRow = { key: number; host: string; ip: string; platform: string; category: SourceCategory | ''; product: string };

/* Binding a group adds its hosts as the customer's sources. The tenant's customer and the hosts Securonix reported
   come filled in; the rest is typed. They were already sending, so they start from when the group was first seen. */
export function BindSheet({ g, onClose, onSaved }: { g: UnmappedGroup; onClose: () => void; onSaved: (ids: string[]) => void }) {
  const { sources, bindGroup, toast, me, customerOf } = useStore();
  const inView = useCustomersInView();
  const [customerId, setCustomerId] = useState(g.customerId ?? '');
  const [rows, setRows] = useState<BindRow[]>(() => g.hosts.map((host, key) => ({ key, host, ip: '', platform: '', category: '', product: '' })));
  const [tried, setTried] = useState(false);
  const edit = (key: number, patch: Partial<BindRow>) => setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const dirty = customerId !== (g.customerId ?? '') || rows.some((r) => r.ip || r.platform || r.category || r.product) || rows.length !== g.hosts.length;

  const problems = rows.map((r, i) => {
    const p: Partial<Record<keyof BindRow, string>> = {};
    if (!r.host.trim()) p.host = 'ใส่ host';
    else if (customerId && sources.some((s) => hostKey(s.customerId, s.host) === hostKey(customerId, r.host))) p.host = 'ลูกค้านี้มี host นี้อยู่แล้ว';
    else if (rows.slice(0, i).some((x) => x.host.trim().toLowerCase() === r.host.trim().toLowerCase())) p.host = 'ซ้ำกับแถวก่อนหน้า';
    const ip = ipProblem(r.ip);
    if (ip) p.ip = ip;
    if (!r.platform.trim()) p.platform = 'ใส่แพลตฟอร์ม';
    if (!r.category) p.category = 'เลือกประเภท';
    if (!r.product.trim()) p.product = 'ใส่ชื่อ';
    return p;
  });
  const bad = !customerId || !rows.length || problems.some((p) => Object.keys(p).length);

  const save = () => {
    setTried(true);
    if (bad) return;
    const now = Date.now();
    const perHost = g.events24h / 86_400 / rows.length;
    const list: LogSource[] = rows.map((r) => ({
      ...blankSource(nextSourceId(), me.name, now),
      customerId,
      resourceGroup: g.resourceGroup,
      host: r.host.trim(),
      ip: r.ip.trim() || null,
      platform: r.platform.trim(),
      category: r.category as SourceCategory,
      product: r.product.trim(),
      eps: perHost,
      firstSeenAt: g.firstSeenAt,
    }));
    const undo = bindGroup(g.resourceGroup, list);
    toast(`ผูก ${g.resourceGroup} กับ ${customerOf(customerId).name} แล้ว เพิ่ม ${list.length} source`, undo);
    onSaved(list.map((s) => s.id));
    onClose();
  };

  const e = (i: number, k: keyof BindRow) => (tried ? problems[i]?.[k] : undefined);

  return (
    <Sheet
      title={`ผูก ${g.resourceGroup}`}
      width={640}
      onClose={onClose}
      dirty={dirty}
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-x-3 gap-y-2">
          <p className={cn('mr-auto min-w-0 flex-[1_1_220px] text-[13px] leading-5', tried && bad ? 'text-bad' : 'text-ink-2')} aria-live="polite">
            {tried && bad ? 'ยังมีช่องที่ต้องแก้ ยังไม่มีอะไรถูกบันทึก' : `เพิ่ม ${rows.length} source พร้อมกัน · alert ใหม่จาก group นี้จะผูกกับลูกค้าเอง`}
          </p>
          <Button variant="ghost" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button onClick={save} disabled={!rows.length}>
            ผูกและเพิ่ม {rows.length} source
          </Button>
        </div>
      }
    >
      <FieldGroup className="gap-5 pt-4">
        <p className="text-[13px] leading-5 text-ink-2">
          Securonix ส่ง <span className="font-mono text-foreground">{g.resourceGroup}</span> มาจาก tenant <span className="font-mono">{g.tenant}</span> · <span className="font-mono">{num(g.events24h)}</span> event ใน 24 ชม.
        </p>
        <Field label="ลูกค้า" hint={tried && !customerId ? <span className={ERR}>เลือกลูกค้า</span> : g.customerId ? 'เติมจากลูกค้าของ tenant' : 'tenant ใช้ร่วม เลือกลูกค้าเอง'}>
          <NativeSelect wrapperClassName="w-full" value={customerId} aria-invalid={tried && !customerId} onChange={(ev) => setCustomerId(ev.target.value)}>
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
        <ProductList id="src-bind-products" />
        <div className="flex flex-col gap-3">
          <h3 className="text-sm leading-[22px] font-medium">Host ที่ Securonix เห็น</h3>
          {rows.map((r, i) => (
            <fieldset key={r.key} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
              <legend className="sr-only">host แถวที่ {i + 1}</legend>
              <div className="flex items-end gap-2 sm:col-span-2">
                <div className="min-w-0 flex-1">
                  <Field label="Host" hint={e(i, 'host') && <span className={ERR}>{e(i, 'host')}</span>}>
                    <Input className="font-mono" value={r.host} aria-invalid={!!e(i, 'host')} spellCheck={false} onChange={(ev) => edit(r.key, { host: ev.target.value })} />
                  </Field>
                </div>
                <Button variant="ghost" size="icon" className="mb-0 text-muted-foreground pointer-coarse:size-11" aria-label={`ไม่เพิ่ม ${r.host || `แถวที่ ${i + 1}`}`} onClick={() => setRows((list) => list.filter((x) => x.key !== r.key))}>
                  <Trash2 />
                </Button>
              </div>
              <Field label="IP (ถ้ามี)" hint={e(i, 'ip') && <span className={ERR}>{e(i, 'ip')}</span>}>
                <Input className="font-mono" value={r.ip} aria-invalid={!!e(i, 'ip')} onChange={(ev) => edit(r.key, { ip: ev.target.value })} />
              </Field>
              <Field label="OS หรือแพลตฟอร์ม" hint={e(i, 'platform') && <span className={ERR}>{e(i, 'platform')}</span>}>
                <Input value={r.platform} aria-invalid={!!e(i, 'platform')} onChange={(ev) => edit(r.key, { platform: ev.target.value })} />
              </Field>
              <Field label="ประเภท" hint={e(i, 'category') && <span className={ERR}>{e(i, 'category')}</span>}>
                <NativeSelect wrapperClassName="w-full" value={r.category} aria-invalid={!!e(i, 'category')} onChange={(ev) => edit(r.key, { category: ev.target.value as SourceCategory })}>
                  <option value="" disabled>
                    เลือกประเภท
                  </option>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {SOURCE_CATEGORY_LABEL[c]}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Log Source name" hint={e(i, 'product') && <span className={ERR}>{e(i, 'product')}</span>}>
                <Input list="src-bind-products" value={r.product} aria-invalid={!!e(i, 'product')} onChange={(ev) => edit(r.key, { product: ev.target.value })} />
              </Field>
            </fieldset>
          ))}
          {!rows.length && <p className="text-[13px] text-bad">ต้องมีอย่างน้อย 1 host ถ้าไม่ใช่ของลูกค้า ปิดแล้วเลือก ไม่ใช่ของลูกค้า</p>}
        </div>
        <p className="text-xs leading-[18px] text-muted-foreground">เกณฑ์หยุดส่งใช้ค่าเริ่มต้น แก้ทีละ source ได้ภายหลัง · ถ้าเครื่องในห้องควบคุมส่งเป็นรอบ ตั้งเกณฑ์ของมันเองหลังผูก</p>
      </FieldGroup>
    </Sheet>
  );
}
