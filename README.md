# SAR Transport — Sales & Operations Dashboard + Enquiry Tracker

Take-home assignment: Part A dashboard, Part B data-quality report (in the app, "Data quality" tab),
Part C enquiry tracker. Plain HTML/CSS/JS, no build step, no dependencies — deploys to any static host.

## Run it
Open `index.html`, or serve the folder: `python3 -m http.server` then http://localhost:8000.
To regenerate the cleaned data from the supplied spreadsheet:
`pip install pandas openpyxl && python clean_data.py dataset.xlsx` (writes `data.js` + `quality_stats.json`).

## Headline numbers (cleaned, live jobs only)
- Revenue **₹35.51 cr**, Gross profit **₹5.42 cr**, GP **15.3%**, **1,385** jobs (115 cancelled excluded)
- Average invoice → payment **42.7 days** (449 paid jobs, median 41)
- Exceptions: 15 negative-margin, 175 invoices unpaid > 60 days (as of 15 Dec 2026, the latest date in the data), 18 delivered-but-uninvoiced

## Key decisions & trade-offs
- **Cancelled jobs excluded from every KPI** (shown as a count). Including them would flatter revenue;
  10 of them still carry revenue, which is flagged for branches instead of silently counted.
- **Currency**: USD/AED jobs (120 rows) converted at a stated assumption, **USD ₹88 / AED ₹24**,
  because no rate was supplied. Their raw amounts (median ≈ $2,816) are clearly not rupees.
  In production I'd store the booking-date rate per job.
- **Extra-zero typos corrected, not dropped**: 9 rows had GP% of +91% or −700%; dividing the
  offending field by 10 lands GP% in the normal band. Each is listed in the report for finance to verify.
- **Dates repaired, not guessed**: string cells are all dd/mm with day > 12, proving the intended
  format; Excel had swapped day/month for day ≤ 12. Swapping those back turns 467 "invoice before
  booking" rows into 11 and makes payment time a sane 42.7 days.
- **Static site + localStorage** for speed of delivery; data is baked into `data.js` by the cleaning
  script so the numbers are reproducible and auditable.

## Part B — data quality (summary; full report with examples is in the app)
Raw 1,530 rows → 1,500 after removing 30 exact duplicates → 1,385 live.
Naive raw sum: revenue ₹34.30 cr, GP ₹4.86 cr. Cleaned: **₹35.51 cr / ₹5.42 cr**.
Cleaning *raises* revenue because foreign-currency jobs were under-counted 25–85× in the naive sum,
partly offset by removing duplicates, cancelled revenue and extra zeros.
Issues: exact duplicates (30); day/month-swapped dates (1,293 cells); USD/AED amounts (120);
extra-zero amounts (9); cancelled-with-revenue (10); salesperson name variants (30 spellings → 24 people);
Pune tagged North zone (6, zone now derived from branch master); delivered-uninvoiced (18);
invoice-before-booking (11, flagged); genuine negative margin (15, kept and shown).
Fix at source: ISO date entry/date picker, record FX rate per job, dropdowns for salesperson/zone,
confirm extra-zero and cancelled-with-revenue rows, invoice every delivered job.

## Part C — enquiry tracker & login approach
Add enquiries (customer, contact, mode, origin, destination, expected volume, follow-up date),
move New → Quoted → Won/Lost, due-today/overdue list. Persists in `localStorage` for this demo.
**Production**: Supabase (Postgres + Auth). Each salesperson signs in (email magic link or SSO);
an `owner_id` column on enquiries plus Row-Level Security policies (`owner_id = auth.uid()`) mean
the database itself only returns their own rows — not just hidden in the UI. Zonal heads get a
separate role/policy to read their zone's enquiries. Follow-up reminders via a daily scheduled job.

## With another week
Real backend + login (above); booking-date FX rates; drill-down from any KPI/exception to the job list;
collections ageing buckets (0–30/31–60/61–90/90+) with amount at risk; branch data-entry form with
validation so the Part B issues stop happening; tests around the cleaning rules.

## AI log (honest)
AI tools were used heavily, as encouraged — for data exploration, the cleaning script, and the app code.
Important prompts (paraphrased):
1. "Profile every column of this dataset: types, nulls, value counts, duplicates, currency and status breakdowns."
2. "Booking dates span Jan–Dec but the brief says 3 months, and string dates all have day > 12 — test whether Excel swapped day/month."
3. "Find revenue/cost outliers and check whether dividing by 10 makes GP% normal."
4. "Build a static dashboard: KPI cards, month/zone/branch/salesperson/mode/direction filters, zone/branch/salesperson tables, exceptions; plus a localStorage enquiry tracker."
5. "Write the data-quality report from the actual cleaning statistics, with example job numbers."

Where the AI got it wrong, and how it was caught:
1. **December dates**: the first cleaning rule swapped back only day 9/10/11, treating day 12 as genuine
   December. Result: 95 payments *before* their invoice and average payment time of 3.8 days — obviously
   wrong. Checking examples (05/12 stored as 2026-05-12) showed December was swapped too; fixing the rule
   gave 42.7 days and zero negative payment times.
2. **Currency conversion**: the AI initially summed revenue as-is, which treats a $2,816 job as ₹2,816.
   Comparing median job size by currency exposed it. The fix still needs an assumed rate (₹88/₹24) —
   that assumption is stated in the app rather than hidden, because the data doesn't contain the true rate.
3. It also first counted cancelled jobs in revenue; the 10 cancelled-with-revenue rows showed why
   status must be handled explicitly.
