---
name: IM2
description: "Incident and ticket management system for a SOC team that serves many customers"
colors:
  signal-blue: "#7db3ff"
  signal-blue-light: "#1d5fd1"
  signal-blue-wash: "rgba(125, 179, 255, 0.14)"
  signal-blue-wash-light: "#e6eefb"
  midnight-navy: "#141c30"
  summary-blue: "#8fc0ff"
  ink-ground: "#0b0d14"
  ink-surface: "#141821"
  ink-surface-hover: "#191e29"
  ink-raised: "#1f2531"
  ink-line: "rgba(238, 240, 245, 0.12)"
  ink-line-strong: "rgba(238, 240, 245, 0.28)"
  frost-text: "#eef0f5"
  mist-text: "#a3a9b8"
  slate-text: "#8a92a5"
  paper-ground: "#f5f7fa"
  paper-surface: "#ffffff"
  paper-surface-hover: "#f9fafc"
  paper-raised: "#eceff4"
  paper-line: "rgba(17, 24, 39, 0.12)"
  paper-line-strong: "rgba(17, 24, 39, 0.28)"
  graphite-text: "#111827"
  pewter-text: "#4b5565"
  slate-text-light: "#5f6879"
  ok-green: "#4cc38a"
  ok-green-light: "#127434"
  warn-amber: "#f5a524"
  warn-amber-light: "#b45309"
  bad-red: "#f87171"
  bad-red-light: "#c81e1e"
  high-orange: "#fb923c"
  high-orange-light: "#c2410c"
  info-cyan: "#67d4ee"
  info-cyan-light: "#0e7490"
  critical-fill: "#dc2f37"
  critical-fill-light: "#c81e1e"
typography:
  display:
    fontFamily: "Noto Sans Thai, system-ui, sans-serif"
    fontSize: "40px"
    fontWeight: 300
    lineHeight: "44px"
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Noto Sans Thai, system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 400
    lineHeight: "40px"
  title:
    fontFamily: "Noto Sans Thai, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: "28px"
  card-title:
    fontFamily: "Noto Sans Thai, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: "24px"
  body:
    fontFamily: "Noto Sans Thai, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "22px"
    fontFeature: "tnum"
  body-dense:
    fontFamily: "Noto Sans Thai, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "20px"
    fontFeature: "tnum"
  label:
    fontFamily: "Noto Sans Thai, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: "18px"
  mono:
    fontFamily: "JetBrains Mono, Noto Sans Thai, ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "20px"
  mono-label:
    fontFamily: "JetBrains Mono, Noto Sans Thai, ui-monospace, monospace"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: "16px"
  clock:
    fontFamily: "JetBrains Mono, Noto Sans Thai, ui-monospace, monospace"
    fontSize: "20px"
    fontWeight: 500
    lineHeight: "28px"
rounded:
  hairline: "2px"
  item: "4px"
  control: "6px"
  tile: "8px"
  card: "8px"
  dialog: "12px"
  pane: "0px"
  full: "999px"
spacing:
  xs: "4px"
  tight: "6px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.frost-text}"
    textColor: "{colors.ink-ground}"
    rounded: "{rounded.control}"
    height: "36px"
    padding: "0 16px"
  button-primary-light:
    backgroundColor: "{colors.graphite-text}"
    textColor: "{colors.paper-surface}"
    rounded: "{rounded.control}"
    height: "36px"
    padding: "0 16px"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.frost-text}"
    rounded: "{rounded.control}"
    height: "36px"
    padding: "0 16px"
  button-outline-hover:
    backgroundColor: "{colors.ink-raised}"
  button-link:
    textColor: "{colors.signal-blue}"
  button-claim:
    backgroundColor: "transparent"
    textColor: "{colors.signal-blue}"
    rounded: "{rounded.control}"
    height: "24px"
    padding: "0 8px"
  input:
    backgroundColor: "transparent"
    textColor: "{colors.frost-text}"
    rounded: "{rounded.control}"
    height: "36px"
    padding: "4px 12px"
  pill:
    backgroundColor: "transparent"
    textColor: "{colors.frost-text}"
    typography: "{typography.label}"
    height: "20px"
    padding: "0"
  pane:
    backgroundColor: "{colors.ink-surface}"
    rounded: "{rounded.pane}"
    padding: "16px"
  card:
    backgroundColor: "{colors.ink-surface}"
    rounded: "{rounded.card}"
    padding: "12px"
  summary-card:
    backgroundColor: "{colors.midnight-navy}"
    textColor: "{colors.frost-text}"
    rounded: "{rounded.card}"
    padding: "18px 20px"
  nav-item:
    textColor: "{colors.mist-text}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    height: "32px"
    padding: "0 8px"
  nav-item-active:
    backgroundColor: "{colors.frost-text}"
    textColor: "{colors.ink-ground}"
    rounded: "{rounded.control}"
    height: "32px"
  table-header:
    backgroundColor: "{colors.ink-surface}"
    textColor: "{colors.slate-text}"
    typography: "{typography.label}"
    height: "38px"
    padding: "0 10px"
  table-row:
    typography: "{typography.body-dense}"
    height: "48px"
    padding: "0 10px"
  page-bar:
    typography: "{typography.title}"
    height: "52px"
    padding: "0 16px 0 12px"
---

# Design System: IM2

## Overview

**Creative North Star: "The Dispatch Desk"**

IM2 is a dispatch desk that is open 24 hours a day. Incidents come in and line up by the SLA time left, every piece of work names its customer, and everything that leaves the desk is checked first to make sure it reaches the right customer. So the screen is calm and precise: dense with data but easy to read. Most text is 12 to 14px, figures are tabular, and areas are separated by thin lines and surface tones, not boxes inside boxes.

The system has two equal themes: dark, the default, and light. Both use the same set of color roles (`html[data-theme]` swaps the CSS custom property values); only the values differ. The desk has to work equally well on the day shift and the night shift.

There are only a few wow moments, and each one has a job: the Midnight Navy summary card on the incident page with its countdown dial, and the 24-hour incident volume map on the SLA page. Everything else is a plain tool. This is not a cluttered SIEM dashboard, not hacker neon, and not marketing gradients.

Motion is Corporate, with no bounce. The main easing is `cubic-bezier(0.2, 0.8, 0.2, 1)`: hover 150ms, state changes 200ms, page and incident changes 220 to 320ms, and the summary card, incidents overview and incident volume map enter in 420ms. The only things that move linearly are things that represent real time, such as the SLA bar that shrinks every second. A pulse is used only for incidents that have already breached SLA, and `prefers-reduced-motion` cuts everything to 1ms.

**Key Characteristics:**
- Two equal themes, dark by default.
- One blue (Signal Blue) for things you can click. The selected item is a solid fill in the page's inverse color in both themes. Red, orange, yellow and green are reserved for status.
- Flat throughout. Surfaces are separated by tone and 1px lines; only layers floating above the page have shadows.
- Every figure is tabular. IDs, times, IPs and hashes use mono.
- Time is the main visual language. A queue card states the time left as a sentence on its first line, and tables have a bar in the SLA cell that shrinks with the time left.

## Colors

The background is a cool blue-gray, one blue is the voice of selection, and status colors are kept for meaning only. Neutral, text and primary button values come from the Keycloak login theme (`bmsp-im-infra/keycloak/themes/soc`).

### Primary
- **Signal Blue** (`signal-blue` in the dark theme, `signal-blue-light` in the light theme; `--accent`, Tailwind `brand`): links and the focus ring. It is not used to show selection. Its wash (`signal-blue-wash`, `--accent-wash`) is used for info message boxes, customer messages in the timeline, and the flash on a newly arrived row. Text on solid Signal Blue uses `--accent-ink`.

### Secondary
- **Midnight Navy** (`midnight-navy`; `--summary`): the summary card background only. It is a radial gradient from deep blue in the top-right corner to near black (`--hero`), with the same value in both themes. Text on it is Frost, and time figures and the dial use **Summary Blue** (`summary-blue`).

### Status
- **Ok Green** (`ok-green`, `ok-green-light`): on track, closed, Sync succeeded
- **Warn Amber** (`warn-amber`, `warn-amber-light`): near SLA breach, Medium severity, missing data
- **Bad Red** (`bad-red`, `bad-red-light`): SLA breached, failed, delete
- **High Orange** (`high-orange`, `high-orange-light`): High severity
- **Info Cyan** (`info-cyan`, `info-cyan-light`): states in progress
- **Critical Fill** (`critical-fill`, `critical-fill-light`): the solid fill of the SLA-breached incident count on the menu. Text on it is white.

Every status color has a matching wash (`--ok-wash`, `--warn-wash`, `--bad-wash`, `--orange-wash`, `--info-wash`) for icons in a colored frame. Status and severity labels have no background; the color is only in the leading dot. Severity dots use the Severity set (`--sev-critical`, `--sev-high`, `--sev-medium`, `--sev-low`), the same set as the charts. The incidents overview does not use this set, because color there means SLA status only.

### Neutral
- **Ink Ground / Paper Ground** (`ink-ground`, `paper-ground`; `--bg`): page and left sidebar background
- **Ink Surface / Paper Surface** (`ink-surface`, `paper-surface`; `--surface`): cards, tables, menus, dialogs
- **Ink Surface Hover / Paper Surface Hover** (`ink-surface-hover`, `paper-surface-hover`; `--surface-2`): the hovered row
- **Ink Raised / Paper Raised** (`ink-raised`, `paper-raised`; `--raised`, shadcn `accent` and `secondary`): hover background of ghost and outline buttons, tab counts
- **Ink Line / Paper Line** (`ink-line`, `paper-line`; `--line`): dividers and card borders
- **Ink Line Strong / Paper Line Strong** (`ink-line-strong`, `paper-line-strong`; `--line-2`): input and outline button borders
- **Frost Text / Graphite Text** (`frost-text`, `graphite-text`; `--text`): primary text, and the fill of the primary button, the active menu item and everything selected, in both themes (`--picked`, Tailwind `picked`)
- **Mist Text / Pewter Text** (`mist-text`, `pewter-text`; `--text-2`): secondary text and unselected menu items
- **Slate Text** (`slate-text`, `slate-text-light`; `--text-3`): table headers, labels, helper text

### Named Rules
**The One Blue Rule.** Signal Blue means "you can click this" and nothing else. It is not decoration and not the fill of the primary button; the primary button is the page's inverse color.

**The Picked Inverse Rule.** Everything selected (queue cards, customer list items, template cards, the winning step in a flow, active chips, active filter buttons, segmented controls and the active tab's count) is a solid fill in the page's inverse color, like the primary button, in both themes. Inside it, the other theme's tokens apply (the `picked` or `pick` class with `data-state` on or active), so status dots and SLA time colors stay readable on the solid fill. The underline of the active tab is the text color. Inside a selected item, `dark:` variants follow the nearest theme, not the page's theme.

**The Reserved Status Rule.** Red, orange, yellow, green and cyan are used only for status, severity and SLA. The red of the sign-in page is not the system's accent.

**The Twin Theme Rule.** Every new color needs both a dark and a light value, and components reference colors through a CSS custom property or a Tailwind role (`bg-brand`, `text-ink-3`), never a hard-coded hex.

## Typography

**Display Font:** Noto Sans Thai (with system-ui, sans-serif)
**Body Font:** Noto Sans Thai (with system-ui, sans-serif)
**Label/Mono Font:** JetBrains Mono (with Noto Sans Thai for Thai characters inside mono values, ui-monospace)

**Character:** Noto Sans Thai reads well at small sizes and sets Thai and English cleanly on the same line. JetBrains Mono makes machine-generated values look different from human-written text at a glance.

### Hierarchy
- **Display** (300, 40px, 44px, -0.02em): the single large figure of the incidents overview card, the number of incidents that have breached or are near breaching SLA. It keeps its size when the overview is collapsed. KPI figures on the SLA page use the same 300 weight at 28px.
- **Headline** (400, 30px, 40px): the incident title on the full-screen incident page. In the incident pane of the Queue it drops to 22px with a 32px line.
- **Title** (600, 18px, 28px): the page name in the top bar
- **Card Title** (500, 16px, 24px): card headers and section headers in sheets
- **Body** (400, 14px, 22px, tabular figures): general text, menus, buttons
- **Body Dense** (400, 13px, 20px): tables, secondary text in cards
- **Label** (500, 12px, 18px): table headers, status labels, counts, form labels
- **Mono** (400, 13px, 20px): incident IDs, IPs, hashes, times
- **Mono Label** (500, 12px, 16px): customer codes on labels and chips
- **Clock** (500, 20px, 28px, mono): running SLA clocks

### Named Rules
**The Tabular Rule.** Every figure uses tabular figures (set on body). A running time must never make the layout shift.

**The Mono Means Machine Rule.** JetBrains Mono is for system-generated values: incident IDs, IPs, hashes, times and customer codes. Human-written text always uses Noto Sans Thai.

**The Light Figure Rule.** Large figures use weight 300, not bold. The size already does the emphasis.

## Layout

The app shell is the left sidebar plus the workspace. The sidebar is 240px wide when expanded and a 48px icon rail when collapsed. Screens 1600px and wider start expanded, narrower ones start collapsed, and below 768px it becomes a sheet that slides in from the left. Every page has a 52px top bar, the same height as the sidebar header, so their bottom borders join into one line across the screen.

Below the top bar, the workspace is one continuous Surface split into panes that sit flush, with no gaps or frames. A 1px Line running edge to edge is the divider: vertical lines separate columns, horizontal lines separate stacked sections, as in the shadcn Mail example. Each pane insets its content 16px from the lines, and a pane header has a bottom border when a list or table follows. Tables in a pane run flush to the left and right edges. The spacing rhythm is 4, 8, 12, 16px, plus 6px for small inline groups.

The Queue is a 440px queue, a vertical line, then a flexible incident pane. In the queue, incidents are cards 8px apart. The incident pane is the incident header, a horizontal line, then two columns split by a single vertical line running through both rows: the summary card over the details tabs on the left, and one activity frame with the SLA, Timeline and Conversation tabs running the full height on the right. The incident pane uses container queries. Below 860px it becomes one column and the Sync, Add to IoC and Contain buttons become icon only. From 860 to 1099px it stays two columns with the summary card collapsed, so the details tabs start right under it. The card also collapses on a laptop-size window (at least 1024px wide, at most 1800 by 1050px), and on a window that fits the case without scrolling the head, tab cards and table rows scale with the height. On mobile the columns stack and the vertical line becomes a horizontal one. Tables have 38px headers and 48px rows.

On touch screens (`pointer: coarse`), every button, tab, input and menu item is at least 44px tall. Inline links extend their hit area around them instead of growing.

**The Fit-the-Window Rule.** At 1024×700 and up, the page does not scroll. Long parts scroll inside their own frame (the queue, tables, tab content) and always show a scrollbar to signal that the list continues.

**The Divided-Pane Rule.** Page sections are divided by lines, not by gaps and rounded frames. A pane (`<Card variant="pane">`) has no border, radius or background of its own. Rounded frames belong only to cards, things that can be lifted out of a list or self-contained blocks, such as incidents in the queue, templates in a list and the summary card. Never wrap a whole pane in a card.

## Elevation & Depth

The system is flat throughout. Depth comes from surface tones (Ground › Surface › Raised) and 1px lines (`--line`, `--line-2`). The left sidebar sits on Ground, the whole workspace on Surface. The Midnight Navy summary card stands out through its own color, not a shadow. Only layers floating above the page have shadows: menus, popovers, dialogs, sheets and toasts, with a scrim (`--scrim`) behind dialogs and sheets.

The base shadcn components in this project (`src/components/ui`) have been flattened: Card, buttons, inputs and tabs have no shadow. The only remaining soft glow is on the dial's arc in the summary card, which highlights data on a dark background; it is not depth. Never apply it to surfaces.

### Shadow Vocabulary
- **Pop** (`box-shadow: var(--shadow-pop)`; dark `0 12px 32px rgba(0, 0, 0, 0.5)`, light `0 12px 32px rgba(17, 24, 39, 0.14)`): menus, popovers, the command palette, toasts
- **Modal** (`box-shadow: var(--shadow-modal)`; dark `0 24px 64px rgba(0, 0, 0, 0.6)`, light `0 24px 64px rgba(17, 24, 39, 0.24)`): dialogs and sheets

### Named Rules
**The Flat-Page Rule.** Nothing on the page has a shadow: not cards, tables, the summary card, buttons or chips. A shadow signals "this floats above the page and will go away".

## Shapes

Panes on the page have no radius, because they sit flush and are divided by lines (The Divided-Pane Rule). Cards, the summary card and customer code chips are 8px; dialogs 12px; buttons, inputs and left sidebar items 6px; dropdown menu items 4px; the SLA bar and severity dots 2px. Avatars and menu counts are circles. Every border is 1px. Severity dots are 8px rounded squares, and the dots in front of status and severity labels are 8px circles.

## Components

Every base component comes from shadcn/ui (`src/components/ui`), and IM2's components are built on top in `src/ui.tsx`. Restyle with Tailwind classes on the component itself, because utilities beat the `app` layer of `styles.css`.

### Buttons
- **Shape:** small radius (6px). 36px tall by default, 32px for sm, 24px for xs and 40px for lg.
- **Primary:** the page's inverse color: Frost fill with Ink Ground text in the dark theme, Graphite fill with white text in the light theme. 16px side padding. Used for the incident's next step (Assign to me, Send to customer, Close incident, Reopen), one per area.
- **Hover / Focus:** primary fades to 90%; outline and ghost get the Raised fill. Focus is a 3px Signal Blue ring at 50% opacity.
- **Outline:** 1px Line Strong border, transparent fill. Used for secondary commands such as Sync, Add to IoC, Contain, filters, Export.
- **Ghost / Icon:** no fill until hovered. Icon-only buttons always need an aria-label.
- **Link:** Signal Blue text, underlined on hover, inline size for links inside a sentence.
- **Claim (Assign to me):** an xs primary button, like the Assign to me button in the incident header. Solid fill in the page's inverse color that fades to 90% on hover. On a selected card the button inverts with the card, so it still stands out on the solid fill in both themes. It appears on queue rows and in tables.

### Chips
- **Status pill:** no fill and no border: an 8px round dot followed by a 12px word at weight 500 in the normal text color. The dot carries the color and the word carries the meaning, so it reads even without color. Status dots use status colors, severity dots use the Severity set. The same pattern is used in the incident header, queue cards, tables and the palette.
- **Filter menu:** every filter on every page is the same `MultiMenu`: an sm outline button with the name of what it filters followed by a down chevron. It opens a multi-select menu; selecting nothing shows everything. When something is selected, the button becomes a solid fill in the page's inverse color and shows the number selected as a 12px mono figure after the name, e.g. "Customer 2". The menu ends with its own "Clear". A menu set to `named` shows the selected item's name on the button instead of the filter name when one item is selected; use it only in rows with room for the name. A name that is too long is truncated with … without squeezing the neighboring buttons, and screen readers read the filter name first, e.g. "Customer: ภูผา พลังงาน".
- **Queue filters:** the row under the Queue's view tabs is two left-aligned Filter menus, "Customer" and "Severity", 8px apart, starting in line with the tab labels (16px from the queue edge). It stays one row at every queue width and never wraps. It filters only the queue items and tab counts, not which customers the whole app shows; that is the Customer scope menu's job. The "Customer" menu is 320px wide, uses full customer names, and has a "Show only" header row with two figure columns, "SLA risk" and "Open", like the Customer scope menu (`RiskHead` and `RiskCells`). The figures count every open incident of the customer, regardless of view or filter. The menu lists only the customers selected in the Customer scope menu. When only one remains, or in the customer view, the "Customer" button is hidden. The "Customer" button is `named`: it shows the customer's name when one is selected, e.g. "ภูผา พลังงาน", and "Customer 2" when several are. The "Severity" button always shows the count. Hover a button to read every selected item, e.g. "Customers in queue: ภูผา พลังงาน, วารี ประกันภัย" or "Severities shown: All severities". When a filter is on, a "Clear" link sits after the "Severity" button and clears both filters. The word is short so the longest customer name fits in a 320px queue. Its screen reader name and tooltip are "Clear filters", the same words as the link in an empty queue.
- **Customer scope menu:** the menu at the top of the sidebar; choose one or more customers whose incidents the whole app shows. The trigger reads "All customers", the customer's name when only one is left, or "2 of 6 customers" ("My 3 customers" for an account limited to some customers). Each row is a check mark, the customer name, then two 12px mono figure columns under their own headers: "SLA risk" (breached or near breach; red when an incident has breached, yellow when only near breach, 0 dimmed) and "Open", dimmed. The figures are not read aloud; each row has screen reader text such as "SLA breached: 1 · Near breach: 1 · 4 open incidents", the same wording and columns as the Queue's customer filter (`slaRiskText`, `RiskCells`). The menu ends with "Show all customers". Its icon sits in the check mark column so the words line up with the customer names; it is disabled when all customers are already shown. Unchecking the last customer goes back to showing all customers.
- **Customer name:** customers have no badge or icon and are called by their full name everywhere: tables, the incident header, the Customers list and header, the search field, and every place data leaves the SOC. Where there is no room for the name, the customer code is used instead in JetBrains Mono 600 12px, with the full name on hover: the customer column in tables below 1100px, and the customer list on mobile, which becomes a strip of code chips.

### Panes / Cards
- **Pane:** `<Card variant="pane">` has no border, radius or background of its own. Dividers come from the layout via `border-r` `border-l` `border-t` `border-b`. The pane header uses CardHeader with Card Title, 16px inset, with a bottom border when a list or table follows.
- **Card:** `<Card>` or Item: 8px radius, 1px Line border, the same Surface fill as the pane, so it shows through its border. 12px padding, 8px apart in lists. On hover it gets the Surface Hover fill and the border darkens to the text color at 20%, because the whole card is a link. The selected card is a solid fill in the page's inverse color.
- **Queue card:** a card in the Queue has three lines on the same left edge. The first line is the time left as a sentence, e.g. "MTTD left 03:33", with the full customer name right-aligned in 13px text at weight 500 in Mist/Pewter (`--text-2`), with no badge or frame, so it reads as supporting data quieter than the time and does not mix with severity. A name that is too long is truncated with … without squeezing the time. The second line is the incident title, at most 2 lines. The last line opens with severity (a colored dot with the word in the normal text color, stronger than the dim text after it), then 12px, then status, assignee and log source, with the Assign to me button right-aligned. Claiming writes "Assigned to self" to the timeline.
- **Shadow Strategy:** no shadows (The Flat-Page Rule)
- **Table:** placed in a pane flush to the left and right edges, with 16px on the first and last cells. The header sticks to the top on Surface, in Label type and Slate. Rows have a 1px bottom border. Hovered and checked rows get the Surface Hover fill. Rows do not invert, because several can be selected at once.

### Inputs / Fields
- **Style:** 36px tall, 6px radius, 1px Line Strong border, transparent fill, 14px text from md up and 16px on mobile so iOS does not zoom.
- **Focus:** Signal Blue border and a 3px ring at 50% opacity.
- **Error / Disabled:** Bad Red border and ring when invalid; disabled fades to 50%.
- **Labels:** the label always sits above the field (13px, weight 500, Mist), helper text below the field (12px, Slate). Never use a placeholder as a label.

### Navigation
- **Sidebar:** a 52px header with the customer picker, then an outline search button with a `Ctrl K` label. Menu items are 32px tall, 6px radius, 16px icons, 14px Mist text, with the Raised fill on hover. The active item is the inverse color, like the primary button. Counts are mono and right-aligned; the number of SLA-breached incidents is a solid Critical Fill badge, which becomes a red dot on the icon when collapsed. The menu has 4 groups in shift order, each with a small dim group name: "Work" (Queue, Incidents, Violations, IoC), "Monitoring" (SLA & KPI, Log sources), "Customer delivery" (Outbox, Templates, Reports, Mail senders) and "Settings" (Customers, Auto Incident Policy, Users & roles). Every item has a page now. An item without a page would sit dimmed in its group and say it is coming in a later round when clicked. The customer view sees only Queue, Incidents and SLA & KPI; a group with no visible items is hidden. The user account is at the bottom.
- **Page bar:** 52px tall with the sidebar toggle, a vertical divider, the page name (Title) or breadcrumb, a mono count, page tools right-aligned, then the bell and the clock with a green dot, separated from the tools by a line.
- **Tabs:** underline style, 44px tall, 20px apart. The active tab has weight 500 text and a 2px line in the text color over the bar's bottom border. Tab counts have the Raised fill, and a solid fill in the page's inverse color when active.
- **Segmented:** pill tabs for 2 or 3 options, e.g. 7, 14, 30 days, or Report and Email. The selected option is a solid fill in the page's inverse color.
- **Overlays:** dialogs (12px radius) are for decisions that close something, such as closing an incident. Sheets slide in from the right at 560px wide and are for sending work, so the incident stays visible behind. The command palette sits 18% from the top. A form with unsaved input asks before discarding. Toasts sit at the bottom center and have an "Undo" button.

### SLA Fuse
A 4px bar in the SLA cell of tables that shrinks from right to left with the time left, linearly every second. Its color follows the state: blue-gray (`--bar-ok`) when normal, Warn Amber when near breach, Bad Red when breached. Queue cards have no bar; they state the time as a sentence led by the SLA name only: `MTTD left 03:33`, `MTTD over 02:14`, `MTTR paused 11:15:00`, so the countdown does not look like a time of day.

### Case Summary Card
A Midnight Navy card with an 8px radius, inset 16px from the lines around its cell, with 18px 20px padding. The left side stacks top to bottom, starting with the source label, "AI · summarized at 10:23" (with the date when it is not today) or "Filled from SOP-AUTH-03", followed by the finding at 17px / 28px, then the recommendation at 15px / 24px, which starts with the word "Recommendation" in Summary Blue. These two parts are always on separate lines, because Thai has no sentence-ending period, and are at most 76ch wide. At the bottom are three figures (events, risk score or the field the customer shows in its place, indicators; each label is singular when its figure is 1), each at least 64px wide for an even rhythm. Behind them is a faint wave of event volume, a texture rather than a chart, confined to the text column and ending before the dial. It is hidden when the card is collapsed.

On the right is a 136px countdown dial. The ring changes from Summary Blue to amber and red as time runs low and runs out. The time in the dial is 20px mono, dropping to 17px when it is 8 characters long. The label under the time always says which clock it is, e.g. "MTTD left", "over MTTD", "MTTR paused". A paused incident draws the time left as separate ticks, like the hatched bar of the paused group. A closed incident shows "Closed" with the MTTR result ("MTTR on time" or "MTTR over target"), and the ring fades by half. A clock that is not running has no glow.

The card collapses when the incident container is narrower than 1100px, both in the Queue's incident pane and on the incident page (so the incident page collapses on a 1024px screen, while a 1280px screen still shows the full card). The ring appears only when the card is wide enough for the finding to sit on one line next to it. When collapsed, padding drops to 12px 16px 14px. The top line is the source label, the three figures in one line (a 15px figure followed by its name) and the SLA clock, shrunk from a ring to a rounded badge. Below are the finding and the recommendation, both at 15px / 24px. When the card is narrower than about 610px, the figures move below the text. That happens in two ranges: containers narrower than 640px (mobile) and 860 to 959px (where the activity frame takes 320px beside the card). If the source label and the clock don't fit on one line, the clock moves to the next line. The text is clamped to 2 lines per part only in the single-column pane that fits the screen and cannot scroll (containers narrower than 860px on screens at least 1024px wide and 700px tall). Elsewhere it shows in full.

### Securonix Chip
- **Where:** in the incident header's meta line, right after the incident ID. An xs ghost button: a status dot (a spinner while busy), the customer's name for the field (Securonix No, or e.g. WB), the number in mono, then "· state", which hides below 480px.
- **States:** blue while busy (Fetching from Securonix, Closing on Securonix), green when done (Fetched · N fields · time, Closed on Securonix, Still closed on Securonix), amber for Not found in Securonix, red for Couldn't reach Securonix and Securonix close failed, gray for Not synced to Securonix. A failed state adds a "Retry" link beside the chip.
- **Popover:** 340px, with Copy, "Data from Securonix" (Fetch again or Retry) and "Close on Securonix" (Close on Securonix now, or Retry with my token). Customers see only the name and number as plain text, with no button.

### Incident Page Settings Sheet
- **Opening:** "Customize this page" in More actions opens a 600px sheet for the incident's customer. The intro says it changes names and the summary card for everyone who opens that customer's incidents; values, search and export stay the same.
- **Risk score:** a RadioGroup of bordered option cards: Show Risk score ("The default."), Hide Risk score, and Show another field instead, which opens a select inside its card. Under it, "Preview with <incident ID>" shows the three summary figures.
- **Field names:** a bordered list of the 18 fields, the default name and its group on the left and an input on the right (one column below 768px). An empty input keeps the default; "Use default names" clears them all. The footer button is "Save for <code>".
- **View only:** the sheet still opens, with every control disabled, an Alert "View only" saying who can change it, and a disabled "Save for <code>" with a lock and "You can’t save changes with your role." This breaks the usual rule of hiding what a role cannot use, on purpose: the checklist asks that people without the permission still see the settings and the reason.

### Cases Overview and 24-hour Volume Map
The incidents overview card sits on the theme background (`--surface` with a 1px `--line` border). It does not use the navy background and has no glow. Color in this card means SLA status only. The incident volume map on the SLA page is a grid of 24 cells per customer where the intensity of blue stands for the count. It sits on navy and is that page's wow moment with a job.

The top row of the overview card opens with "SLA breached or near breach", a 40px figure at weight 300, followed by Open, Critical and Avg MTTR at 20px. When the overview is collapsed and on mobile, only this row remains, with a "Breached 1 · Near breach 5" line under the figure's name. The breached figure uses `--bad`, the near-breach figure uses `--warn`, and either goes back to the text color at 0. Hovering explains that near breach means less than a quarter of the SLA time is left. When expanded, this line is hidden because the bar below already says it.

Below the top row is a single 14px SLA status bar split into the four groups of the list below, with the same words and order: SLA breached, Near breach, On track, "Paused, waiting for customer". Above the bar is a color legend with each group's count. Breached uses `--bad`, near breach uses `--warn`, on track is gray (text color at 30%), and paused is diagonal hatching in the same gray. Below the bar is the "Customers at SLA risk" line, most at risk first, up to 5 customers, with the rest merged into "n more". Click a name to show only that customer. The line is hidden when a single customer is shown.

On the right is the "New incidents this week" column, 260px wide and full card height. Its label and figure line up with the top row figures. The figure is followed by a comparison such as "up 10 from last week". Below is an 8-week trend line in the text color, not split by severity. Under the line, the start date is on the left and "This week" on the right. The line has no scale, because the figure and sentence already give the value; hover the line to see each week's value. The column is hidden on screens narrower than 900px and when the overview is collapsed.

### Date Range and Export
- **Range button:** an sm outline button with a calendar icon on Incidents, reading "Any time" or the range's name. It opens a 340px popover: "Detected time" with the helper "When the SIEM detected the incident, in ICT (UTC+7). Both ends are included, to the minute.", three quick ranges (Last 24 h, Last 7 days, Last 30 days), From and To, "Apply range" and "Any time". Errors are "Enter both a start and an end." and "End is before start. Pick an end on or after the start."
- **Chip:** an applied range sits in a row above the table as a secondary Badge: "Detected", the span in mono, "· Last 7 days" for a preset, and an X ("Remove the date range"), followed by "Both ends included". The range drives the tabs, the overview and Export.
- **Export dialog:** a dialog titled "Export incidents" ("Export selected incidents" when rows are ticked) opens with a summary block: Incidents (the count, "every row the list matches, not only those on screen"), Detected (the span, or Any time) and Other filters. Then Format (CSV, Excel (.xlsx)) and Columns (List columns (13), All fields) as Segmented, the column list, the file name in mono, and the primary "Export N incidents".

### Violations Queue
The Violations page uses 2 panes like the Queue. The left queue holds cards for **groups**, not single events. Events with the same customer, source, policy, threat, severity and status, no more than 1 h apart, merge into one card, because one group is one decision. So the tab counts and the menu count always count groups too. Event counts are on the card ("26 times") and in the selection bar ("2 groups selected · 28 events").

Tabs are led by 20px figures like the Queue (the Queue's are All open, My incidents, Unassigned, SLA breached or near breach, Waiting for customer and Closed; a customer sees Waiting for you): To triage, High risk (Critical and High waiting for triage; the figure is Warn when not 0), Unactioned 8 h+ (the figure is Bad when not 0), Acked, Incident opened, All. The list is sorted by severity, then by latest event, with headers by severity. The card's top line states the time as a sentence, "Latest 9 min ago" or "Unactioned 10 h" in Bad, with the full customer name right-aligned. New events are not inserted into the queue on their own; they wait in a Brand Wash banner, "3 new events · critical or high 1", and join the queue when clicked. Ack takes an optional reason. Merging into one incident works only for the same customer. After an action, the selection moves straight to the next group, and the toast has "Undo".

The right pane starts with a header showing severity, status, source, count and time span, the policy name at 22px, and the Ack (outline) and Open incident (primary while waiting for triage) buttons. A group that already has an incident keeps a single button, "Go to incident". Next is the **24-hour timeline**, 32px tall, of the same policy at the same customer. The far right is "now" (a 1px line in the text color at 40%), with dividers every 6 h and times in 12px mono. Events are 2px ticks colored by severity. The selected group's span is a band in the text color at 10%; other events of this policy (such as a batch Acked earlier in the morning) fade to 40%; and the event being read is a 3px tick at full height. This makes it obvious at once whether it is a burst, a slow trickle, or a recurrence. The timeline has a screen reader description of the whole line. Below are the Ack details, the linked incident, an overview of the selected event, the table of events in the group (click a row to select it) and the Raw event.

### IoC Lookup
- **Layout:** the Lookup tab (`#/ioc/lookup/<value>`) has a search field and "Look up", then the value's type ("· refanged" when it was written defanged) over the value in 20px mono. Below are two bordered cards, side by side from 1024px and stacked below: **In IM2** (lock icon) and **Threat intelligence** (globe icon). The split keeps the SOC's own data apart from outside opinion.
- **In IM2:** three figures (Sites, Events, Incidents), the IoC list entries with "Open IoC", recent events and incident links. **Threat intelligence:** one bordered row per source with a pill (Malicious, Suspicious, Harmless, No record, Couldn’t reach), the fetched time in mono, score, First seen, Last seen and "Open in …". A source that can't be reached gets "Try again". A hostname or private address shows an info Alert, "Not sent outside", instead of the rows.
- **Hidden line:** Sites, events and incidents outside the person's customer access count toward the figures but are not listed. A 12px Slate line with an eye-off icon says so, e.g. "2 events hidden: outside your customer access." The List tab ends with the same kind of line for whole IoCs.

### Outbox
The Outbox page has 2 columns. The left, wider one (1.3 to 1) is **Needs attention**; the right is **Sent and decided**. The left header leads with "Needs attention 7", which always equals the menu count, followed by a clickable table of contents, "Failed to send 3 · Awaiting review 3 (1 over MTTD) · Result unknown 1", with the over-MTTD part in Bad.

The left side is ordered by what has certainly not reached the customer first: (1) **Failed to send**, (2) **Awaiting review**, (3) **Result unknown: may not have reached the customer**. Each section has a small header with a status-colored dot (red, blue, yellow) and a count; empty sections are hidden. Failed emails are **grouped into cards by what needs fixing**, not one per email. Mail senders that failed authentication get one card per sender; other causes are grouped per customer. The 15px card header reads as a sentence, "วารี ประกันภัย · Mail sender failed to authenticate · 2 emails". Under the header is the server's actual response in 12px mono with no frame. Next come the per-incident rows (incident number, title, "MTTD left 06:51", time of failure, attempt count and "View email"). The card ends with the fix line: a "Not fixed" or "Fixed" label giving the current state of what needs fixing, judged the same way the system will judge it when sending; a link to where to fix it (the Mail senders page, the Customers page, or the Regenerate PDF button in the row); and a single outline "Resend all N" button per card. Emails with an unknown result have no group resend; every row has "Confirm receipt" and "Resend", which warns about duplicate email first.

Emails awaiting review are a **pile read one at a time**. The list on top is sorted by least MTTD left. The selected row uses the Picked fill. Below the list is a decision bar that sticks to the top when scrolling (customer, recipients, an outline "Don't send" button and "Send" as the page's only primary button), then the full email as the customer will receive it. Once decided, the pile moves to the next email by itself. "Don't send" takes an optional reason and can be undone from the toast.

The right side is a log by day with sticky day headers. Each row has 3 lines: time, incident number, customer and the outcome right-aligned ("Sent automatically", "นิดา ส. reviewed and sent", or a gray "Not sent" or "Failed · Resent" label) / subject / recipients split into To, CC and BCC lines. Search by incident, subject, email or sender, and filter by customer. Clicking a row opens a sheet with the status, mail sender, files, reviewer, server response, links to the previous or next attempt of the same email, and the full email. Below 768px, both columns stack into one page.

### Senders and Recipients
**The Mail senders page** splits into the sender list and details, designed for when email is not going out. A sender that does not work has a Bad banner saying what broke and how many emails are stuck, with an "Enter new client secret" button. Once saved, the banner changes to "This sender works again. Failed emails still stuck: N" with a "Resend N stuck emails" button, so the fix is finished on one page. Passwords and client secrets cannot be read back; you only see who set them, when, and when they expire. Edits must be saved by hand. There are connection test, test email, and the list of customers using this sender. A sender still used by a customer cannot be deleted.

**The Customers page, Delivery tab:** each department is a recipient group and can go on the To, CC or BCC line. The editor validates email format and removes duplicate addresses. If no department is on the To line and receives every incident, the screen warns that email the system prepares may fail to send. The "Incident delivery" card has the customer's mail sender and the "Review before sending" switch, which says that when on, MTTD keeps running while awaiting review.

**The incident page:** the send panel shows the sender, recipients split by line, and the email body before sending. Nothing can be sent without a recipient on the To line. If the send fails, the panel stays open and gives the reason right there. An incident with an email awaiting review, failed to send or with an unknown result has a banner under the incident status bar (SOC side only), and its card in the Queue has a label.

### Template List and Picker
- **View strip:** what the Templates page edits is chosen in the view strip under the page bar, the same as on Auto Incident Policy: a mono count over each name and a line under the open one. Report templates and Email templates come first; a thin divider sets off Report frames and Letterheads, the parts templates are built from. On wide screens the right end says what the open view is for. A filled segmented control is not used here, so it is never mistaken for the list's In use filter below it. Phones use the short names (Report, Email, Frames, Letterheads).
- **List:** the Templates list is flush rows divided by lines, three short lines each: the name (one line, cut with the full name on hover) with a Default pill, the purpose, and a meta line "frame · N fields · In N policies" or "Not in use". About a dozen rows fit a laptop screen, and the list scrolls in its own pane on tall screens. Above it: search, a full-width Segmented All / In use / Not in use with counts, Frame and Sort selects, then "Showing X of Y" with Select and Create template. Up and down arrows move between rows.
- **Select:** Select puts a checkbox on each row and turns the tools line into "N selected", a select-all for the rows shown, Delete N (red outline) and Done. Rows that cannot go (the Default, a report template a policy sends with) have a disabled checkbox. Deleting shows one toast with one Undo.
- **Phone:** under 901px the list and the template show one at a time. Opening a template starts it at the top with "All report templates" above it; going back puts the row in the middle of the list.
- **Picker:** a template is picked with `TemplateSelect`, an outline button that opens a search popover the trigger's width (at least 340px): "In use · N" first, each row with its policy or rule count, then "Not in use · N" by name. The picked row has a check; a row can carry a mark such as "automatic". Native selects are not used for templates, since they stop working past a few dozen options.

### Letters and Frames
- **A4 pages:** a report is a PDF, so wherever a report template is previewed (Templates, Frames, the Preview dialog) it is drawn as A4 pages by `ReportPages`: white sheets 794 × 1123 px (210 × 297 mm) with 60/68px margins, a 2px radius and a soft shadow, 20px apart, laid out at full size and shrunk with `zoom` to fit the pane. Pages break only between sections, rows and paragraphs, and a heading stays with what follows it. The customer's letterhead repeats on top of every page and their address and notice at its foot, inside the letterhead's border; under it, the incident number and report heading on the left and "1 / 2" on the right (10.5px, Slate). A line above says "A4 · 2 pages · 57%", with Actual size / Fit to width when the pages are shrunk.
- **Inbox:** an email template is previewed as the customer's mail app shows it (`InboxMail`, Templates and the Preview dialog), on light paper in either theme. On top, under a small "Inbox" label, its line in the inbox: an unread dot, a 3px blue left edge on a pale blue row, the sender, the time, the subject in blue with a paperclip, and the first words of the body on one line, so a long subject shows where it is cut. Below, the opened message: the subject at 19px, a 40px round avatar in the template's accent with the SOC shield, the sender's name and address (and "on behalf of"), the To and Cc lines, the date and time on the right, then the attached PDF as a card with a red "PDF" tile, the file name in mono and "PDF report" or "Encrypted PDF report", and the body at most 680px wide, as mail apps draw an HTML email. Without a customer, the recipients read "The customer's To contacts" in italics and the sender is the default mail server. Under 520px the avatar shrinks to 36px and the time drops under the recipients.
- **Field keys:** on the Templates page, for report templates, email templates and report frames alike, the preview draws the template alone: every field is its key in the incident, `{{incident_id}}`, in mono on a 9% tint of the template's accent (white on the band header), a table field is its column heads over one `{{iocs}}` row, and text with placeholders shows them as keys. No customer row, sample incident or letterhead; Preview fills a template in for a customer. A frame's preview takes its fields from one of the templates on it ("Fields from", a template search), or shows the bare layout. Letterheads keep a real customer's preview, since a letterhead belongs to one customer. On narrow paper (520px or less) two-column facts stack one pair a line, so keys and values never break mid-word.
- **Paper:** customer-facing email and report bodies are drawn by `Letter` on `.paper`, which stays light (white, Graphite text) in both themes, because that is what the customer sees. The same `Letter` renders in Templates, the incident send panel and the Outbox, so the preview is the real email.
- **Report look:** a report frame owns the look of every report on it (`ReportFrame.style`, defaults in `reportStyle.ts`); a report template gives only the heading text. The page header and each section title are bands (`.rpt-band`): height in mm (0 fits the text and cannot carry an image), fill, a background image cropped to cover, a line under or a box, left and right padding. The header draws, from its lead side, the logo fitted to the band, the mark ("SOC"), then the heading in the width left, placed by its align, with the thin grey line under it. Labels over tables take a text style: size in pt, bold, colour, align (`.rpt-txt`). The A4 pages are laid out at 96 px an inch, so mm and pt are drawn at their real size; the values reach the CSS as custom properties on the element (`--band-*`, `--txt-*`, `--logo-h`), never as inline declarations. The defaults are the PDF as the renderer drew it before frames had a style: an 11 mm Signal Blue band with a white 12 pt "SOC" on the left and the 11 pt bold heading on the right, 11.5 pt bold blue section titles, 10 pt bold grey labels. In the frame editor, Name, Purpose and a Look icon button share one row in the Frame details box (stacked on a narrow pane); a dot on the button and its tooltip say the look was changed. Look opens a popup with Header, Sections and Labels tabs and Reset look; its rows are grouped as Box (size, fill, border, line), Logo and Text, and a text style is one joined box of size, bold and colour, then align. Each section's title row has its own Look icon button whose popup opens on that section's title band, as the frame's until the first change gives the section its own look (a dot on the button); a reset icon goes back to the frame's. A colour is the browser's colour picker as a swatch inside the hex box. Background images and the logo are PNG or JPEG up to 1 MB.
- **Frame and fields:** a frame holds only sections and slots (each slot's name and kind, columns for short values and tables, fixed text) and the look. It never says what goes in a slot: the template fills it. In the frame editor each slot row is kind, name, layout and tools. The layout cell holds the 1 column / 2 columns chips for short values, a Columns number box (1 to 8, empty reads "All", a new table starts at 3) for a table, and a muted "Written in the template" for paragraphs and markdown or "Uploaded in the template" for an image. Fixed text gets a 6-row textarea under the row, across the name and layout columns, with the Case data note. Add slot offers Short values, Paragraphs, Table, Markdown, Image and Fixed text, each with a tooltip saying what it holds. The kind badges are outline tags; markdown carries a `#` icon, an image a picture icon, and fixed text a dashed border.
- **Filling slots:** in the template editor, short values keep Add field and the ordered list. A table is a select of the table fields, the name shown beside it, and "Shows the first N columns" or "Shows every column". Paragraphs and markdown are a 6-row textarea with Insert field, a menu of the short value and paragraph fields grouped as in the dictionary that puts `{{key}}` at the cursor, and a count out of 8000; markdown's textarea is mono with the hint "# Heading · **bold** · *italic* · - list". An image is a dashed Upload image button, then a thumbnail to replace and an ×, with the reason under it when a file is refused. On the page, paragraphs fill their placeholders, markdown is drawn as headings, lists and paragraphs (never as HTML), an image takes the full width at its own aspect, and a table shows only its first N columns.
- **Accent:** an email template's look sets `--letter-accent` for the header (Colour band, Underline or Plain), the table heading and striped rows. A report template has no look of its own. The swatch row offers 9 colours, each 4.5:1 or more on white. A typed hex below 4.5:1 is allowed, with a Warn line giving its ratio.
- **Frame:** the customer's frame sets `--frame-color` for the letterhead name, its 3px bottom rule, the footer rule and an optional thin or double border. A frame wraps whatever template the customer gets. Accent and frame colours belong to the template and the customer, not to the app's status set.

### Customer Settings Tabs and Device Commands
- **Tabs:** the customer's page has underline tabs under its header: Delivery, Incident numbers and Connections (with a count, shown only with Device actions · View). Each tab has its own address (`#/customers/<id>/incidents`, `#/customers/<id>/connections`).
- **Type to confirm:** "Isolate device" and "Release device" ask for the hostname typed into a mono, upper-case field ("Type <hostname> to confirm"), and the send button stays disabled until it matches. Isolate is a destructive (red) button. Block has no typed confirmation; it shows the value it will send in a bordered card, with the field it came from.
- **Live result:** after sending, a bordered card with `aria-live="polite"` shows a status pill (a spinner with Waiting for answer, then Done, Failed or Refused), the action and target in mono, and the system's answer. A refusal is a destructive Alert, "Refused", that says the attempt is in the device action log. "On this incident" lists earlier commands below.

### Auto Incident Policy
This page answers one question: "When this policy fires at this customer, what does the system do?" The old system split this across 3 menus (Auto Incident Policy, Suppression Rules, Aggregate Rules) that could contradict each other. Here, one customer and one policy name can have only one rule, and a rule says one of 3 things: **Open incident** (1 incident per event), **Aggregate** (events of the same policy and entity within a window become one incident; requires a severity and always states the window, e.g. "Aggregate · High · within 8 h", derived from the customer's MTTR at that severity) and **Ignore** (dropped as noise). None of the three is a status, so they do not use status colors; they are told apart by icon shape and word. A name with no rule in effect (no rule of the Site's own and no default policy in effect), or whose rule in effect is off, does not open an incident but waits for triage on the Violations page. The banner under the tabs says so plainly every time.

The page is a single table. Tabs are led by 20px figures: All, Open incident, Aggregate, Ignore, Off, and, after a divider, **Not set**, which is not a rule but names the SIEM has sent that have no rule yet. Each name has "Set rule" and "N groups waiting", which opens the Violations page filtered to that customer and name; the figure is counted the same way as on the Violations page. Tab counts follow the search field and the customer filter. The table is grouped by customer, with sticky group headers showing the customer's full name, the customer's default mail mode (linking to the Customers page), the number of rules, and a link to the names not set yet.

Each row reads as a sentence: the policy name with statistics, "64 events in 30 days · 9 incidents in 180 days · last 11 h ago" / what the system does / what is sent to the customer (the email mode actually used, "Customer default" when it follows the customer's setting, and "Report" with the report template's name; Ignore shows "Nothing sent") / a note with who edited it and when / the enable switch, Edit button and Delete button. The switch saves immediately and can be undone from the toast. A row that just changed stays where it is until the view changes, so it does not vanish from under the mouse. Delete requires confirmation; the confirmation says what will stop (e.g. about 1,284 events per 30 days will go back to waiting in Violations) and offers "Turn off instead".

Adding a rule happens in a sheet: pick the name as a chip from the names that customer's SIEM has sent (names not set yet come first, sorted by event count). A name that already has a rule says what it is set to and offers "Edit rule" instead of adding a duplicate. A typed name never seen before gets a warning with "Or did you mean …". The end of the sheet sums up the outcome as a sentence before saving. **Add several** takes a pasted list of names or checks from the list, sets the batch's values, and chooses whether names that already have rules are skipped or updated. Then every row is checked first in a table (New, Update, Skip, Invalid, and spelling warnings); rows can be edited or removed, and the whole batch is saved or nothing is.

The rule sheet also sets **Entity names**: up to 5 fields read from each event (7 known fields, such as Source IP and Account, or any raw field). Events of the same policy with the same values are one entity; they aggregate and suppress together. A choice says what happens when a field has no value: Still match, show "—", or Send to triage. "Test with a sample event" shows the values captured and the key the event groups as. **Suppression** is for Open incident only: a Segmented Off, 30m, 60m, 90m or Custom (5 to 1,440 minutes). The row then reads e.g. "By Source IP + Account · suppress 60 min". **Report template** is a template picker (search, in-use first) under Email to customer; its hint lists the fields the picked template shows, so nobody has to open Templates to know what the customer reads. The send sheet shows the template the policy picked with "Picked by the Auto Incident Policy for …", and the analyst can change it for one send. Default policies are described under Default Policy Pills.

### Default Policy Pills
- **Default policies group:** pinned above the customer groups, with a globe icon and "Add default" (Manage only). Its rows carry a blue "Default" pill. The sheet footer says how many Sites the default reaches before saving ("Applies now at N Sites … with no copy per Site").
- **In a customer's group:** a name the Site takes from a default shows the same blue "Default" pill and a line saying where it comes from: "From the default policy", "Default turned off at this Site only" or "Off in the default policy for every Site". Its switch turns that default on or off for this Site only. A fork icon, "Override for this Site", starts a rule of the Site's own.
- **Overrides default:** a Site rule for a name that also has a default carries a gray "Overrides default" pill; hover it to read what the default would do. The group header has the "Defaults on · N in effect" switch for the whole Site.
- The pills say where a rule comes from, not a status, so they use blue and gray and never red, amber or green.

### Log Sources
This page answers whether customers' devices still send logs to Securonix. The line under the header explains why it matters: a device that stops sending produces no alert to read, so it has to be seen on this page. Every source's status is calculated from when its latest log arrived; there is no field to type it in: Offline (red), Never received and Gaps (amber), OK (quiet), and Not monitored (gray, dimmed). Everywhere the threshold is mentioned, it is called "Offline after" and says whether it is the default or the source's own. The threshold button in the header shows, before saving, how the number of offline and needs-attention sources will change.

The left pane has 3 count-led tabs. **Needs attention** is a card queue, grouped into "Offline, customer not told", "Never received, customer not told" and "Unbound resource groups". The tab count always equals the menu count. At the end of the queue are quiet groups shown but not counted: "Customer told, waiting for logs" and "Ruled not a customer group". J/K move, and after an action the selection moves to the next card. A source's right pane opens with a status banner saying how long it has been quiet, why it matters, and the way out. Next come the latest log time, the threshold, and this source's row from the hourly map. The primary button changes with the state: "Mark as told…" (requires a note), "Unmark told", or "Monitor again". "Stop monitoring…" requires a reason. Delete requires confirmation and offers to stop monitoring instead. A group's right pane shows what Securonix sends, the likely customer from the tenant and the hosts seen, with "Bind to customer…" and "Dismiss". Binding adds the hosts as that customer's sources.

The **Customers** tab is a customer list sorted by those with pending work and worst state first. Each customer shows its worst status in words, how many devices are sending out of those monitored, and yesterday's EPS against the 30-day average. The right pane is the customer board: the day's figures (average EPS, peak EPS with its hour, events, GB and sources sending) by Securonix day, 07:00 to 06:59; a 30-day chart where a day can be clicked, with today hatched as not complete; and the hourly source map on deep blue like the SLA page, one row of 24 cells per source. Color intensity is relative to the busiest hour of that row. Stopped cells are red with an underline, gaps are amber, before the first sighting is hatched, and unmonitored rows are dimmed. Clicking a row opens the same details as the Needs attention tab, under the map. The customer name in the details leads to the customer board, and the board leads back to the card in the queue.

The **Groups** tab lists device groups by health and names the hosts that stopped. A group's pane has "Run check now", "Add check" and "Edit group", then three sections: Devices in this group (state, device ID resourcegroup/host, last log, threshold, open alert), Check (data source, schedule, threshold, reminders, time field, query and the last run) and Alerts sent. "Alert channels" in the page bar opens one global sheet of destinations (Email, Microsoft Teams, Other system (webhook)); each chooses which messages it gets, and "Send test" shows the exact text. A device's details also have a "Log checks" section.

### Log Check Results and Prototype Controls
- **Check result:** the last run of a check is an Alert tinted by its outcome, with no border. Ok wash with a check icon for "Logs found: …", Bad wash with an X for "No logs in window: N of M devices have no logs inside the threshold", Warn wash with a plug icon for "Could not connect: the query did not run". A connection error never looks like missing logs.
- **Alerts sent:** each alert is a status pill: red "Logs missing", amber "Reminder N", green "Logs back", gray "Check failed".
- **Prototype only:** controls that fake the outside world have a dashed border, so they never pass for real features. The "Simulate" outline button (flask icon) opens a menu headed "Prototype only. Changes <host> now, then runs its checks." The check sheet has a dashed "Prototype only, answer as:" row (Real data, Logs found, No logs, No connection) under "Test now".


### Reports
This page is the review desk for reports sent to customers on a schedule. Each customer has a **report plan** (daily or monthly; PDF, Word or Excel format; language; report sections in order; recipients; review before sending or send straight away; and due time). Every plan uses the same section library; there are no customer-specific report builders as in the old system. The system generates the period's **edition** itself when the period ends. The daily period is the Securonix day, 07:00 to 06:59, so EPS matches the Log sources page. "Report for a period" in the page bar makes an extra edition from a plan for any day, month, quarter, year or custom dates. Those periods run midnight to midnight ICT. The edition opens on the desk with an "On demand" pill and is checked and sent like the others. There is no fetch-data button to press every morning; Refresh data exists only to regenerate after fixing a problem. Edition status is calculated from data: Failed to send (red, with the server's actual response, never retried automatically), Incomplete and To write (amber), To review (blue, a human reviews), and Sent (quiet). Overdue is an amber label layered on the status, not replacing it. Every section's figures come from the same data as the page that shows the same topic. The SIEM alerts by policy table replaces the TP and FP fields the old system made you type, with an equation where every row adds up. The English edition prints it as "From SIEM = opened as cases + not opened by rule + acknowledged + awaiting triage, on every row", and each policy's outcome follows its rule on the Auto Incident Policy page.

The top strip holds the editions that need attention, overdue first then by due time. Its count always equals the menu count. It has Next, J/K, and All plans for opening past sent editions. A finished edition shows who it was sent to and when, with a button to open the next edition. Below are 3 columns. The left is the plan outline; each section states its state in this edition (Ready, Written, Warning, To write, "Empty, left out", Skipped, Off in plan, Not in this format), and clicking one scrolls the document to that section. "Skip in this edition" affects only that edition, and required sections cannot be skipped. Moving, turning off or adding sections from the library edits the plan and affects every edition from then on. Everything can be undone from the toast. Plan settings and Add plan open as a Sheet.

The middle is the customer's document as it will actually be sent: white A4 paper with single-color ink in both themes, with no app status colors; severity is stated in words. It has a cover, table of contents, page headers and page numbers. Headings and system text in an English edition are in English. An Excel edition is shown as a workbook one sheet at a time, with sheet tabs at the bottom like Excel. A section that could not be generated or was skipped still gets its own ruled page saying what is missing and why; tables are never left empty and figures are never filled in. Hours with no logs are gaps in the chart. The section that must be written (SOC observations and recommendations) is written on the page right there and can start from the previous edition. The right is the pre-send check, split into Fix before sending ("Nothing blocks sending" when empty), Figures may change, and Stated in the report, each item with a fix or a link, followed by recipients, file name, send mode, due time, and a single primary button that changes with the status. Send report and Resend require confirmation with the recipient list and file name, because a sent report cannot be recalled. If it cannot be sent yet, the button says why. At 1024, the pre-send check becomes a tab in the left column and the document header carries the status button instead. On mobile it is one column: the edition strip, the pre-send check, then the document, with the outline as a jump menu.

### Period Picker and Data Pull
- **Picker:** "Report for a period" is a 600px sheet. Report plan comes first, then a Segmented Period (Day, Month, Quarter, Year, Custom) over a bordered box with the picker drawn inline, not in a popover. Day is a Mo to Su month calendar with Previous and Next; Month is a month grid; Quarter is Q1 to Q4 with "Calendar quarters: Q1 is January to March."; Year is the last 5 years. Future cells are disabled. Custom has Start date and End date, with "Both days are included." under them.
- **Range:** the exact window in mono ICT, then the field it filters by ("Filtered by incident detect time, Thai time (ICT, UTC+7)."). A period that has not started disables Make report. One still running says it covers data up to now.
- **Data pull:** a bordered panel on Surface 2 with the incident and alert counts in mono, a "Download CSV" link that gives a real file, and four edge rows (First in range, Last in range, Just before, Just after) with time and ID. The two outside rows say "Not included", so the edges can be checked by eye before making the report.


### Users & Roles
This page manages who can get into IM2 and what they can do. Signing in belongs entirely to Keycloak: this page has no password form, and admins never type or see anyone's password. Things that come from Keycloak, such as the invitation email or locking, mention Keycloak where it helps admins understand, not on every line. Account state is calculated from data: Locked (red, with a countdown to automatic unlock), Invite expired and Awaiting 2FA setup (amber), Invited (blue), Active (quiet) and Suspended (gray, not red, because a person decided it).

The **Users** tab is a table grouped into Needs attention, SOC team and Customer. The tab count always equals the menu count. Search, and filter by state or role. J/K move. The right panel for the selected person opens with a state banner saying what happened, from where, and what to do, with a single primary button for that state, such as Unlock, Resend invite or Reactivate. Next come role and customer access (customers are picked from a list, never typed), signed-in devices, facts, and recent log entries linking to the Log tab already filtered to that person. Suspend requires a reason and can be undone from the toast. "Reset 2FA…" and "Sign out of all devices" cannot be undone, so they are confirmed in a dialog. Actions the system refuses, such as removing the last account manager, show as a message box in the panel with the reason, not a toast.

The **Roles** tab is the role list, split into SOC team and Customer, with the number of people. The built-in roles are Admin, Shift lead, SOC analyst and Customer; custom roles show the name an admin typed, such as ผู้ตรวจสอบ and ผู้บริหารลูกค้า. The right panel reads, area by area in words, what this level can do and what it can't yet; it is not a checkbox grid. Built-in roles can be read and copied with Duplicate but not edited. Custom roles are edited in place and can be deleted when nobody uses them. The **Sign-in log** tab is by day with sticky day headers. Each row shows time, kind, person, IP with location (SOC office, SOC VPN, Customer network or External network) and device. Filter by kind, person, or email with no account. Entries cannot be deleted or edited. People with view-only permission, such as the ผู้ตรวจสอบ role, see everything but get no buttons that change anything, and the page says View only.

### Permission-Based Controls
Each area of IM2 has the levels No access, View, Edit, Manage. The sentences in `RESOURCES` in `src/accounts.ts` say what each level adds, and the gate table in `src/store.tsx` checks the same thing on every action. Screens follow these rules:
- Hide what the role cannot use: buttons, menu items, row buttons, the multi-select bar, the add button on empty pages, and shortcuts. If hiding leaves a box empty, don't show the box. Never show a disabled button with a tooltip.
- State is always visible. A switch becomes a disabled switch, an input becomes a read-only value, status steps stay but cannot be clicked. Hide only the ability to change, never the data.
- Edit level loses only what belongs to Manage. For example, an analyst can add a source but cannot delete it or set the stopped-sending threshold.
- Settings forms open read-only through `Segmented` and `Toggle`, which accept `disabled`, with no Save button and no unsaved state. Forms that exist only for editing don't open at all.
- The page bar says "View only · The X role can't edit Y" by itself; pages don't add this text themselves. A missing reply box is replaced by a dim line: "Your role can only view this incident."
- Text that tells you to click a hidden button must change with it. A link to another page says "View in …" when that page can't be edited, and "Fix in …" when it can (e.g. "View in Mail senders" / "Fix in Mail senders").
- Refusals from the store are a safety net. Users should never hit one by clicking something the screen shows them.

### Bell and My Account
The bell is on the page bar of every page, and its figure is the unread count. Clicking it opens a popover grouped into Today and Earlier. Opening it does not mark anything as read; clicking an item takes you to it and marks it read. There is Mark all as read and a link to the settings in My account. Notifications reach only people who see that topic's customer, and never notify you of your own actions. My account has 3 sections: Profile (read-only, using the same descriptions as the Roles tab), Notifications per kind going to the bell or email, and Password and devices, which links to the Keycloak account page. The SOC team has a 4th section, Securonix token. Its state banner says "No token yet", "Token saved, not tested yet", "Token expires in N days" or "Token expired on …", with Add token or Replace token and Test now buttons. The Close incident dialog uses this token. If it can't be used, the close-on-Securonix option is off and says why; when the customer closes on Securonix automatically, the close fails instead, with Retry on the incident.

## UI Copy

The UI language is US English. There is no language toggle and no i18n dictionary. The strings live in the components, so new screens copy the patterns below.

- **Case:** sentence case everywhere: buttons, headings, tabs, menu items, column headers ("Send to customer", "Mail senders"). Proper nouns and product names keep their case (IM2, Securonix, Microsoft Teams, Keycloak, SLA, MTTD, Auto Incident Policy).
- **Buttons:** verb + object, no period ("Close incident", "Resend all 3"). Never "OK", "Yes" or "Submit"; name the action.
- **Punctuation:** full sentences (helper text, banners, toasts, empty-state bodies, errors) end with a period. Fragments (labels, chips, tab names, headings, column headers, short tooltips) don't. Keep the " · " separator for inline facts.
- **Tone:** short and calm. No "Please", no exclamation marks, no "successfully" ("Saved", not "Saved successfully"). Errors say what failed, why if known, and what to do next.
- **Counts:** always go through `plural()` in `src/lib.ts` ("1 incident", "3 incidents"; pass the irregular form as the third argument). Never write "incident(s)".
- **Dates and times:** dates read "4 Sep 2026", day and month "4 Sep", times "20:24" (24-hour). Relative past times read "just now" under a minute, otherwise "5 min ago". Durations use "min", "h" and "day/days".
- **Core terms:** incident, never case. Queue, Incidents, Outbox. Needs attention. Assign to me, Send to customer, Close incident, Reopen. Violation states To triage, Acked, Incident opened. Policy actions Open incident, Aggregate, Ignore. Mail modes Send immediately, Review before sending.
- **What stays Thai:** people's and customer names, incident titles and content, AI summaries and SOP text, comments and conversation messages, notes people typed, customer-facing emails and templates, and A4 report documents (which have their own TH/EN wording per plan language).
- **Font:** Noto Sans Thai stays the UI font, because the data on screen is still Thai and it sets Thai and English cleanly on the same line.

## Do's and Don'ts

### Do:
- **Do** reference colors through a CSS custom property or Tailwind role, and give both dark and light values (The Twin Theme Rule).
- **Do** use components from `src/components/ui` and `src/ui.tsx` before building new ones, and restyle with Tailwind classes on the component itself.
- **Do** show the full customer name everywhere data leaves the SOC.
- **Do** sort and emphasize by SLA time left: breached first, near breach next, then normal.
- **Do** use tabular figures, and mono for system-generated values.
- **Do** separate surfaces with tone and 1px lines (The Flat-Page Rule).
- **Do** divide page sections with 1px lines that run edge to edge, and keep the 8px radius for cards (The Divided-Pane Rule).
- **Do** make buttons on touch screens at least 44px tall, and give icon buttons an aria-label.
- **Do** let every animation stop with `prefers-reduced-motion`.

### Don't:
- **Don't** put shadows on cards, tables, the summary card, buttons or chips.
- **Don't** wrap a whole pane in a rounded card, or leave gaps between panes instead of lines.
- **Don't** use the sign-in page red as an accent, or use status colors for decoration.
- **Don't** make the screen look like a cluttered SIEM dashboard, with full-screen charts and many colors competing for attention until you can't find what needs doing.
- **Don't** go hacker neon: green on black, glow, and terminal type across the page.
- **Don't** go marketing: purple gradients, gradient text and frosted glass cards.
- **Don't** use bouncy or elastic easing.
- **Don't** add wow moments without a job. The only highlights are the summary card and the incident volume map.
