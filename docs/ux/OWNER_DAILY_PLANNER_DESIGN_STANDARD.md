# Energy With Mark — Single owner experience and daily planner standard
Authoritative UI baseline established 9 November 2026. Apply to existing Production app only: `https://energywithmark.com.au/crm/`, branch `clean-slate-pages`. No second app or duplicate CRM.

## What Today is
Today is a **personal daily planner**. It contains every current saved job that actually requires the owner to perform an action, plus verified Google Calendar commitments and explicitly entered personal tasks. A typical weekday is 08:30–16:30 Australia/Melbourne with a protected 45-minute lunch. Weekend/evening work is exceptional, but the actual day never silently switches to tomorrow after 16:30. Unfinished tasks remain outstanding until a genuine completion or postponement is recorded.

### Information hierarchy (use this order everywhere)
1. One plain-language page title.
2. One next action with its time and an obvious primary button.
3. Time-ordered work and fixed commitments. **All** personal jobs are discoverable, including work without a free time slot.
4. One simple add/postpone action when appropriate.
5. Upcoming jobs and optional details collapsed and out of the way.

No marketing planning calendars, specialist-agent reports, technical errors, metrics or platform dashboards on Today. Those belong in Content, My Business or specialist/admin areas. Do not suppress real permission or customer decisions when data exists; if a source is unavailable, say the list may be incomplete.

### One job, one page
When the owner opens a job, show exactly what they must do, the correct existing data/files/instructions, one suitable action and a clear next-stage link. Never require a user to manage technical status, upload a second receipt, re-run ChatGPT QA, navigate nested forms or confirm completion that was not truly verified. A manual personal-task completion is **owner-reported**; the real customer/email/provider workflows require their own authoritative confirmation. Opening a job never implies consent, sending, booking, approving, publishing or payment.

## Source of truth and scheduling
- Customer commitments and milestones: existing D1 CRM and native guided workflows.
- Social content approval/publication: immutable exact owner-approved post and provider readback, not a calendar proposal.
- Personal tasks: private owner-only R2 `owner/personal-planner/v1/` entries, not Google Calendar events.
- Calendar: one Google Calendar. Read verified busy/appointments; never invent confirmed details if only busy data exists.
- Work-time suggestions are **not** bookings. If Calendar is unavailable, show times as **provisional** and disclose appointment conflicts are unknown. Don't assign those times as confirmed meetings.
- Preserve current CRM workflow, never duplicate or change external appointments, emails, posts, approvals, proposals, payments or customer records without exact authorisation.
- The known synthetic audit enquiry `EWM-AUDIT-TEST-001` must not enter the personal planner, but the existing historical audit data remains intact.

## Shared design system
Use shared tokens from `crm/owner-simple.css`: deep navy `#092b3d`, muted teal `#176a62`, subtle lime `#d4eb43`, white cards, cool grey background `#f1f5f7`, readable dark ink `#14324a`. Lime is a restrained brand accent, not a decorative warning or every-button colour.
- Body text at least 16 px; clear headings and short Grade 5–7 Australian English.
- Comfortable touch controls approximately 46 px minimum, visible focus styles, readable contrast and restrained borders.
- One clear primary action; secondary options belong behind a small menu/details panel when possible.
- Responsive on 320 px and 390 px without sideways scrolling, clipped instructions or inaccessible buttons.
- Clear message on save/complete/postpone. Buttons never claim provider confirmation until actual source verifies.
- Navigation stays simple: Today, Customers, Content, My Business, More.
- No generic KPI cards or monitoring lists on every page. My Business is the overview, Today is personal work.
- Avoid imposing global CSS on complex legacy specialist forms until each is visually and functionally verified. Apply this standard section by section using shared tokens/classes; preserve underlying workflow permissions and tests.

## Acceptance
Ready = built and tested. In Use = an actual owner task, genuine save/readback and next-job transition. Operational = the daily planner consistently surfaces all genuinely actionable source records, respects the Calendar, carries unfinished work and proves completion via the authoritative workflow, including mobile. Passing unit tests alone does not prove Operational status.
