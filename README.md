# IM2 Prototype

A prototype for reworking the UX/UI of the incident and ticket management system used by a SOC team that serves many customers.
All data is mock data held in browser memory, and it resets on reload.

## How to run

```bash
npm install
npm run dev
```

Open http://localhost:5173. The account button at the bottom of the left sidebar has Switch user (prototype), which shows the app with each person's permissions (for example Admin, the custom role ผู้ตรวจสอบ, someone who sees only some customers, or a customer), and switches between light and dark mode. The prototype has no sign-in page because the real system uses Keycloak's.

Earlier versions of the code are kept in `archive/v1/src` to `archive/v4/src` and are not built.

## Code and components

React 19, TypeScript, Vite 5, Tailwind CSS v4 and shadcn/ui (new-york style on Radix)

| Location | Contents |
| --- | --- |
| `src/components/ui` | Base components from shadcn/ui such as Button, Input, InputGroup, Tabs, Toggle, ToggleGroup, RadioGroup, Card, Table, Empty, Field, Item, Progress, Alert, Avatar, Badge, Dialog, Sheet, DropdownMenu, Command, Sidebar, Sonner. Edit them like our own code. All of them have been flattened and have no shadows. |
| `src/ui.tsx` | IM2 components built on shadcn, such as Pill, SevTag, Tile (customer code box), Person, SlaCell, TenantStrip, EmptyState, Sheet, Modal, Tabs, Segmented, Field, MultiMenu. Pages import from here. |
| `src/shell.tsx` | Left sidebar, customer picker, account menu and the page bar (PageBar) |
| `src/accounts.ts` | Mock accounts, roles and notifications. The 14 areas with the permission levels No access, View, Edit, Manage, and the sentence saying what each level can do. Which page uses which area's permission (`PAGE_RESOURCE`), account state (`accountState`), the needs-attention count (`accountsToHandle`) shared by the menu and the page, the sign-in log, and the rule for who a notification reaches (`noticeReaches`) |
| `src/Bell.tsx` | The notification bell on the page bar |
| `src/sends.ts` | Mock email sends and mail senders. The rule that decides whether a send succeeds or fails and why (`judge`), used both when sending and when saying whether a problem is fixed yet, plus the wording for status, cause and recipient lines |
| `src/policies.ts` | Auto Incident Policy rules and the policy names each customer's SIEM sends (mock). Wording for the 3 things the system does and the mail modes, the outcome of one name at one customer (`outcomeOf`), and the check for duplicate or similarly spelled names (`policyProblem`) |
| `src/flows.ts` | Event intake pipelines (Cyware webhook and Securonix pull), hourly counts, alerts the system could not process on its own, pipeline health, and the needs-attention count (`flowToHandle`) shared by the menu and the page (mock) |
| `src/admin.ts` | Admin Console data (mock). External service connections with check results and state (`connectionState`), Teams channels and team mailboxes with the alert routes saying which topic goes to which channel (`routesFor`), API keys for other systems and what each key can do (`API_SCOPES`, `apiClientState`), IM2's own health (`systemAt`), the admin change log, and each person's Securonix token (`tokenState`). Every secret is write-only: only who set it, when, and when it expires are stored. |
| `src/mail.tsx` | Preview of the email as the customer receives it (`MailPreview`), used on the incident page and in the Outbox |
| `src/index.css` | CSS entry point. Maps shadcn colors to IM2 tokens, e.g. `primary` is the text color, `accent` is the hover background, `brand` is blue. |
| `src/styles.css` | Tokens and per-page layout, loaded into the `app` layer |

The layer order is Tailwind's reset, `app`, components, utilities. So to restyle a shadcn component, put Tailwind classes on the component itself. `styles.css` is for page layout only.

A consequence of this order: rules in `styles.css` cannot beat Tailwind classes. If an element already has `flex`, hiding it with `display:none` in `styles.css` has no effect. Use `max-md:hidden` or `in-[.has-case]:hidden` on the element instead.

Tables use shadcn's `Table`; pass `containerClassName` to set the scroll box. Table headers are always sticky. Page sections use `<Card variant="pane">`, which has no border, radius or background of its own; the dividing lines come from the layout (`border-r` `border-t` etc.). A plain `<Card>` is an 8px-radius card for items in a list or self-contained blocks. Both can use `CardHeader` `CardTitle` `CardAction`. Shadows exist only on floating layers such as menus, tooltips and dialogs.

Add a component with `npx shadcn@latest add <name>`, then check that `cn` is imported from `@/components/lib/utils`.

## Information architecture

| Page | Jobs it supports | Pattern |
| --- | --- | --- |
| Queue | Working through incidents during a shift: review, decide, move to the next one | 2 panes: a queue sorted by urgency (view tabs led by counts, plus customer and severity filters) and the incident details |
| Incidents | Search, reporting, Export, bulk edits | 4 summary figures and an incident table with filters and column selection |
| Incident page | Reading and handling an incident full screen | AI or SOP summary and SLA times at the top; the left frame holds the Indicators, Incident details, Entities and Raw log tabs; the right frame holds the Timeline and Conversation. On narrow screens they merge into one frame. |
| SLA & KPI | Overview and at-risk customers | Summary figures, a customer table, MTTD and MTTR charts |
| Customers | Per-customer settings | Departments, SLA and incident delivery on one page, showing which template the customer gets. A department is a recipient group and can go on the To, CC or BCC line. Incident delivery has the mail sender and the Review before sending switch. |
| Templates | Managing report and email templates in one place | A large area on the left: output preview, a precedence strip showing which template the customer gets, and in-place template editing. On the right, the template list, searchable and filterable by usage or customer. Each item shows its rules and every customer that gets it. |
| Violations | Triaging violations from Securonix and AlienVault: Ack or open an incident | 2 panes like the Queue: a card queue that groups repeated events (tabs To triage, High risk, Unactioned 8 h+, Acked, Incident opened, All) and group details with a 24-hour timeline |
| Outbox | Handling email that has not reached the customer, and looking back at email already sent | 2 columns. The left is Needs attention, ordered Failed to send (cards grouped by what needs fixing, with one button to resend the whole group), Awaiting review (read the full email, then send or don't send, one at a time) and Result unknown. The right is the log of email sent or decided, by day, searchable and filterable by customer. |
| Reports | Reviewing and sending customers' daily and monthly reports; setting up report plans per customer | A strip of editions that need attention at the top, then 3 columns: the plan outline showing the state of each section in this edition, the A4 document exactly as the customer will receive it, where the SOC observations are written on the page, and the pre-send check with its checks, recipients, files and a primary button that changes with the status. Sent editions open from All plans. |
| Mail senders | Setting up SMTP and Microsoft 365, fixing broken senders | List and details. A broken sender has a banner with the cause and the number of stuck emails. Enter a new secret and resend the stuck email on the same page. |
| Log sources | Watching whether customers' devices still send logs to Securonix, maintaining the source list and viewing daily log volume | 2 panes with count-led tabs. Needs attention is a card queue (Offline, Never received, Unbound resource groups) with details whose primary button changes with the state. Customers is a customer list sorted worst first plus a customer board (the day's figures, a 30-day chart, an hourly source map). Add one device at a time, or paste several rows and check every row before saving. |
| Flow status | Watching the pipeline that turns SIEM events into incidents and clearing what is stuck | A strip of health chips for every pipeline, then a work queue like the Violations page (Needs attention, All pipelines, Handled). A pipeline shows the server response, how far it has read, and a 24-hour table of where events ended up; Enter new key and Run now. A stuck alert can be retried, opened as an incident, or let go with a reason (Let go…). |
| Auto Incident Policy | Setting which policy at which customer opens an incident, aggregates, or is ignored, and whether email is sent immediately or reviewed before sending | One table grouped by customer, each row reads as a sentence. Tabs by what the system does, plus a tab of names not set yet. Add one name or several, checking every row before saving. |
| IoC | Values sent by Isolate | Table with filters |
| Users & roles | Invite, suspend, unlock, reset 2FA, sign out, set each person's role and customer access, create roles, and view the sign-in log | 3 tabs. **Users** is a table grouped into Needs attention, SOC team and Customer, with a right panel for the selected person: a state banner with a single primary button for that state, role, customer access, devices and recent log. **Roles** is the role list with a per-area description of what the role can and cannot do. Built-in roles can be duplicated but not edited. **Sign-in log** is by day, filterable by kind, person, or email with no account. |
| My account | See your own permissions and which customers you see, choose which notifications go to the bell or email, and (SOC team) set your own Securonix token | One page with 3 sections, Profile, Notifications, and Password and devices, plus Securonix token for the SOC team. Password and devices links to the Keycloak account page. |
| Admin Console | Looking after what IM2 connects to outside: external service connections, team alerts via Teams and email, API keys issued to other systems, and IM2's own status | 5 tabs. **Overview** is the Needs attention list, one row per broken thing, saying what it affects, with a single fix button that opens right where the fix is needed. Below the list are Machines, Job queues, Database and Version. **Connections** and **API keys** are tables that open details in a sheet. **Team alerts** is a topic-by-channel table; the switch in a cell sends to all customers, and clicking a cell edits its conditions next to a card preview. **Log** is every admin change. |

Shortcuts: `J` `K` move between incidents, `A` Assign to me, `S` Send to customer, `/` or `Ctrl K` search incidents, IPs, hashes, customers and commands. Single-letter shortcuts can be turned off from the account menu.

## Design system

Reeve (Dribbble) is the reference for layout and interaction, and the app shell is adapted from the shadcn/ui Mail example. Names, content and imagery are IM2's own.

| Topic | Approach |
| --- | --- |
| App shell | Left sidebar: customer picker at the top, a search field, the menu in 4 groups (Work, Monitoring, Customer delivery, Settings) with incident counts, menu items without a page yet shown dimmed, and the account at the bottom. It collapses to icons. Screens narrower than 1600px start collapsed. On mobile it is a sheet that slides in from the left. Every page has a 52px top bar, the same height as the sidebar header, with the sidebar toggle, the page title or breadcrumb, a count, page tools and the clock. |
| Panes and cards | The workspace is one continuous surface split into panes that sit flush, divided by 1px lines like the shadcn Mail example. No gaps or rounded frames around panes. The 8px radius is for cards only, e.g. incidents in the queue, templates in a list and summary cards. |
| Background colors | Dark by default, switchable to light. Background, text, line and primary button values come from the Keycloak login theme (`bmsp-im-infra/keycloak/themes/soc`). |
| Semantic colors | Blue for the selected item and links. Red, orange, yellow and green are reserved for status, so the brand red of the sign-in page is not used as an accent. |
| Status labels | Soft background with a colored dot, except Critical, which is solid red |
| Fonts | Noto Sans Thai for text, JetBrains Mono for times, IDs, IPs and hashes |
| Signature | The SLA bar that shrinks with the time left, on queue cards and in tables |
| Highlight of each page | Incidents: the SLA runway. Incident page: the countdown dial and the event wave. SLA & KPI: the 24-hour incident volume map. Violations: the 24-hour timeline of the same policy at that customer. Outbox: cards that group failed emails by what needs fixing, say whether it is fixed yet, and resend the whole group with one button. Auto Incident Policy: rows that read as a sentence saying what the system does for this policy at this customer. Flow status: the 24-hour table of where each event ended up. Log sources: the hourly source map on deep blue that shows at a glance which device stopped sending and since when. Reports: the customer document reviewed section by section before sending, with a SIEM alerts by policy table where every row adds up. |
| Motion | Corporate style, no bounce. Only things that represent real time move linearly, and everything can be turned off with prefers-reduced-motion. |
| Fit to screen | From 1440×900 up, every page fits the screen and the page itself does not scroll. Only long lists scroll inside their box, e.g. the queue, the incident table, tab content. Below 1024×700 and on mobile, the page scrolls normally. |
| Many customers | The SLA runway and the 24-hour incident volume map have at most 6 rows. The 5 customers most at risk or with the most incidents get their own row; the rest are merged into the last row. Click a customer code on the runway to show only that customer. |
| Scrollbar | Always visible so you know a list continues. 12px hit area, 6px thumb, contrast of at least 3:1, blue while dragging. Menus and narrow areas use a thin 8px version. |
| Incident table | Scrolls on both axes in one area. The horizontal scrollbar always sits at the bottom of the screen. The header and the incident column are sticky. |
| Wrong-customer guard | The customer code box stands out wherever data leaves the SOC |
| Primary button | Exactly one, changing with the incident stage: Assign to me, Send to customer, Close incident, Reopen |

## Template selection

| Topic | Rule |
| --- | --- |
| Storage | Report and email templates live in one library and can be reused for any customer |
| Selection | The more specific rule wins: Customer › Partner › Log source › Default. A rule that names two things beats a rule that names one. |
| When sending an incident | The system picks one and gives the reason. It can be changed for that send only, and the template used is recorded. The email preview shows the sender, recipients, subject, body and attachments as the customer receives them. Click Edit to adjust the text for that send only. The system keeps the text actually sent with that send. |

## Agreed SLA rules

| Topic | Rule |
| --- | --- |
| Counting | MTTD runs from Detect to the email being sent. MTTR runs from the email being sent to the incident being closed. |
| Waiting for customer | MTTR is paused and is not counted as near breach |
| Reopen | Counting resumes from the time it was closed; the time the incident was closed is not counted. If it was closed before being sent to the customer, MTTD resumes. |
| Moving the status back | Existing times are not reset. MTTD keeps the value from the first send, and MTTR keeps running. |

## Requirements and screens

| No. | Topic | Where | Status this round |
| --- | --- | --- | --- |
| 1 | Send to several departments (Branch, Group) | Incidents > Send to customer, Customers > Departments and recipients | Done |
| 2 | Incident report by log source and Partner | Templates > Report, Incidents > Send to customer | Done. Rules by customer, Partner and Log source; templates can be created and edited. |
| 3 | Email sending set up in one place | Templates, Customers > Incident delivery | Done |
| 4 | Default and custom email templates | Templates > Email | Done. Default fills in the table from the report template automatically. |
| 5 | Incident shows and stores every field | Incidents > Incident details | Done |
| 6 | Standard and custom reports | Reports | Done. Every plan uses the same section library (standard), and each customer chooses, orders and turns off sections, and sets format, language, recipients and due time (custom). |
| 7 | Auto Incident Policy and suppress | Auto Incident Policy | Done. Auto Incident Policy, Suppression Rules and Aggregate Rules merged into one rule per policy name. |
| 8 | Comments with csv, excel and image attachments, and a log of them | Incidents > Conversation, Timeline | Done |
| 9 | Send as a PDF encrypted per customer | Incidents > Send to customer, Customers > Incident delivery | Simulated |
| 10 | Custom roles | Users & roles > Roles | Done. Created from a copy; set the level per area and see right away what it allows. Built-in roles cannot be edited. |
| 11 | SLA per customer, MTTD and MTTR | Customers > SLA, Incidents > SLA times, SLA & KPI page | Done |
| 12 | Default and custom dashboards per user | SLA & KPI > Customize view, Incidents > Columns | Done |
| 13 | Export every field | Incidents > Export, incident page > More actions | Done. Produces a real CSV file. |
| 14 | IM2 profile and Securonix token | My account > Securonix token, incident page > Close incident dialog | Done. SOC team members set, test and delete their own token. Closing on Securonix uses the token of the person closing; if they have none or it has expired, the option is off and says why. See it as กร ว., whose token has expired. |
| 15 | Middle Parse Logs | Incidents > Raw log, Entities | Partial |
| 16 | Reopen and moving the status back | incident page > status steps, Reopen button | Done |
| 17 | Sync data button | incident page > Sync, Incident details tab | Simulated |
| 18 | Generate and encrypt PDF button | incident page > PDF failed badge next to the status, More actions | Simulated. See incident Web shell upload attempt. |
| 19 | SOP instead of AI | incident page > Summary | Done. See incident Multiple failed logins. |
| 20 | RBAC | Users & roles, menu, every page | Done. The menu, page guards, search and customer access follow the role. Every page shows only the buttons the role's Edit or Manage level allows, and the same goes for shortcuts. View level sees every value but cannot change anything, and the page bar says View only. The store re-checks permission on every action, as the server will. |
| 21 | Session timeout | Keycloak, Users & roles > Devices | Uses Keycloak's. Admins can sign a user out of one device or all devices. |
| 22 | Advanced filter from the DB | Incidents > Filters > Advanced filters | Done |
| 23 | Flow Status | Flow status, incident page > status steps | Partial. Event intake pipeline status and stuck alerts are on the Flow status page. The Action settings page is next round. |
| 24 | Admin Console dashboard | Admin Console | Done. Overview of what needs attention with fix buttons, system status, connections, team alerts, API keys and the change log. Every secret is write-only. |
| 25 | Add and Import Incident | Incidents > Add incident | Adding works for real; import is simulated. |
| 26 | Store authentication logs | Users & roles > Sign-in log | Done. Combines Keycloak events with admin permission changes. Read-only. |
| 27 | Application version | Account button | Done |
| 28 | IoC | IoC menu | Done |
| 29 | Isolate button sends an IP or hash to IoC | incident page > Isolate, Indicators, Close incident dialog | Done |

## Requirements from the old soc-dashboard system

Items follow `soc-dashboard/docs/FEATURE-REQUIREMENTS.md`, done one round at a time by menu group.

| No. | Topic | Where | Status this round |
| --- | --- | --- | --- |
| A1 | Sign-in, 2FA, sign-up, forgotten and changed passwords | Keycloak | Not done in IM2; uses Keycloak's pages. No self sign-up; access is by invitation only. Too many failed attempts locks the account. |
| A2 | User and role management | Users & roles > Users, Roles | Done. Invite instead of setting a password for someone, suspend instead of delete, customers picked from a list, one level per area. No SHOW ACK switch, because Ack is the Edit permission of Violations. |
| A3 | Access control | menu, every page, search | Done. Hides menu items, guards pages, limits customers, and hides buttons according to each area's Edit and Manage levels. Export belongs to everyone who can see incidents, as in the old system. |
| A4 | Customers view their incidents | Switch user > วิภา จ. or วรรณา ห. | Done. Customers see only Queue, Incidents and SLA & KPI for their own company. |
| A5 | API for other systems | Admin Console > API keys | Done on the admin side. Issue a key per system, set its customers and what the key can do, limit calls per minute, rotate the key while the old key keeps working for a while, and revoke. The API itself is not in the prototype. |
| B9.1 | Notification bell | top bar on every page, My account > Notifications | Done. Reaches only people who see that customer, never notifies you of your own actions, and you choose bell or email. Sending to Teams is in the Admin Console. |
| B9.2 | Microsoft Teams messages | Admin Console > Team alerts | Done. Set which topic goes to which channel, all customers or only some, and from which severity. Preview the card before saving. A channel that fails to send shows up in Needs attention. The webhook is write-only. |
| B9.3 | Email alerts to the SOC team | Admin Console > Team alerts | Done. The team mailbox is a channel in the same table as Teams. |
| D2 | SIEM Violations: search, filter, group repeated events, flag new events, Ack, open incident, view details | Violations | Done, except Template Event Details (D2.8) and Resource Group Profiles (D2.9), which are next round |
| D3 | High Risk Violation | Violations > High risk tab | Done. It is one view of the queue, not a separate menu, and incidents can be opened from the same place. |
| D4 | Monthly Violation Report | Reports > รายงานประจำเดือน plan, Monthly top 10 section | Done as part of the monthly report: Top 10 policies, users, IPs with country and destination, and alerts by resource group with percentages. Totals come from the SIEM alerts by policy table for the same month. Months are cut by Securonix days. The country map is not done yet. |
| D5 | Alarms | Violations > AlienVault source filter | Done. Merged as one source of the queue; can be Acked and opened as incidents. Alarm-specific details such as VirusTotal results are next round. |
| D7 | Flag new violations and watch items nobody has picked up | Violations > new events banner, Unactioned 8 h+ tab, menu count | Done. Bell notifications are next round. |
| C4 | Automatic template selection | Templates > precedence strip, Incidents > Send to customer | Done since an earlier round. Uses the more-specific-rule-wins rule from Template selection instead of the old system's order. |
| C5 | To, CC, BCC recipients, Mail Groups and sender | Customers > Departments and recipients, Incidents > Send to customer | Done. A department chooses the To, CC or BCC line. Email format is validated and duplicates removed. Nothing can be sent without a recipient on the To line. The email preview shows the sender as "on behalf of". |
| C6 | SMTP Configs, Test Connection, choosing the SMTP per send | Mail senders, Customers > Incident delivery | Done. Secrets cannot be read back. Test the connection and send a test email. A sender still used by a customer cannot be deleted. Tests use saved values only. |
| C7 | Preview and send incident emails, both manual and automatic with a review step | Incidents > Send to customer, email banner on the incident page, Outbox > Awaiting review | Done. The review step moved from a Microsoft Teams card to an awaiting-review pile on the page. When a send fails, the send panel stays open with the reason. Aggregate tickets (C7.6) and Escalation emails (C7.8) are next round. |
| C9 | Regenerate a PDF that failed to generate | Outbox > PDF generation failed card, incident page | Simulated. The rest of C9 has been in Templates and incidents since an earlier round. |
| C10 | Email History | Outbox | Done. Logs every send, whether it succeeded, failed or has an unknown result. Search by incident, subject, email or sender; filter by customer. Statuses are split into a Needs attention side and a Sent side. Opening a row shows the template, recipients, mail sender, files and the server response. No pagination, Securonix number or PDF download link yet. |
| C11 | Alert Sent Log for the CAAT report | Reports > SIEM alerts by policy, User sign-in activity | Done as the SIEM alerts by policy table for the period, counted from Auto Incident Policy rule outcomes instead of reading SOAR logs. CAAT section 2.1.2 is the User sign-in activity section, filtered by the same policies. |
| E2 | Suppression Rules (Ignore) | Auto Incident Policy > Ignore | Done as one of the things a rule can do, not a separate menu. Description fields that have no effect are merged into a single note field. Excel import and export (E2.2) are replaced by pasting a list of names. No rule test page (E2.3), because every row already states its outcome. Advanced condition rules (E2.4) are not done, because the old system does not use them yet. |
| E3 | Aggregate Rules | Auto Incident Policy > Aggregate | Done. Severity is always required, and the aggregation window derived from the customer's MTTR is shown, which the old system never showed. |
| E4 | Auto Incident Policy Setting | Auto Incident Policy | Done. Suggested names come from the names that customer's SIEM sends, with statistics. Adding several names checks every row before saving, and the mail mode per rule decides whether email waits for review (E4.5). |
| E5 | Policy and Template | Auto Incident Policy > name picker | Partial. The policy list (E5.3) is the name picker on the Policy page. Template selection (E5.1) uses the Templates page rules, which do not have policy as a condition yet. Generating templates with AI (E5.2) is next round. |
| E6 | Automatic incidents from SOAR through to email | Flow status, Outbox, Customers > Incident delivery | Done on screen: the DTGO and WHA pipelines (E6.1 E6.2 E6.7), health, how far they have read, and backfill. Every failure shows on Flow status instead of being swallowed (E6.6). Preparing and sending email (E6.4), the review step (E6.5) and recovering failed email are in the Outbox. Automatic response in EDR is not done. |
| F1 | AVG EPS per customer | Log sources > Customers tab | Done. Average EPS, peak EPS with its hour, event count, GB and sources that sent that day, counted by Securonix day (07:00 to 06:59). The default is the latest completed day, compared with the 30-day average, and earlier days can be picked from the 30-day chart. Today says it is not complete yet instead of showing a figure that looks low. The day's alerts and incidents are on Incidents and SLA & KPI and in Reports. |
| F2 | Log Sources register | Log sources | Done. Status is calculated from when the latest log arrived; Online or Offline is no longer typed by hand. Add and edit one device at a time. Excel import is replaced by pasting copied rows. Duplicates are checked by customer and host. Deleting requires confirmation and offers to stop monitoring instead. Excel export is not done yet. Source status for the period is in the Log source status section of reports. |
| F3 | CAAT Device Monitor | Log sources > Needs attention, menu count, Flow status > Unbound resource group alerts | Done for every customer, not just CAAT. The stopped-sending threshold can be set system-wide and per device. A customer's group comes from the resource groups in the list instead of being hard-coded. Resource groups the SIEM sends that are not in the list show up to be bound to a customer or dismissed. The hourly Teams message is replaced by the menu count, and the bell in round 6. |
| F4 | Auto Report overview | Reports | Done. Customer-specific report builders are replaced by per-customer report plans using the same section library. The system generates the edition itself when the period ends; nobody has to fetch data every morning. Report numbers keep the old DDMM plus Buddhist-year format. The Alert to Customer + TP + FP = Alert From SIEM check is replaced by the equation of the SIEM alerts by policy table, which adds up by itself. No weekly reports yet. |
| F5 | CAAT daily report | Reports > วารี ประกันภัย > รายงานประจำวัน plan | Done. Sections (English names): Cover and document control, Log source status, Log volume (EPS and GB), SIEM alerts by policy, User sign-in activity, Cases in this period, Cases still open, Threat intelligence, and SOC observations and recommendations. Fields the system knows need no typing; the only hand-written parts are Threat intelligence and the SOC observations, which can start from the previous edition. The appendix's 30-day chart and pie chart are not done yet. |
| F6 | สส daily report | Reports > มณีรัตน์ ฮอสปิทัล > รายงานภัยคุกคามประจำวัน plan | Done: the SIEM alerts by policy, Cases in this period and Cases still open sections. The per-incident threat mapping chart (F11) is not done yet. |
| F7 | Jaspal F5 WAF Exclusive Summary | Reports > ทะเลใต้ รีเทล > Security Report · Exclusive Summary plan | Done as an English Web application firewall summary section, pulled from the F5 connection instead of pasting JSON. When the connection fails, the edition is incomplete and says why; the section can be skipped for that edition, and no figures are filled in instead. The country map is not done yet. |
| F8 | BBLAM raw alert Excel | Reports > คลังข้าว ฟู้ดส์ > บันทึก alert ดิบ plan | Done as an Excel plan sent straight away, with a cover sheet and a Grouped raw alerts sheet. Columns are those the system knows; not yet all 21 columns of the original, and the date range cannot be picked by hand yet. |
| F9 | CAAT monthly report (Word) | Reports > วารี ประกันภัย > รายงานประจำเดือน plan | Done as a monthly plan in Word format. Every figure comes from data; no more finding sample values in a template and replacing them. |
| F10 | Central Template and Central Generate | Reports > Report sections, Plan settings | Done. Sections are turned on, off and ordered per customer in the plan outline; turned-off sections are not printed. This replaces deleting headings in the Word file by searching for phrases. Top-10 Azure AD failed sign-in is not a section of its own yet. |
| F11 | Threat Mapping and EPS GB images | Reports > Log volume (EPS and GB) | The EPS chart is drawn from hourly data instead of a screenshot from Securonix. Hours with no data are gaps. The threat mapping chart is not done yet. |

## Assumptions awaiting confirmation

- When the customer replies with a comment, the status goes back to Sent to customer and the SLA resumes automatically. If it did not, the clock could stay stuck forever.
- An incident that breached SLA before being paused still shows as breached.
- There is an "SOC internal note" the customer does not see. It is not in the requirements, but it is needed once customers read the same incident.
- The Close incident dialog has an option to post a summary to the customer in the conversation. This is not in the requirements.
- The event wave on the summary card and the hourly incident volume need per-minute and per-hour data from the real system. They are mock data for now.
- Close outcomes are True Positive, False Positive, Benign.
- Encryption uses AES-256, and the 3 password rules are examples.
- The Violations, High Risk Violation and Alarms menus are merged into one queue. AlienVault alarms are one source of that queue.
- "High risk" means Critical and High severity, as the old system uses it, not a Risk Score above 80 as in the old documents.
- Unactioned items are Critical or High items not Acked and without an incident for more than 8 h. This value should be configurable.
- Repeated events of every type are grouped, not only DDoS and DoS: same customer, source, policy, threat, severity and status, no more than 1 h apart, grouped across the whole list rather than page by page.
- Ack takes an optional reason. The Ack author comes from the signed-in account. It can be undone only from the result toast.
- Opening an incident from a violation works one way only: the incident's severity is the highest in the group (Info counts as Low), the Detect time is the time of the first event, the person opening it becomes the assignee, and events can be merged into one incident only for the same customer.
- The counts on the Violations menu and tabs count groups, because one group is one decision.
- The Violations page opens with the list right away; no need to click Apply first as in the old system.
- Mail Groups become customer departments that can go on the To, CC or BCC line. The `{{group:key}}` token in recipient fields is dropped.
- The email signature moves from the SMTP Config to the closing text of the email template, so the email preview matches the real email.
- "Review before sending" is a per-customer default. Each Auto Incident Policy rule can override it with Send immediately or Review before sending.
- The review step is in the Outbox instead of a Microsoft Teams card. Teams notifications come with the notification bell round.
- Sending an awaiting-review email for an incident nobody is assigned to makes the person sending it the assignee.
- Resend uses the mail sender the customer has set now, not the sender of the failed attempt, so a fix on the Customers page takes effect immediately.
- Email the server did not respond to counts as "Result unknown", not failed. Ask the customer before sending again. Once receipt is confirmed (Confirm receipt), MTTD counts up to the time of the first send.
- The Outbox has no delete button, because this history is used to count the time of the first email sent.
- The Mail senders menu item is in the Customer delivery group, after Reports, not in Settings, because it is opened often when email won't go out. The Outbox is the first item in the group because it carries the pending-work count.
- Auto Incident Policy is an allowlist for every customer. A name with no rule, or with a rule that is off, does not open an incident but waits for triage in Violations. This differs from the old DTGO flow, which opened an incident for every event except those set to Ignore.
- One customer and one policy name can have only one rule, on or off. Names match as whole words, case-insensitive, with no contains or regex.
- Rules apply only to events that arrive after saving. They do not go back and open incidents for, or drop, what is already waiting in Violations.
- The aggregation window is the customer's MTTR at the rule's severity. The old system used the event's severity but calculated the incident SLA from the rule's Priority, so the two could disagree.
- The Policy page has only names from Securonix. AlienVault alarms do not go through rules and always wait for triage in Violations.
- Exporting incidents is a View-level action. Every role that can see incidents, customers included, can export, as in the old system, which hid only the Add and Import Incident buttons.
- Undo from a toast does not re-check permission, because it reverts what that person's own action just changed. For example, an analyst can close an incident and undo it even though Reopen requires Manage.
- Isolate and removing a value from IoC need only the IoC permission. The line in the incident timeline is written at the same time and needs no permission to edit the incident.
- Adding several names works by pasting a list; there is no Excel or CSV file import. Names repeated in the batch and header rows are skipped. Names longer than 200 characters are invalid. A name the SIEM has never sent can be entered, with a warning and the closest matching names.
- Deleting a rule requires confirmation and offers to turn it off instead. The on/off switch saves immediately and can be undone from the toast.
- A pipeline that works again but has not caught up stays in the Needs attention tab until it has read up to the present.
- Letting an alert go (Let go…) requires a reason, because there is no incident to look back at later. Retry and Open incident do not.
- Turning a disabled pipeline back on does not backfill events by itself. The period not read yet shows as hatching and "—", not 0. Run it by hand if needed.
- A webhook that does not arrive on schedule has no error to show, so the screen says plainly that the cause is not known yet.
- Entering a new key does not run the pipeline automatically. The user clicks Run now to read back over the stuck period, so the result of the run is seen separately from saving the key. The key cannot be read back, like a mail sender secret.
- The hourly figures on the Flow status page and the stuck alerts are mock data. The real system must store the outcome of every event per hour per pipeline.
- A source's status is calculated only from when its latest log arrived. Offline means no logs for longer than the Offline after threshold. Gaps means it is sending but went quiet for longer than the threshold within the last 24 h. The default threshold is 2 h, configurable from 1 to 720 h, and can be undone. Devices that send in batches, such as a HIS that sends once a night, have their own threshold, which does not follow the default.
- Mark as told removes a source from the Needs attention count but still shows it as Offline, because it is still a blind spot, and moves it to the uncounted group "Customer told, waiting for logs". The notification clears itself when logs return, and only the latest one is kept.
- Sources that sent on a past day count only devices that are monitored now and were in the list before that day ended. Past changes between monitored and not monitored are not stored. GB is estimated from each source's average event size.
- Binding a resource group to a customer (Bind to customer…) adds the hosts Securonix sees as the customer's sources, from the tenant, and counts them as sending from when they were first seen. Alerts stuck before binding stay in Flow status to be opened as incidents or let go; new alerts bind to the customer automatically. Dismissing a group requires a reason.
- Pasting several rows works one customer at a time. Columns are host, IP, platform, type, Log source name, resource group, separated by tabs. A host that already exists is an update. One invalid row blocks saving the whole batch. A Log source name never used before can be entered with a warning, because templates match on this name.
- Deleting a source cannot be undone and deletes its history too, so it requires confirmation and offers to stop monitoring instead. Mark as told, Stop monitoring, Bind to customer, Dismiss and changing the Offline after threshold can be undone from the toast.
- Hourly log volume on the Log sources page is mock data. The real system needs the event count per hour per source from Securonix.
- Reports are plans per customer, and every plan uses the same section library. The system generates the edition itself when the period ends. Daily is the Securonix day, 07:00 to 06:59. Monthly starts on the 1st at 07:00.
- Edition status is calculated from data, not stored. Incomplete means a data source for some section failed or there are no recipients. To write means the SOC observations and recommendations, a required section, have not been written yet. Threat intelligence is optional; if empty it is left out of the document.
- Overdue is counted from the end of the period plus the plan's due hours (1 to 720). The วารี daily plan's due time is 3 hours, i.e. 10:00.
- Skipping a section in this edition affects that edition only and still leaves a page in the document saying what is missing and why. Moving, turning off or adding sections edits the plan and affects every edition from then on. The SOC observations section cannot be skipped.
- Send report and Resend require confirmation because they cannot be recalled. A failed send is not retried automatically. A send-straight-away plan sends by itself only when the edition is generated and passes every check; an edition fixed and made ready later needs someone to click Send report.
- The SIEM alerts by policy table is counted from Auto Incident Policy rule outcomes. Rules take effect after saving, and every Ignore rule in the sample data was saved today, so the Not opened by rule column for completed periods is 0.
- Incidents in a period earlier than the Incidents page's sample data are calculated from the alerts that went into incidents (an open-incident rule gives 1 incident per alert, an aggregate rule gives 1 incident per aggregation window). They appear in the report but cannot be opened as incidents. The monthly report prints counts by severity and by policy, not every incident.
- A sent edition is regenerated from current data every time it is opened. The real system must keep the file actually sent.
- Report sends do not appear in the Outbox yet, and downloads do not produce a real file yet.
- The F5 connection is fixed in Admin Console > Connections. WAF data, the Top 10 users and IPs, and daily alerts are mock data.
- Keycloak provides the sign-in page, 2FA codes, first-time 2FA setup, accepting invitations, forgotten and reset passwords, locking after password guessing, session idle and max times, the password policy, and each person's password, 2FA and devices pages. IM2 does not draw these pages. After signing out, the prototype shows a short placeholder page; the real system redirects to Keycloak's logout.
- IM2 drives Keycloak through the admin API. Invite creates the user and sends the "execute actions" email to set a password and OTP. Resend invite sends that email again. Canceling an invitation deletes a user who has never signed in. Suspend disables the user and logs out every session. Reactivate enables the user. Unlock clears the password-guessing lock. Reset 2FA deletes the OTP so Keycloak asks for a new one at the next sign-in.
- Roles (a level per area) and customer access are IM2 data, tied to the Keycloak user id.
- The levels are No access, View, Edit, Manage; a higher level includes the lower ones. "Admin" is not a special name; it is any role that can manage Users & roles. At least 1 person who can manage it must always remain. Customer roles can reach only Incidents (Edit at most) and SLA & KPI (View). Customers do not see Violations or Reports yet.
- A customer account must name at least 1 customer; there is no "empty means all". A SOC account can see All customers (including ones added later) or Specific customers.
- Changing a role or customers takes effect on that person's next click, without signing them out. Suspend replaces delete, so names stay in existing incidents and logs.
- The Needs attention count on the menu counts only locked accounts and expired invitations. Not signed in for more than 90 days is shown in the table but not counted.
- The sign-in log combines Keycloak login events and admin events with IM2's role and customer changes. Guessed emails with no account come from LOGIN_ERROR with the name typed. Password last changed and the 2FA setup date are read from credential creation dates; last sign-in, IP and device come from Keycloak events and sessions.
- Values shown from the Keycloak realm are invitation link 72 hours, lockout 15 minutes and idle timeout 60 minutes, and can be changed only in Keycloak. Locked-account notifications need a Keycloak event listener or periodic polling of lock status.
- Reset 2FA must record how identity was verified. Reset 2FA and sign-out cannot be undone, so they require confirmation first.
- Notifications reach only people who see that customer and never notify you of your own actions. Opening the bell does not mark items as read; clicking an item does. Sending to Teams is in the Admin Console.
- The Keycloak account page address `https://sso.im2.example/realms/im2/account` is a placeholder.
- Every secret (service passwords, tokens, Teams webhooks and API keys) is write-only. IM2 stores only who set it, when, and when it expires. An API key is shown once when issued; after that only the start of the key is visible.
- IM2 checks connections itself every 15 minutes and keeps the latest 20 results. Expiring soon means 30 days or less left. Turning a connection off requires a reason and can be undone; connections that are off do not count as problems.
- The count on the Admin Console menu counts connections that are failing or expiring soon, team alert channels whose latest send failed, API keys that are expired, expiring soon or not called for more than 90 days, hosts that do not respond or use more than 80% of resources, and queues with jobs waiting more than 2 minutes.
- Team alerts send to a Teams channel or a team mailbox, separate from each person's bell. One cell in the table is one topic to one channel. The switch sends to all customers and saves immediately, with Undo. Customer- or severity-specific conditions are edited in the side panel. A channel receives an alert once even when several conditions match. After a failed send, IM2 retries in the alert queue until it succeeds.
- An API key's expiry belongs to the grant, not the key itself, so renewing does not require the other system to change keys. Rotating keeps the old key working for 0 to 168 hours, and it can be stopped early. Revoking requires a reason and cannot be undone. For a key not called for more than 90 days, Still in use can be clicked, showing when that system last called, and the warning returns after another 90 quiet days.
- The Admin Console log records every admin change, including undos, and never stores secret values. Each person's Securonix token is personal, so it is not in this log. The ผู้ตรวจสอบ role sees the Admin Console as view only.
- Host, queue and database status and connection check results are mock data. The real system must read them from IM2's monitoring and real service calls.
