---
name: ga-crm-ui
description: Visual rules and component kit for the GA CRM frontend. Use whenever adding or changing a screen, form, table, dialog, colour, spacing or text in frontend/ of this repo (giao diện, màn hình, sửa UI, design system, responsive), including small tweaks, so the app stays consistent with its design system.
---

# GA CRM: UI

The design system is `requirement/desigin/desigin.md`; deliberate differences are in `docs/decisions.md`. Tokens are in `frontend/src/index.css`, components in `frontend/src/components/ui.tsx`. Reuse these rather than writing raw values, so a future rebrand only touches tokens.

## shadcn/ui

The kit is built on shadcn/ui: the generated parts live in `frontend/src/components/shadcn/` (Radix underneath), and `ui.tsx` wraps them with the app's sizes and tokens, keeping its own names and props. Screens import from `ui.tsx`; import from `@/components/shadcn/...` only for a part the kit does not wrap (Popover, Sheet, DropdownMenu, Command, as `AccountMenu`, `NotificationBell`, `Sidebar` and `DevAccountSwitcher` do).

| Need | Use |
|---|---|
| Button, link styled as one | `Button`, `buttonClass(variant, className)` (shadcn `buttonVariants`) |
| Button that is only an icon | `IconButton` (`label` names it and shows as a shadcn Tooltip; `tone="neutral"` in the chrome). Not for rows of a long tree: one tooltip per row is too many |
| Text, long text, choice | `Input`, `Textarea` (sized by `rows`), `Select` (shadcn NativeSelect, so `register` works), all inside `Field`. They follow Ant Design's input: grey border, blue on hover, blue edge and a pale ring when chosen, light placeholder. `Input` also takes `icon`, `suffix`, `allowClear` and `showCount`, and a password gets a show / hide button by itself |
| Tick box | `Checkbox` (`checked`, `onChange(checked)`), in a `<label>` with its text or with `aria-label` in a table; with React Hook Form through `Controller` |
| One of a few | `RadioGroup` with `Radio` in a `<label>`, or `RadioCard` when the whole card is the choice (theme, colour) |
| Switch between views or presets | `Segmented` (ToggleGroup, one value; `onClear` when none is allowed) |
| Multi-select chips | `ChipGroup` (ToggleGroup) |
| Search and pick one from a list | `PickList` (Command): the caller filters, arrow keys and Enter pick, fixed height |
| Form dialog, confirmation | `Dialog` (shadcn Dialog), `ConfirmDialog` (AlertDialog) |
| Row actions, menus | `RowMenu` (DropdownMenu); `DropdownMenu` directly for other menus |
| Tab row of a screen | `TabBar` (Tabs; `pills` for lists, `line` for record sections), value kept in the URL |
| Bordered block inside a page | `Panel` (shadcn Card; `as` for `li` / `article`) |
| Status, error, notice | `Badge`, `Alert`, `Notice` (shadcn Badge and Alert) |
| A lead's stage outside a table cell | `StageBadge` (`components/StageBadge.tsx`), coloured from `--color-stage-*` through `stageHue` (`lib/stage.ts`), as the steps on the lead page; in a table cell, `stageStatus` |
| Toast | `toast.*` from `lib/toast.ts` (Sonner) |
| Tooltip on something else | shadcn Tooltip with `TOOLTIP_CLASS`, as the collapsed sidebar does |
| Floating panel, drawer | Popover, Sheet |

Do not write a raw `<input type="checkbox">`, `<input type="radio">`, `role="listbox"` list or `aria-pressed` button group in a screen: each has a kit component above. Tables are Ant Design's Table through `DataTable` (`components/DataTable.tsx`), never a raw `<table>`. Still hand-written on purpose: the mention box of comments, tree rows, the native date and file inputs.

shadcn's colour names (`bg-popover`, `text-muted-foreground`, `border-input`, `bg-accent`...) map onto the tokens in the `@theme inline` block of `index.css`, so they follow every theme and accent; never add colours there. Class names merge with `cn()` from `@/lib/utils`, which knows the app's type ladder (`text-caption` is a size, not a colour).

To add a shadcn component: `cd frontend && npx shadcn@latest add <name> --yes`. The CLI cannot read the alias through the root tsconfig and writes to `frontend/@/components/shadcn/`: move the file into `src/components/shadcn/`, then make it fit the rules: import `cn` from `@/lib/utils`, drop `shadow-*`, `dark:` and `focus-visible:ring-*` classes (themes come from `data-theme`, focus from the global outline), turn `rounded-full` into `rounded-sm`, and put any English text (`Close`...) through `t()`.

## Rules

- Blue acts: `primary` is for buttons, links and the active tab only. Everything else stays neutral. Alert red is only for errors and destructive actions. Badges may also use `success`, `warning` and `notable` tones to label a status; these colours are never for controls.
- Layout (decided 29/11/2026, Ant Design; sider changed 16/12/2026, layout B): the header is white (`bg-canvas`) with a `border-band` rule and carries the path to the screen from 1024 px (below, it sits on its own line) and the three counts of `WorkSignalLinks`. The sider is a navy band in every theme, from the `--color-rail-*` tokens (never `--color-nav-*`: `text-nav` is a type size): its rows are light, each icon takes its group's hue (`--color-group-*`, `GROUP_HUES` in `Sidebar.tsx`), the current row is lighter with a bar of that hue, and counts sit on solid `rail-count-*` badges (red late, amber waiting leads, blue unread). A new menu group needs a hue token in every theme. Group hues and counts are for the sider only, never for controls; the content sits on the layout grey (`bg-chrome`), and each block of a page is a white frame on it: `FilterBand`, `Card` (lists), `Panel`, or `rounded-lg border border-band bg-canvas` for a section of your own. Never put a grey `bg-chrome` section straight on the content; inside a white frame grey is fine for small things (chips, hover). No shadows.
- The frame fills the viewport and only the content pane scrolls. Lists keep their header, filters and pagination in view: a list's `DataTable` fills its card and only its rows scroll under a fixed header, and `flex-none` marks parts that must not shrink. The page itself must never scroll from 768 px up.
- Density: controls are 36 px from 768 px up and 44 px on phones. Do not set heights by hand; use `Button`, `Input`, `Select`. Every button is Ant Design's Button through the kit's `Button` (variants primary, secondary, dashed, ghost, danger; a child that is only an `aria-hidden` icon makes it square) or `LinkButton` for a link or download that looks like a button; never style a `<button>` or `<Link>` as a button by hand.
- Blocks of a page sit 12 px apart: `TabBar` carries its own 12 px below it, and `FilterBand`, notes and notices end with `pb-3`.
- Fields draw their own focus look and carry `data-own-focus`, which keeps the app-wide focus outline in `index.css` off them. A new control that draws its own ring needs the same marker, and its ring must exist (transparent) at rest so focusing only fades the colour in; an outline that appears on focus flashes dark first.
- No shadows, no pills, no letter-spacing, no uppercase eyebrows. Radius is `rounded-md` for controls, `rounded-lg` for dialogs and empty states, `rounded-sm` for badges.
- Keep the type ladder: `text-page-title` (page), `text-section-title` (hero), `text-subhead` (section), `text-link` (form text), `text-list` (lists, weight 350), `text-nav` (chrome), `text-caption` (tables, meta). Headings use `text-ink`; content uses the `ink-body`, `ink-list` and `ink-meta` slates; `ink-nav` belongs to the chrome only.

## Themes

Users pick a theme and an accent in Settings (`lib/theme.ts`, `[data-theme]` blocks in `index.css`). Use tokens only, never raw colours, or a screen breaks in other themes.

- Themes override colours only. A new colour token goes in `@theme` and in every `[data-theme]` block, because settings samples nest themes; `frontend/test/theme.test.ts` fails otherwise and also checks WCAG contrast.
- `text-on-primary` goes only on `bg-primary` or `bg-primary-deep`, and `text-on-hero` only on `bg-hero`. For inverted surfaces use `bg-ink text-canvas`.
- `primary-deep` is also text on the canvas, so it is light on dark themes. Do not use it as a large fill; use `bg-hero`.

## Page template

```tsx
<>
  <PageHeader title={t('x.title')} action={<Button>...</Button>} />
  <FilterBand>...</FilterBand>
  <Card>
    {query.isPending && <Spinner />}
    {query.isError && <Alert>{errorMessage(query.error)}</Alert>}
    {empty && <EmptyState>{t('x.empty')}</EmptyState>}
    <DataTable<Row> rows={items} rowKey="id" minWidth={1200} loading={query.isPlaceholderData} columns={[...]} />
    <Pagination ... />
  </Card>
</>
```

`AppShell` provides the header, sidebar and breadcrumb. To add a screen: add its loader to `lib/pages.ts`, a route with `lazy: screen(pages.x, when)` in `router.tsx`, and a `lib/nav.ts` entry with a `group`, which becomes an expandable sidebar group. Add a screen to the sidebar only once it works, and point its permission at it in `PERMISSION_FEATURES`. The breadcrumb (shadcn/ui Breadcrumb, built by `breadcrumbTrail` in `lib/nav.ts`) follows the sidebar: a screen opened only from a button on another screen gets a `NAV_ITEMS` entry with `parent` (kept out of the sidebar, shown under its parent), and a detail screen below a list gets a `CHILD_SCREENS` entry with its own label.

## Forms and modals

A form must not change height when it reports an error, so a modal never jumps.

- Always use `Field`, which reserves a line for its error, and `FormError` for errors of the whole form. Never render an error conditionally as a new block.
- Map API errors that belong to a field with `errorField` and `form.setError`.
- Do not show or hide fields inside a modal based on other input; keep the field and change `required` or the placeholder.
- Every input has a placeholder from `placeholder.*` in the catalogue, and required fields use `required` on `Field`.
- Every modal uses the one template in `ui.tsx`: `<Dialog title description? size? open onClose>` holds the header only, and its content is either `<DialogForm onSubmit onCancel submitLabel pending error>` (fields, a reserved error line, then Cancel and submit) or `<DialogBody>` plus an optional `<DialogFooter>`. The body scrolls; the header and footer stay in view. Never pad a dialog by hand or write a footer with your own classes.
- Sizes: `sm` for a short message or a link, `md` (default) for a form, `lg` for a form with a list, `xl` for a long form laid out with `WIDE_FORM_GRID`. A list inside a modal gets a fixed height.
- Form and dialog layout B (decided 16/12/2026): the dialog head takes the hue and icon of the screen's menu group by itself (`DialogAccentContext` from `AppShell`; pass `icon` to override). A long form groups its fields in `FormSection` (title and icon, `WIDE_FORM_GRID` inside). A choice of a few values is `ChoiceChips` (with `Controller`), each option a `CellStatus` coloured as the same value in a table (`leadChoices`, `tierStatus`, `badgeStatus`); keep `Select` for long or neutral lists. Inputs for name, phone, email and address carry their `icon`. `DialogForm` counts the fields marked `aria-invalid` in its footer and says when fields are required, by itself; `submitDisabled` no longer greys the button: pass the reason as a string and it shows on press. `ConfirmDialog` takes a `title` that asks the question.

## State belongs in the URL

A reload must return the user to the same place, so use `useUrlState` rather than `useState` for page, filters, search, and any form dialog that is open (store the record id; refetch it after a reload, and close the dialog if the id is no longer valid). Push history when opening a dialog or changing page, so Back works. Validate values with `oneOf`, because users can edit URLs.

Keep these out of the URL: passwords, typed form content, links holding a one-time token, and confirmation dialogs for destructive actions.

Tables (decided 30/11/2026) are Ant Design's Table through `DataTable`: bordered, pale header, a rule between every column, colours read from the theme tokens by `AntdTheme` (`main.tsx`), which follows theme and accent changes. Columns are antd column objects with a `width` in px and a `render` for the cell; `minWidth` sets the width from which the table scrolls sideways. Keep tables compact: one main action plus `RowMenu` for the rest, in a column with `fixed: 'right'`; the name column uses `fixed: 'left'`. Server sorting goes through the `sort` prop (one column, none → desc → asc), selection through `rowSelection`, a chosen row through `rowClassName` 'is-selected', a totals row through `summary` (fixed at the bottom). Rows that sum up or stand apart from the others (decided 15/12/2026) never sit among the rows or at the top: pass them as `pinned` (`{ row, tone, onClick?, selected? }`), and `DataTable` draws them with the same columns under the rows, fixed at the bottom, the special ones first and the grand total last. `tone: 'total'` (a sum) takes the blue band, `tone: 'attention'` (something someone must act on, such as the leads nobody holds) the warning band; `summary` rows take the total colour. Sorting moves only the ordinary rows. The colours live in the `.ant-table-summary` rules of `index.css`; never tint such a row by hand. A list's table fills its card (`fill`, the default); a table inside a section, tab or dialog passes `fill={false}` and grows with its rows. Pages render their own `EmptyState`. Put `Pagination` right after `DataTable`: the pager joins the frame (`.data-grid + .table-pager`). Inside a `Card`, the card itself is the frame. Do not restyle antd per page; change `DataTable`, `AntdTheme` or the `.data-grid` rules in `index.css`.

Status columns (decided 16/12/2026, table layout B, like the GA's spreadsheet): a status fills its whole cell, never a badge inside it. Spread `statusCell(row => CellStatus | null, otherwise?, cell?)` from `lib/statusCell.tsx` into the column: it sets the cell's `onCell` class and renders `StatusText` (icon and label, so colour is never the only sign). Tones are `--color-cell-*` (blue, teal, green, orange, red, amber, violet) and the tier colours; `badgeStatus(tone, label)` maps a badge tone; `gray` leaves the cell white for the usual state or "nothing yet" (an active user, an unreached lead). Final outcomes take `strong`. `ok` is the usual good state in green text on white (an active policy). Shared kinds in `lib/statusCell.tsx`: `policyStatus`, `applicationStatus`, `stageStatus`, `yesNoStatus`, and `figureCell` for a count or amount that needs someone above zero (lapsed policies, unpaid premium); a premium day uses `DueDay` (past red, within 7 days amber). A row that needs someone now gets `rowTone={row => 'alert'}` on `DataTable` (a red tint, fixed columns included); a due time uses `DueDate` (red with an alarm when past, blue "Hôm nay HH:mm" today). Keep `Badge` for tags outside tables and for several tags in one cell (signals, roles). A new tone needs its token in every theme; `theme.test.ts` checks the contrast.

Column widths (decided 15/12/2026, owner): cells fit their content.

- A column is as wide as its content needs, no wider. Short values (dates, times, phone numbers, counts, codes, a status tag or the "not set" tag) get a column just wide enough for them, never a wide empty one.
- A short title (about three words, up to `ONE_LINE_TITLE` px) reads on one line: "Tổng lead", "Đã liên hệ", "Mới trong ngày". A longer title than its column's content folds onto two balanced lines ("Chưa liên hệ / sau 12 giờ") instead of widening the column; `.data-grid` headers wrap and balance by themselves (`text-wrap: balance`). For a column of short values such as counts, `titleWidth(title)` from `lib/columnWidth.ts` gives the room the title needs.
- A column of agent (employee) names shows every name whole, on one line: width from `fitColumn(names, { min })` in `lib/columnWidth.ts`, cells `whitespace-nowrap`, never `ellipsis` or `TruncatedText`. Measure every name the column can show (all of the GA's agents for a paged list, such as the lead facets), so the width does not change from page to page.
- Only free text (notes, progress, campaign or product names, addresses) may be cut with `ellipsis` or `TruncatedText`, which shows the whole text on hover.

## Behaviour

- Never show internal values to users: permission codes, enum values such as `PERMISSION_CHANGE`, or database ids. Add a label to the catalogue instead; codes users know from work, such as agent code and GA code, are fine.
- All visible text lives in `frontend/src/i18n/vi.json` (UI-1). API errors show through `errorMessage`, which maps codes to Vietnamese (UI-2).
- Confirm every action with a toast (Sonner, through `lib/toast.ts`) that says what happened to what, never a generic "saved": `toast.success(t('toast.leadUpdated', { name }))`. Messages live under `toast.*` in `vi.json`; an optional second argument is a line about what happens next, and it must be true, so check the API.
- Pick the kind by outcome: `success` it worked, `info` neutral (cancelled, copied, signed out), `warning` it worked but needs attention (partial import, account locked), `error` it failed. Errors stay inline inside a form or dialog; a page-level action with nowhere to show one uses `toast.error(t('toast.xFailed'), errorMessage(error))`. Never report the same error both ways.
- `RouteProgress` draws the NProgress bar for screen changes and first loads, so a page needs nothing extra. Keep `Spinner` for the content area.
- Destructive actions go through `ConfirmDialog`.
- Empty states explain the next step (UI-4). Dates use `formatDateTime`, which shows `dd/mm/yyyy HH:mm` in Vietnam time (DATA-2).
- Long forms use `<Dialog size="xl">` with `WIDE_FORM_GRID`, so they stay short. Reuse the field rules in `lib/validation.ts`, set `mode: 'onTouched'`, and check the same rule again in the DTO (`common/validators.ts` for dates).
- Forms use React Hook Form and Zod, with messages from the catalogue, labels through `Field`, and `aria-invalid` on inputs.
- Touch targets on phones are at least 44 px. Tables use fixed column widths and a `minWidth`, sized to their content as above, and `ellipsis` or `TruncatedText` on long free text only, so columns do not jump between pages. Wide tables scroll sideways inside their frame, or show stacked rows on phones as `UsersPage` does. The page itself must never scroll sideways.
- React effects use a block body. A browser API that returns a Promise, returned from an effect, once crashed the PoC (`requirement/25`).
- Motion: 200 ms `ease-out`, always with `motion-reduce:transition-none`. Keep elements mounted and fade them rather than adding or removing them mid-animation, so nothing jumps.
- Never use `dangerouslySetInnerHTML`.

Lists filter through `FilterBand` with a `FilterField` per control and `ClearFilters`; filter state lives in the URL.

**Filter validation (decided 15/12/2026).** Anyone can edit a URL, so a filter is read from it as untrusted and only a valid value is used or sent:

- A choice goes through `url.oneOf(name, allowed)`; a date range through `readDateRange` (`lib/dateRange.ts`), which drops a day that is not real (`isCalendarDate`, DATA-2) or is after the limit, and drops a pair whose end is before its start.
- A date range over what already happened uses `DateRangeFilter` (`components/DateRangeFilter.tsx`): "Từ ngày – Đến ngày" with `min` / `max` on both calendars (start ≤ end ≤ today) and quick picks that end today at the latest (`pastRange`). A typed day that breaks the rule is not applied and a `toast.warning` says why (`filter.date.*`). Either end may stay empty (open).
- A report period (RPT-4) may end after today but is real, in order and at most `REPORT_MAX_DAYS`: read it with `readPeriod`, which falls back to this month. A link from a period to the lead list cuts it at today (`untilToday`).
- Never send a filter value the API would refuse; the API checks again anyway (`ga-crm-feature`). A sortable column uses `DataTable`'s `sort`; only a non-default order goes in the URL, and changing it returns to page 1. Check every UI change at 1280 px and 375 px, and in the light and dark themes; see `ga-crm-verify`.
