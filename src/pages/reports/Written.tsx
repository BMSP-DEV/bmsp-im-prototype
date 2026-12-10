import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ICON_SM } from '../../ui';
import type { ReportAdviceItem, ReportIntelItem } from '../../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';

/* The written sections are typed into the page itself, on the paper, so the analyst sees the document the customer
   will read while writing it. The draft lives until it is saved or dropped, even if another edition is opened in
   between, because losing half a page of writing to a stray click is how notes end up in a text file instead. */

export type Kind = 'advice' | 'intel';

type Item = Record<string, string>;
const FIELDS: Record<Kind, { key: string; label: string; labelEn: string; lines: number; hint?: string }[]> = {
  advice: [
    { key: 'title', label: 'หัวข้อ', labelEn: 'Topic', lines: 1 },
    { key: 'detail', label: 'สิ่งที่พบ', labelEn: 'What was seen', lines: 2 },
    { key: 'advice', label: 'คำแนะนำ', labelEn: 'Recommendation', lines: 2 },
  ],
  intel: [
    { key: 'finding', label: 'สิ่งที่พบ', labelEn: 'Finding', lines: 2 },
    { key: 'status', label: 'การดำเนินการ', labelEn: 'Action taken', lines: 1 },
  ],
};
const BLANK: Record<Kind, Item> = { advice: { title: '', detail: '', advice: '' }, intel: { finding: '', status: '' } };

/* Kept outside React: an unsaved draft survives opening another edition and coming back. */
const drafts = new Map<string, Item[]>();
export const dropDraft = (key: string) => drafts.delete(key);
export const hasDraft = (key: string) => drafts.has(key);

const PAPER_FIELD =
  'w-full rounded-[4px] border border-[color:var(--line-2)] bg-[var(--surface)] px-2.5 py-1.5 text-[12.5px] leading-[19px] text-[color:var(--text)] outline-none placeholder:text-[color:var(--text-3)] focus:border-[color:var(--text)] focus:ring-2 focus:ring-[color:var(--text)]/25';

export function Written({
  kind,
  draftKey,
  items,
  previous,
  language,
  onSave,
  onClose,
}: {
  kind: Kind;
  draftKey: string;
  items: (ReportAdviceItem | ReportIntelItem)[];
  /* The previous edition's recommendations, when there are any to start from. */
  previous: ReportAdviceItem[] | null;
  language: 'th' | 'en';
  onSave: (items: Item[]) => void;
  onClose: () => void;
}) {
  const [list, setList] = useState<Item[]>(() => drafts.get(draftKey) ?? (items.length ? (items as unknown as Item[]).map((x) => ({ ...x })) : [{ ...BLANK[kind] }]));
  const fields = FIELDS[kind];

  const put = (next: Item[]) => {
    setList(next);
    drafts.set(draftKey, next);
  };
  const set = (i: number, key: string, value: string) => put(list.map((x, j) => (i === j ? { ...x, [key]: value } : x)));
  const filled = list.filter((x) => fields.some((f) => (x[f.key] ?? '').trim()));
  const en = language === 'en';

  return (
    <section className={cn('mt-4 border-t pt-4', 'border-[color:var(--line-2)]')} aria-label={en ? 'Write this section' : 'เขียนส่วนนี้'}>
      <header className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h3 className="text-[12.5px] leading-5 font-semibold text-[color:var(--text)]">{en ? 'Write this section' : 'เขียนส่วนนี้'}</h3>
        <p className="min-w-0 flex-1 text-[11px] leading-4 text-[color:var(--text-3)]">
          {en ? 'Only what you write here goes to the customer. Nothing is filled in for you.' : 'เฉพาะข้อความที่เขียนที่นี่จะไปถึงลูกค้า ระบบไม่เติมข้อความแทน'}
        </p>
        {previous && previous.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            className="border-[color:var(--line-2)] bg-transparent text-[color:var(--text)] hover:bg-[var(--surface-2)] hover:text-[color:var(--text)] pointer-coarse:min-h-11"
            onClick={() => put(previous.map((x) => ({ ...x }) as unknown as Item))}
          >
            {en ? 'Start from the last issue' : 'เริ่มจากฉบับก่อน'}
          </Button>
        )}
      </header>

      <ol className="flex flex-col gap-4">
        {list.map((x, i) => (
          <li key={i} className="flex gap-3">
            <span className="w-5 flex-none pt-2 font-mono text-[12px] text-[color:var(--text-3)]">{i + 1}.</span>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              {fields.map((f, fi) => (
                <label key={f.key} className="flex flex-col gap-1">
                  <span className="text-[10.5px] leading-4 text-[color:var(--text-3)]">{en ? f.labelEn : f.label}</span>
                  {f.lines > 1 ? (
                    <textarea
                      autoFocus={i === 0 && fi === 0}
                      className={cn(PAPER_FIELD, 'resize-y')}
                      rows={f.lines}
                      value={x[f.key] ?? ''}
                      onChange={(ev) => set(i, f.key, ev.target.value)}
                    />
                  ) : (
                    <input
                      autoFocus={i === 0 && fi === 0}
                      className={PAPER_FIELD}
                      value={x[f.key] ?? ''}
                      onChange={(ev) => set(i, f.key, ev.target.value)}
                    />
                  )}
                </label>
              ))}
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`${en ? 'Remove item' : 'ลบข้อ'} ${i + 1}`}
              className="mt-5 flex-none text-[color:var(--text-3)] hover:bg-[var(--surface-2)] hover:text-[color:var(--text)] pointer-coarse:size-11"
              onClick={() => put(list.length > 1 ? list.filter((_, j) => j !== i) : [{ ...BLANK[kind] }])}
            >
              <Trash2 {...ICON_SM} />
            </Button>
          </li>
        ))}
      </ol>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          className="border-[color:var(--line-2)] bg-transparent text-[color:var(--text)] hover:bg-[var(--surface-2)] hover:text-[color:var(--text)] pointer-coarse:min-h-11"
          onClick={() => put([...list, { ...BLANK[kind] }])}
        >
          <Plus {...ICON_SM} />
          {en ? 'Add an item' : 'เพิ่มข้อ'}
        </Button>
        <span className="mr-auto font-mono text-[11px] text-[color:var(--text-3)]">
          {filled.length} {en ? 'items' : 'ข้อ'}
        </span>
        <Button
          variant="ghost"
          size="sm"
          className="text-[color:var(--text-2)] hover:bg-[var(--surface-2)] hover:text-[color:var(--text)] pointer-coarse:min-h-11"
          onClick={() => {
            dropDraft(draftKey);
            onClose();
          }}
        >
          {en ? 'Cancel' : 'ยกเลิก'}
        </Button>
        <Button
          size="sm"
          className="bg-[var(--text)] text-[var(--surface)] hover:bg-[var(--text)]/90 pointer-coarse:min-h-11"
          disabled={!filled.length}
          onClick={() => {
            dropDraft(draftKey);
            onSave(filled.map((x) => Object.fromEntries(fields.map((f) => [f.key, (x[f.key] ?? '').trim()]))));
          }}
        >
          {en ? 'Save' : 'บันทึก'}
        </Button>
      </div>
    </section>
  );
}
