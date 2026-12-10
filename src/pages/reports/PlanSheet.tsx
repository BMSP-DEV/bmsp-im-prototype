import { useState } from 'react';
import { plural } from '../../lib';
import {
  REPORT_CADENCE_LABEL,
  REPORT_FORMAT_LABEL,
  REPORT_LANGUAGE_LABEL,
  REPORT_SEND_MODE_LABEL,
  SECTION_CATALOGUE,
  SECTION_ORDER,
  normalizeSections,
  planEmails,
  sectionAllowed,
} from '../../reports';
import { useStore } from '../../store';
import { Field, Segmented, Sheet, Toggle } from '../../ui';
import type { Customer, ReportCadence, ReportFormat, ReportLanguage, ReportPlan, ReportSendMode } from '../../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { NOTE } from '../flow/parts';

/* The plan behind the edition: what it is called, how often it goes out, as what file, to whom, and by when. Every
   change here lands on every future edition, so the sheet says so and the toast can take it back. The sections
   themselves are ordered and switched in the outline, where the analyst can see what each one holds. */

const MAX_DUE = 720;

/* readOnly shows an existing plan to someone who may not change it: every value in place, nothing to save. */
export function PlanSheet({
  plan,
  customerId,
  readOnly = false,
  onClose,
  onSaved,
}: {
  plan: ReportPlan | null;
  customerId?: string;
  readOnly?: boolean;
  onClose: () => void;
  onSaved: (plan: ReportPlan) => void;
}) {
  const { customers, reportPlans, saveReportPlan, toast } = useStore();
  const [cid, setCid] = useState(plan?.customerId ?? customerId ?? customers[0]?.id ?? '');
  const customer = customers.find((c) => c.id === cid) as Customer | undefined;
  const [name, setName] = useState(plan?.name ?? 'รายงานประจำวัน');
  const [cadence, setCadence] = useState<ReportCadence>(plan?.cadence ?? 'daily');
  const [format, setFormat] = useState<ReportFormat>(plan?.format ?? 'pdf');
  const [language, setLanguage] = useState<ReportLanguage>(plan?.language ?? 'th');
  const [depts, setDepts] = useState<string[]>(plan?.departmentIds ?? []);
  const [sendMode, setSendMode] = useState<ReportSendMode>(plan?.sendMode ?? 'review');
  const [due, setDue] = useState(String(plan?.dueHours ?? 3));
  const [active, setActive] = useState(plan?.active ?? true);
  const [touched, setTouched] = useState(false);

  const dueH = Number(due);
  const dueBad = !/^\d+$/.test(due.trim()) || dueH < 1 || dueH > MAX_DUE;
  const nameBad = !name.trim();
  const clash = reportPlans.some((p) => p.id !== plan?.id && p.customerId === cid && p.name.trim() === name.trim());

  /* Which sections this cadence and format can print, so a change of format never silently empties the document. */
  const slots = normalizeSections(plan ? plan.sections : SECTION_ORDER.map((id) => ({ id, on: true })));
  const printing = slots.filter((s) => s.on && sectionAllowed(s.id, cadence, format));
  const dropped = slots.filter((s) => s.on && !sectionAllowed(s.id, cadence, format));
  const changed = Boolean(
    plan &&
      (name !== plan.name || cadence !== plan.cadence || format !== plan.format || language !== plan.language || sendMode !== plan.sendMode || Number(due) !== plan.dueHours || active !== plan.active || depts.join() !== plan.departmentIds.join()),
  );

  const save = () => {
    setTouched(true);
    if (nameBad || dueBad || clash || !customer) return;
    const next: ReportPlan = {
      id: plan?.id ?? `rp-${cid}-${Date.now().toString(36)}`,
      customerId: cid,
      name: name.trim(),
      cadence,
      format,
      language,
      sections: plan ? plan.sections : SECTION_ORDER.filter((id) => sectionAllowed(id, cadence, format)).map((id) => ({ id, on: true })),
      departmentIds: depts,
      sendMode,
      dueHours: dueH,
      active,
      updatedAt: Date.now(),
      updatedBy: '',
    };
    const undo = saveReportPlan(next);
    toast(plan ? `Saved plan ${next.name} for ${customer.name}. Applies to all future editions.` : `Added plan ${next.name} for ${customer.name}.`, undo);
    onSaved(next);
    onClose();
  };

  /* planEmails reads only the chosen departments, so the list updates while the boxes are ticked. */
  const emails = customer ? planEmails({ departmentIds: depts } as ReportPlan, customer) : [];

  return (
    <Sheet
      title={readOnly ? 'Report plan' : plan ? 'Plan settings' : 'Add report plan'}
      onClose={onClose}
      dirty={!readOnly && (plan ? changed : Boolean(name.trim()))}
      footer={
        !readOnly && (
        <div className="flex w-full items-center gap-2">
          <p className={cn(NOTE, 'min-w-0 flex-1')}>{plan ? 'Applies to all future editions. Sent editions do not change.' : 'The first edition is built when the current period ends.'}</p>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={Boolean(plan) && !changed}>
            {plan ? 'Save plan' : 'Add plan'}
          </Button>
        </div>
        )
      }
    >
      {/* A disabled fieldset turns every control inside it off at once, values still shown. */}
      <fieldset disabled={readOnly} className="contents">
      {!plan && (
        <Field label="Customer">
          <NativeSelect value={cid} className="w-full" onChange={(ev) => setCid(ev.target.value)} wrapperClassName="w-full">
            {customers.map((c) => (
              <NativeSelectOption key={c.id} value={c.id}>
                {c.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      )}

      <Field label="Report name" hint={touched && nameBad ? 'Enter a report name.' : clash ? `${customer?.name} already has a plan with this name.` : 'Shown on the cover and at the start of the file name.'}>
        <Input value={name} aria-invalid={(touched && nameBad) || clash} onChange={(ev) => setName(ev.target.value)} />
      </Field>

      <div className="grid grid-cols-2 gap-4">
        <Field label="Frequency">
          <Segmented label="Report frequency" value={cadence} onChange={setCadence} disabled={readOnly} options={(['daily', 'monthly'] as const).map((id) => ({ id, label: REPORT_CADENCE_LABEL[id] }))} />
        </Field>
        <Field label="Document language">
          <Segmented label="Document language" value={language} onChange={setLanguage} disabled={readOnly} options={(['th', 'en'] as const).map((id) => ({ id, label: REPORT_LANGUAGE_LABEL[id] }))} />
        </Field>
      </div>

      <Field
        label="File format"
        hint={
          dropped.length
            ? `This format has no ${dropped.map((s) => SECTION_CATALOGUE[s.id].labelEn).join(', ')}, so ${plural(printing.length, 'section')} remain.`
            : `Prints the ${plural(printing.length, 'section')} turned on in the plan.`
        }
      >
        <Segmented label="File format" value={format} onChange={setFormat} disabled={readOnly} options={(['pdf', 'docx', 'xlsx'] as const).map((id) => ({ id, label: REPORT_FORMAT_LABEL[id] }))} />
      </Field>

      <Field label="Recipients" hint={emails.length ? plural(emails.length, 'address', 'addresses') : 'No recipients, so editions cannot be sent.'}>
        <div className="flex flex-col">
          {customer?.departments.map((d) => {
            const on = depts.includes(d.id);
            return (
              <label key={d.id} className="flex items-start gap-3 border-b py-2 last:border-b-0 pointer-coarse:min-h-11">
                <Checkbox className="mt-0.5" checked={on} onCheckedChange={() => setDepts(on ? depts.filter((x) => x !== d.id) : [...depts, d.id])} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] leading-5">{d.name}</span>
                  <span className="block font-mono text-xs leading-[18px] break-all text-muted-foreground">{d.contacts.map((c) => c.email).join(', ') || 'No email yet'}</span>
                </span>
              </label>
            );
          })}
          {!customer?.departments.length && <p className={NOTE}>This customer has no departments yet. Add them on the Customers page.</p>}
        </div>
      </Field>

      <Field label="Delivery" hint={sendMode === 'auto' ? 'Editions that pass every check are sent as soon as they are built.' : 'Waits for someone to review and send.'}>
        <Segmented label="Delivery" value={sendMode} onChange={setSendMode} disabled={readOnly} options={(['review', 'auto'] as const).map((id) => ({ id, label: id === 'review' ? 'Review before sending' : 'Send immediately' }))} />
      </Field>

      <Field
        label="Due (h after the period ends)"
        hint={touched && dueBad ? `Enter whole hours from 1 to ${MAX_DUE}.` : `${REPORT_SEND_MODE_LABEL[sendMode]} · Marked overdue after this time.`}
      >
        <Input className="w-28 font-mono" inputMode="numeric" value={due} aria-invalid={touched && dueBad} onChange={(ev) => setDue(ev.target.value)} />
      </Field>

      <Field label="Plan active" hint={active ? 'Builds a new edition each time a period ends.' : 'No new editions are built. Existing ones stay.'}>
        <Toggle checked={active} onChange={setActive} disabled={readOnly} label="Plan active" />
      </Field>
      </fieldset>
    </Sheet>
  );
}
