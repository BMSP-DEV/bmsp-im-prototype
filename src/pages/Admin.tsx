import { adminAttention } from '../admin';
import { useNow, useRoute } from '../lib';
import { PageBar } from '../shell';
import { useStore } from '../store';
import { Tabs } from '../ui';
import { AlertsTab } from './admin/Alerts';
import { ConnectionsTab } from './admin/Connections';
import { KeysTab } from './admin/Keys';
import { LogTab } from './admin/Log';
import { Overview } from './admin/Overview';
import { Ctx, useGo } from './admin/shared';

/* Admin Console: overview first, everything else one tab away; a row opens its detail in a sheet, except team alerts,
   whose events-by-channels table opens a cell beside it. Addresses, after #/admin:
   /                                 ภาพรวม
   /connections[/<id>[/secret]]      a connection; /secret opens the replace field
   /alerts[/<eventId>/<channelId>]   team alerts; one cell's conditions with the card preview
   /alerts/channel/<id|new>[/webhook]
   /keys[/new | /<id>[/edit]]        keys for other systems; /edit opens the settings form
   /log[/<targetId>]                 the change log, optionally for one thing */

const TABS = ['overview', 'connections', 'alerts', 'keys', 'log'] as const;
type Tab = (typeof TABS)[number];

export function AdminPage() {
  const { can, connections, notifyChannels, notifyRoutes, apiClients } = useStore();
  const canManage = can('admin', 'manage');
  const route = useRoute();
  const base = route[0] ?? 'admin';
  const now = useNow(15_000);
  const tab: Tab = TABS.find((t) => t !== 'overview' && t === route[1]) ?? 'overview';
  const rest = route.slice(2);
  const attention = adminAttention({ connections, notifyChannels, notifyRoutes, apiClients }, now);
  const count = (kind: string) => attention.filter((a) => a.kind === kind).length || undefined;

  return (
    <Ctx.Provider value={{ base, canManage }}>
      <PageBar title="Admin Console" />
      <Body tab={tab} rest={rest} counts={{ overview: attention.length || undefined, connections: count('connection'), alerts: count('channel'), keys: count('key') }} />
    </Ctx.Provider>
  );
}

function Body({ tab, rest, counts }: { tab: Tab; rest: string[]; counts: Partial<Record<Tab, number>> }) {
  const go = useGo();
  return (
    <>
      <Tabs
        className="flex-none"
        listClassName="overflow-x-auto px-4 max-md:px-3"
        panelId="admin-panel"
        value={tab}
        onChange={(t) => go(t === 'overview' ? '' : `/${t}`)}
        tabs={[
          /* The same number as the sidebar. */
          { id: 'overview', label: 'ภาพรวม', count: counts.overview },
          { id: 'connections', label: 'การเชื่อมต่อ', count: counts.connections },
          { id: 'alerts', label: 'แจ้งทีม', count: counts.alerts },
          { id: 'keys', label: 'กุญแจระบบอื่น', count: counts.keys },
          { id: 'log', label: 'บันทึก' },
        ]}
      />
      <div id="admin-panel" role="tabpanel" aria-labelledby={`admin-panel-tab-${tab}`} className="page">
        {tab === 'overview' && <Overview />}
        {tab === 'connections' && <ConnectionsTab pick={rest[0]} focus={rest[1]} />}
        {tab === 'alerts' && <AlertsTab route={rest} />}
        {tab === 'keys' && <KeysTab route={rest} />}
        {tab === 'log' && <LogTab target={rest[0]} />}
      </div>
    </>
  );
}
