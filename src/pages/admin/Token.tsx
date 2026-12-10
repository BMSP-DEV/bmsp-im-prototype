import { useState } from 'react';
import { KeyRound, RotateCw, Trash2 } from 'lucide-react';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { daysLeft, securonixUser, TOKEN_STATE_LABEL, TOKEN_STATE_TONE, tokenState } from '../../admin';
import { fmtDate, useNow } from '../../lib';
import { useStore } from '../../store';
import { ICON_SM, Pill } from '../../ui';
import { ago, Banner, Fact, fmtWhen, NOTE, SecretForm } from './shared';

/* Token Securonix on บัญชีของฉัน, overview first: one line says whether closing on Securonix works for you, and the one
   thing to do about it; the facts and the other actions follow. Acts on the signed-in person only. */
export function SecuronixTokenSection() {
  const { myToken, account, connections, saveMyToken, removeMyToken, testMyToken, toast } = useStore();
  const now = useNow(30_000);
  const state = tokenState(myToken, now);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const user = securonixUser(account.email);
  const siemOff = !!connections.find((c) => c.kind === 'securonix')?.disabled;

  const test = () => {
    const done = testMyToken();
    if (done.ok) {
      setError(null);
      toast(done.text);
    } else setError(done.text);
  };
  const remove = () => {
    const done = removeMyToken();
    if (!done.ok) return setError(done.text);
    setError(null);
    toast(done.text, done.undo);
  };
  const replace = () => {
    setOpen(true);
    setError(null);
  };

  const replaceButton = !open && (
    <Button onClick={replace} className="pointer-coarse:min-h-11" data-token-primary>
      <KeyRound {...ICON_SM} />
      {state === 'none' ? 'ใส่ Token' : 'ใส่ Token ใหม่'}
    </Button>
  );
  const untested = myToken && !myToken.lastCheck && state === 'ok';

  return (
    <section className="border-b px-6 py-5 max-md:px-4" aria-labelledby="me-securonix-title" data-token-section>
      <h2 id="me-securonix-title" className="text-base leading-6 font-medium">
        Token Securonix
      </h2>
      <p className="mt-0.5 text-[13px] leading-5 text-ink-2">
        IM2 ใช้ Token นี้ปิดเคสบน Securonix ในชื่อของคุณ (<span className="font-mono">{user}</span>) ไม่ใช้บัญชีกลาง Token ที่บันทึกแล้วไม่แสดงอีก เปลี่ยนได้อย่างเดียว
      </p>

      <div className="mt-3 grid gap-3">
        {state === 'expired' && myToken ? (
          <Banner tone="red" title={`Token หมดอายุเมื่อ ${fmtDate(myToken.expiresAt)} (${ago(myToken.expiresAt, now)})`} action={replaceButton}>
            ปิดเคสบน Securonix ไม่ได้จนกว่าจะใส่ Token ใหม่ ปิดเคสใน IM2 ยังทำได้ตามปกติ
          </Banner>
        ) : state === 'expiring' && myToken ? (
          <Banner tone="amber" title={`Token หมดอายุในอีก ${daysLeft(myToken.expiresAt, now)} วัน (${fmtDate(myToken.expiresAt)})`} action={replaceButton}>
            สร้าง Token ใหม่ใน Securonix แล้วใส่ที่นี่ก่อนหมด จะได้ไม่มีช่วงที่ปิดเคสบน Securonix ไม่ได้
          </Banner>
        ) : state === 'none' ? (
          <Banner tone="gray" title="ยังไม่มี Token" action={replaceButton}>
            ระหว่างนี้ปิดเคสบน Securonix ไม่ได้ ปิดใน IM2 ได้ตามปกติ
          </Banner>
        ) : (
          untested && (
            <Banner
              tone="blue"
              title="บันทึก Token แล้ว ยังไม่ได้ทดสอบ"
              action={
                <Button onClick={test} className="pointer-coarse:min-h-11" data-token-test>
                  <RotateCw {...ICON_SM} />
                  ทดสอบตอนนี้
                </Button>
              }
            >
              ทดสอบเพื่อยืนยันว่า Securonix รับ Token นี้
            </Banner>
          )
        )}
        {siemOff && <p className="text-[13px] leading-5 text-warn">การเชื่อมต่อ Securonix ปิดอยู่ที่ Admin Console ปิดเคสบน Securonix ไม่ได้ทั้งทีมจนกว่าผู้ดูแลจะเปิด</p>}

        {myToken && (
          <dl className="grid grid-cols-3 gap-x-6 gap-y-3 max-sm:grid-cols-2" data-token-facts>
            <Fact label="สถานะ">
              <Pill tone={TOKEN_STATE_TONE[state]}>{TOKEN_STATE_LABEL[state]}</Pill>
            </Fact>
            <Fact label="ตั้งเมื่อ" mono>
              {fmtDate(myToken.setAt)}
            </Fact>
            <Fact label="หมดอายุ">
              <span className={cn('font-mono', state === 'expired' && 'text-bad', state === 'expiring' && 'text-warn')}>{fmtDate(myToken.expiresAt)}</span>
              {state === 'ok' && <span className="text-muted-foreground"> · อีก {daysLeft(myToken.expiresAt, now)} วัน</span>}
            </Fact>
            <Fact label="ทดสอบล่าสุด">
              {myToken.lastCheck ? (
                <span className={cn(!myToken.lastCheck.ok && 'text-bad')}>
                  {myToken.lastCheck.ok ? 'ผ่าน' : 'ไม่ผ่าน'} · <span className="font-mono">{fmtWhen(myToken.lastCheck.at, now)}</span>
                </span>
              ) : (
                <span className="text-muted-foreground">ยังไม่เคยทดสอบ</span>
              )}
            </Fact>
            <Fact label="ใช้ปิดเคสล่าสุด">{myToken.lastUsedAt ? <span className="font-mono">{ago(myToken.lastUsedAt, now)}</span> : <span className="text-muted-foreground">ยังไม่เคยใช้</span>}</Fact>
            {myToken.lastCheck && (
              <div className="col-span-3 max-sm:col-span-2">
                <Fact label="Securonix ตอบ">
                  <span className={cn('font-mono text-xs', !myToken.lastCheck.ok && 'text-bad')}>{myToken.lastCheck.text}</span>
                </Fact>
              </div>
            )}
          </dl>
        )}

        {error && (
          <p className="text-[13px] leading-5 text-bad" role="alert" data-token-error>
            {error}
          </p>
        )}

        {open ? (
          <SecretForm
            id="my-securonix-token"
            label="Token"
            expiry="required"
            defaultDays={365}
            submit="บันทึก Token"
            note="สร้างที่ Securonix › โปรไฟล์ของคุณ › API Token แล้ววางที่นี่ บันทึกแล้ว IM2 ไม่แสดงอีก"
            onCancel={() => setOpen(false)}
            onSubmit={(value, expiresAt) => {
              const done = saveMyToken(value, expiresAt as number);
              if (done.ok) {
                toast(done.text);
                setOpen(false);
                setError(null);
              }
              return done;
            }}
          />
        ) : (
          myToken && (
            <div className="flex flex-wrap gap-2">
              {!untested && (
                <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={test} data-token-test>
                  <RotateCw />
                  ทดสอบ
                </Button>
              )}
              {state === 'ok' && (
                <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={replace}>
                  <KeyRound />
                  เปลี่ยน Token
                </Button>
              )}
              <Button variant="ghost" size="sm" className="text-ink-2 pointer-coarse:min-h-11" onClick={remove} data-token-remove>
                <Trash2 />
                ลบ Token
              </Button>
            </div>
          )
        )}
        <p className={NOTE}>Token เป็นของคุณคนเดียว ผู้ดูแลไม่เห็นและไม่ได้ตั้งแทน ลูกค้าไม่เห็นส่วนนี้</p>
      </div>
    </section>
  );
}
