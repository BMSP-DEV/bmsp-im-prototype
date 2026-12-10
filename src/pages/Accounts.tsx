import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { accountsToHandle } from '../accounts';
import { navigate, replaceRoute, useMemory, useNow, useRoute } from '../lib';
import { PageBar } from '../shell';
import { useStore } from '../store';
import { Tabs } from '../ui';
import { LogTab } from './accounts/Log';
import { PeopleTab } from './accounts/People';
import { RolesTab } from './accounts/Roles';

/* บัญชีและสิทธิ์: people, roles and the sign-in log, one tab each. Signing in itself is Keycloak's; this page is the
   admin side IM2 keeps (it calls Keycloak's admin API for invites, locks, 2FA and sessions). Addresses:
   #/accounts, #/accounts/<accountId> (that person selected), #/accounts/roles, #/accounts/log, #/accounts/log/<accountId>. */

const TABS = ['people', 'roles', 'log'] as const;
type Tab = (typeof TABS)[number];

export function AccountsPage() {
  const { can, accounts } = useStore();
  const route = useRoute();
  const now = useNow(5000);
  const tab: Tab = TABS.find((t) => t !== 'people' && t === route[1]) ?? 'people';
  const [invite, setInvite] = useState(false);
  const [roleId, setRoleId] = useMemory<string | null>('accounts:role', null);
  const canEdit = can('accounts', 'edit');
  const go = (t: Tab) => replaceRoute(t === 'people' ? '/accounts' : `/accounts/${t}`);

  return (
    <>
      <PageBar
        title="บัญชีและสิทธิ์"
      >
        {canEdit && (
          <Button
            aria-label="เชิญผู้ใช้"
            title="เชิญผู้ใช้"
            className="max-sm:w-9 max-sm:px-0 pointer-coarse:min-h-11 max-sm:pointer-coarse:w-11"
            onClick={() => {
              go('people');
              setInvite(true);
            }}
          >
            <UserPlus />
            <span className="max-sm:hidden">เชิญผู้ใช้</span>
          </Button>
        )}
      </PageBar>

      <Tabs
        className="flex-none"
        listClassName="overflow-x-auto px-4"
        panelId="accounts-panel"
        value={tab}
        onChange={go}
        tabs={[
          /* The same number as the sidebar: locked accounts and expired invites. */
          { id: 'people', label: 'ผู้ใช้', count: accountsToHandle(accounts, now) || undefined },
          { id: 'roles', label: 'บทบาท' },
          { id: 'log', label: 'บันทึกการเข้าสู่ระบบ' },
        ]}
      />

      <div id="accounts-panel" role="tabpanel" aria-labelledby={`accounts-panel-tab-${tab}`} className="page">
        {tab === 'people' && (
          <PeopleTab
            pick={route[1]}
            canEdit={canEdit}
            invite={invite}
            setInvite={setInvite}
            onShowLog={(id) => navigate(`/accounts/log/${id}`)}
            onShowRole={(id) => {
              setRoleId(id);
              go('roles');
            }}
          />
        )}
        {tab === 'roles' && <RolesTab roleId={roleId} setRoleId={setRoleId} />}
        {tab === 'log' && <LogTab person={route[2]} />}
      </div>
    </>
  );
}
