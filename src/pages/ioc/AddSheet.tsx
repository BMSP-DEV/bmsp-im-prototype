import { useState } from 'react';
import { fmtDateTime, plural } from '../../lib';
import { useStore } from '../../store';
import { Field, Sheet } from '../../ui';
import type { IocType } from '../../types';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { detect, duplicateOf, hashKind, IOC_TYPES, normalize, problem, refang, TYPE_HINT, TYPE_LABEL } from './model';

const AUTO = 'auto';

/* IM-13: one value typed in by hand. The type follows the value until the analyst picks one. */
export function AddSheet({ onClose, onAdded }: { onClose: () => void; onAdded: (id: string) => void }) {
  const { iocs, myCustomers, visible, me, addIocs, removeIoc, toast } = useStore();
  const [raw, setRaw] = useState('');
  const [picked, setPicked] = useState<IocType | typeof AUTO>(AUTO);
  const [customerId, setCustomerId] = useState(myCustomers.length === 1 ? myCustomers[0].id : '');
  const [incidentId, setIncidentId] = useState('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);

  const guessed = detect(raw);
  const type: IocType | null = picked === AUTO ? guessed : picked;
  const value = type ? normalize(type, raw) : refang(raw);
  const site = customerId || null;
  const valueProblem = !raw.trim() ? 'Enter a value.' : !type ? 'IM2 can’t tell the type of this value. Choose one.' : problem(type, raw);
  const twin = type && !valueProblem ? duplicateOf(iocs, type, value, site) : undefined;
  const incidents = visible.filter((i) => !site || i.customerId === site);
  const linked = incidentId.trim() ? visible.find((i) => i.id.toLowerCase() === incidentId.trim().toLowerCase()) : undefined;
  const incidentProblem = incidentId.trim() && !linked ? 'No incident with this number in your access.' : linked && site && linked.customerId !== site ? 'This incident belongs to another Site.' : null;
  const blocked = Boolean(valueProblem || twin || incidentProblem);

  const save = () => {
    setTried(true);
    if (blocked || !type) return;
    const id = `ioc-${Date.now()}`;
    const item = { id, type, value, customerId: site ?? linked?.customerId ?? null, incidentId: linked?.id ?? null, by: me.name, at: Date.now(), channel: 'manual' as const, note: note.trim() || undefined };
    addIocs([item], linked ? `Added ${value.slice(0, 24)} to IoC by hand` : undefined);
    toast(`Added ${value.length > 28 ? `${value.slice(0, 28)}…` : value} to IoC.`, () => removeIoc(item));
    onAdded(id);
    onClose();
  };

  const kind = type === 'Hash' ? hashKind(value) : null;
  const shownProblem = tried || (raw.trim() && picked !== AUTO) ? valueProblem : raw.trim() && guessed === null ? valueProblem : null;

  return (
    <Sheet
      title="Add IoC"
      width={520}
      onClose={onClose}
      dirty={Boolean(raw.trim() || note.trim())}
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-x-3 gap-y-2">
          <p className="mr-auto min-w-0 flex-[1_1_200px] text-[13px] leading-5 text-ink-2">Recorded as received now, by you, added by hand.</p>
          <Button variant="outline" className="pointer-coarse:min-h-11" onClick={onClose}>
            Cancel
          </Button>
          <Button className="pointer-coarse:min-h-11" disabled={(tried && blocked) || Boolean(twin)} onClick={save}>
            Add IoC
          </Button>
        </div>
      }
    >
      <form
        className="pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <FieldGroup className="gap-5">
          <Field
            label="Value"
            hint={
              shownProblem ? (
                <span className="text-bad">{shownProblem}</span>
              ) : twin ? (
                <span className="text-bad">
                  Already in IoC{twin.customerId === null ? ' for every Site' : ''}, received {fmtDateTime(twin.at)}.{' '}
                  <a className="text-brand underline-offset-4 hover:underline" href={`#/ioc/${twin.id}`} onClick={onClose}>
                    Open it
                  </a>
                </span>
              ) : type ? (
                <>
                  {picked === AUTO ? 'Detected' : 'Type'}: {TYPE_LABEL[type]}
                  {kind ? ` · ${kind}` : ''}
                  {value !== raw.trim() ? (
                    <>
                      {' '}
                      · saved as <span className="font-mono break-all">{value}</span>
                    </>
                  ) : null}
                </>
              ) : (
                'Paste a value. Defanged values like hxxp:// or example[.]com are fine.'
              )
            }
          >
            <Input
              autoFocus
              className="font-mono pointer-coarse:min-h-11"
              placeholder="e.g. 203.0.113.7"
              value={raw}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={Boolean(shownProblem || twin) || undefined}
              onChange={(e) => setRaw(e.target.value)}
            />
          </Field>
          <Field label="Type" hint={type ? TYPE_HINT[type] : `Supported: ${IOC_TYPES.map((t) => TYPE_LABEL[t]).join(', ')}.`}>
            <NativeSelect wrapperClassName="w-full" className="pointer-coarse:min-h-11" value={picked} onChange={(e) => setPicked(e.target.value as IocType | typeof AUTO)}>
              <option value={AUTO}>Detect from value{guessed ? ` (${TYPE_LABEL[guessed]})` : ''}</option>
              {IOC_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABEL[t]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Site" hint={site ? 'Matches and impact are tracked at this Site first.' : 'Kept for every Site, e.g. a value from a threat advisory.'}>
            <NativeSelect wrapperClassName="w-full" className="pointer-coarse:min-h-11" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              <option value="">Every Site</option>
              {myCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Incident (optional)" hint={incidentProblem ? <span className="text-bad">{incidentProblem}</span> : linked ? <span className="text-ink-2">{linked.title}</span> : `${plural(incidents.length, 'incident')} to pick from. The incident's history records the add.`}>
            <Input
              list="ioc-add-incidents"
              className="font-mono pointer-coarse:min-h-11"
              placeholder="e.g. INC-26-04806"
              value={incidentId}
              autoComplete="off"
              aria-invalid={Boolean(incidentProblem) || undefined}
              onChange={(e) => setIncidentId(e.target.value)}
            />
          </Field>
          <datalist id="ioc-add-incidents">
            {incidents.slice(0, 60).map((i) => (
              <option key={i.id} value={i.id}>
                {i.title}
              </option>
            ))}
          </datalist>
          <Field label="Note (optional)">
            <Textarea rows={3} placeholder="Where it came from, e.g. an advisory or a customer report" value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </FieldGroup>
      </form>
    </Sheet>
  );
}
