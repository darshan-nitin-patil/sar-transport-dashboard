"use strict";
const $ = id => document.getElementById(id);
const inr = n => "₹" + (Math.abs(n) >= 1e7 ? (n/1e7).toFixed(2) + " cr"
  : Math.abs(n) >= 1e5 ? (n/1e5).toFixed(1) + " L" : Math.round(n).toLocaleString("en-IN"));
const full = n => "₹" + Math.round(n).toLocaleString("en-IN");
const live = SHIPMENTS.filter(d => d.status !== "Cancelled");
const cancelled = SHIPMENTS.length - live.length;

/* ---------- tabs ---------- */
document.querySelectorAll(".tab").forEach(b => b.onclick = () => {
  document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x === b));
  ["dash","quality","crm"].forEach(t => $(t).classList.toggle("hidden", t !== b.dataset.tab));
});

/* ---------- filters ---------- */
const F = {month:"f-month", zone:"f-zone", branch:"f-branch", salesperson:"f-sales", mode:"f-mode", direction:"f-dir"};
for (const [key, id] of Object.entries(F)) {
  const vals = [...new Set(live.map(d => d[key]))].sort();
  $(id).innerHTML = `<option value="">All</option>` + vals.map(v =>
    `<option value="${v}">${key === "month" ? monthName(v) : v}</option>`).join("");
  $(id).onchange = render;
}
function monthName(m){ return new Date(m + "-02").toLocaleDateString("en-IN",{month:"short",year:"numeric"}); }
$("f-reset").onclick = () => { Object.values(F).forEach(id => $(id).value = ""); render(); };
function filtered(){ return live.filter(d => Object.entries(F).every(([k,id]) => !$(id).value || d[k] === $(id).value)); }

function agg(rows){
  const rev = rows.reduce((s,d)=>s+d.revenue,0), cost = rows.reduce((s,d)=>s+d.cost,0);
  const paid = rows.filter(d => d.payDays !== null);
  return {rev, gp: rev-cost, gpp: rev ? (rev-cost)/rev*100 : 0, jobs: rows.length,
    pay: paid.length ? paid.reduce((s,d)=>s+d.payDays,0)/paid.length : null, paid: paid.length};
}
function groupTable(rows, key){
  const g = {};
  rows.forEach(d => (g[d[key]] ??= []).push(d));
  const out = Object.entries(g).map(([name, r]) => ({name, ...agg(r)})).sort((a,b)=>b.rev-a.rev);
  const max = Math.max(...out.map(o=>o.rev), 1);
  return `<table><tr><th>${key}</th><th class="num">Jobs</th><th class="num">Revenue</th><th></th>
    <th class="num">GP</th><th class="num">GP %</th><th class="num">Avg pay days</th></tr>` +
    out.map(o => `<tr><td>${o.name}</td><td class="num">${o.jobs}</td>
      <td class="num" title="${full(o.rev)}">${inr(o.rev)}</td>
      <td><div class="bar"><i style="width:${o.rev/max*100}%"></i></div></td>
      <td class="num">${inr(o.gp)}</td><td class="num ${o.gpp<10?"warn":""}">${o.gpp.toFixed(1)}%</td>
      <td class="num">${o.pay===null?"—":o.pay.toFixed(0)}</td></tr>`).join("") + "</table>";
}

let excMode = "neg";
document.querySelectorAll("[data-exc]").forEach(b => b.onclick = () => {
  excMode = b.dataset.exc;
  document.querySelectorAll("[data-exc]").forEach(x => x.classList.toggle("active", x === b));
  renderExceptions(filtered());
});
function renderExceptions(rows){
  let list, head, row;
  if (excMode === "neg") {
    list = rows.filter(d => d.revenue < d.cost).sort((a,b)=>(a.revenue-a.cost)-(b.revenue-b.cost));
    head = "<th>Job</th><th>Customer</th><th>Branch</th><th>Salesperson</th><th>Status</th><th class='num'>Revenue</th><th class='num'>Cost</th><th class='num'>Loss</th>";
    row = d => `<td>${d.job}</td><td>${d.customer}</td><td>${d.branch}</td><td>${d.salesperson}</td><td>${d.status}</td>
      <td class="num">${full(d.revenue)}</td><td class="num">${full(d.cost)}</td><td class="num bad">${full(d.revenue-d.cost)}</td>`;
  } else if (excMode === "unpaid") {
    list = rows.filter(d => d.invoice && !d.payment && d.unpaidDays > 60)
               .sort((a,b)=>b.unpaidDays-a.unpaidDays);
    head = "<th>Job</th><th>Customer</th><th>Branch</th><th>Salesperson</th><th>Invoice</th><th class='num'>Days unpaid</th><th class='num'>Amount</th>";
    row = d => `<td>${d.job}</td><td>${d.customer}</td><td>${d.branch}</td><td>${d.salesperson}</td><td>${d.invoice}</td>
      <td class="num bad">${d.unpaidDays}</td><td class="num">${full(d.revenue)}</td>`;
  } else {
    list = rows.filter(d => d.status === "Delivered" && !d.invoice);
    head = "<th>Job</th><th>Customer</th><th>Branch</th><th>Salesperson</th><th>Booked</th><th class='num'>Revenue unbilled</th>";
    row = d => `<td>${d.job}</td><td>${d.customer}</td><td>${d.branch}</td><td>${d.salesperson}</td><td>${d.booking}</td>
      <td class="num warn">${full(d.revenue)}</td>`;
  }
  const shown = list.slice(0, 50);
  $("exceptions").innerHTML = `<p class="note">${list.length} jobs${list.length>50?" (showing first 50)":""} · unpaid age as of 15 Dec 2026</p>
    <table><tr>${head}</tr>${shown.map(d=>`<tr>${row(d)}</tr>`).join("") || "<tr><td>None in this filter.</td></tr>"}</table>`;
}

function render(){
  const rows = filtered(), a = agg(rows);
  $("scope-note").textContent = `${a.jobs} live jobs in view · ${cancelled} cancelled jobs excluded from all KPIs · USD/AED converted at ₹88 / ₹24 (see Data quality)`;
  $("kpis").innerHTML = [
    ["Revenue", inr(a.rev), full(a.rev)], ["Gross profit", inr(a.gp), full(a.gp)],
    ["GP %", a.gpp.toFixed(1) + "%", "revenue − cost"], ["Jobs", a.jobs, "excl. cancelled"],
    ["Avg invoice → payment", a.pay === null ? "—" : a.pay.toFixed(1) + " days", `over ${a.paid} paid jobs`],
  ].map(([l,v,d]) => `<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div><div class="d">${d}</div></div>`).join("");
  // monthly (ignores month filter so trend stays visible, respects the rest)
  const mrows = live.filter(d => Object.entries(F).every(([k,id]) => k==="month" || !$(id).value || d[k] === $(id).value));
  $("monthly").innerHTML = groupTable(mrows.map(d=>({...d, m: monthName(d.month)})), "m").replace("<th>m</th>","<th>Month</th>");
  $("zones").innerHTML = groupTable(rows, "zone");
  $("branches").innerHTML = groupTable(rows, "branch");
  $("sales").innerHTML = groupTable(rows, "salesperson");
  renderExceptions(rows);
}
render();

/* ---------- Part B: data quality page (from QUALITY stats) ---------- */
const q = QUALITY, li = a => a.slice(0,5).map(x=>`<code>${x}</code>`).join(", ");
$("quality").innerHTML = `<section class="card"><h2>Data quality report</h2>
<p>Raw file: <b>${q.raw_rows}</b> rows. After cleaning: <b>${q.clean_rows}</b> rows
(<b>${q.live_rows}</b> live + ${q.cancelled_rows} cancelled).</p>
<h3>Headline numbers: before vs after</h3>
<table><tr><th></th><th class="num">Naive (raw sum, as-is)</th><th class="num">Cleaned</th></tr>
<tr><td>Revenue</td><td class="num">${full(q.raw_revenue_naive)}</td><td class="num"><b>${full(q.clean_revenue_inr)}</b></td></tr>
<tr><td>Gross profit</td><td class="num">${full(q.raw_gp_naive)}</td><td class="num"><b>${full(q.clean_gp_inr)}</b> (${q.clean_gp_pct.toFixed(1)}%)</td></tr></table>
<p class="note">The naive sum counts duplicates and cancelled jobs, treats USD/AED amounts as rupees,
and includes extra-zero typos. Cleaning raises revenue mainly because 120 foreign-currency jobs were
under-counted by ~25–85×, partly offset by removing duplicates, cancelled revenue and extra zeros.</p>
<h3>Issues found, examples, and how each was handled</h3>
<table><tr><th>Issue</th><th class="num">Rows</th><th>Examples</th><th>Handling</th></tr>
<tr><td>Exact duplicate rows (same job_no, every field identical)</td><td class="num">${q.exact_duplicates_removed}</td><td>${li(q.duplicate_examples)}</td><td>Removed one copy — counting both double-counts revenue.</td></tr>
<tr><td>Excel swapped day/month in dates (dd/mm typed, stored as mm/dd; string cells all have day &gt; 12, proving the format)</td><td class="num">${q.dates_swapped_back} cells</td><td><code>09/10/2026</code> stored as 2026-09-10</td><td>Swapped back where day ∈ {9,10,11,12}. Without this, 467 invoices appear before booking and payment time is nonsense; after, avg payment is ${q.avg_pay_days.toFixed(1)} days.</td></tr>
<tr><td>Foreign currency amounts (USD ${q.currency_counts.USD}, AED ${q.currency_counts.AED}) far smaller than INR jobs</td><td class="num">${q.currency_counts.USD+q.currency_counts.AED}</td><td>median USD job ≈ $2,816 vs median INR job ≈ ₹2.09 L</td><td>Converted at stated assumption <b>USD ₹88, AED ₹24</b>. No rate was supplied — branches should confirm the booking-date rate.</td></tr>
<tr><td>Extra zero typed in revenue/cost (GP% of +91% or −700%)</td><td class="num">${q.extra_zero_corrected.length}</td><td>${q.extra_zero_corrected.slice(0,3).map(c=>`<code>${c.job_no}</code> ${c.field} ${full(c.from)}→${full(c.to)}`).join("<br>")}</td><td>Divided by 10 only where that brings GP% into the normal 0–35% band; listed here so finance can verify each one.</td></tr>
<tr><td>Cancelled jobs still carrying revenue</td><td class="num">${q.cancelled_with_revenue.length} of ${q.cancelled_rows} cancelled</td><td>${li(q.cancelled_with_revenue)}</td><td>All cancelled excluded from KPIs; these ${q.cancelled_with_revenue.length} flagged for branches (the other cancelled rows are ₹0).</td></tr>
<tr><td>Salesperson name variants (case / initials / double space)</td><td class="num">${q.salesperson_variants.before} → ${q.salesperson_variants.after} people</td><td><code>priya nair</code>, <code>Priya N</code>, <code>RAHUL SHARMA</code>, <code>Rahul S</code></td><td>Merged to Priya Nair / Rahul Sharma — otherwise their ranking is split.</td></tr>
<tr><td>Pune jobs tagged zone = North</td><td class="num">${q.wrong_zone_rows}</td><td>${li(q.wrong_zone_examples)}</td><td>Zone derived from a branch→zone master list, not the typed column.</td></tr>
<tr><td>Delivered but never invoiced</td><td class="num">${q.delivered_no_invoice.length}</td><td>${li(q.delivered_no_invoice)}</td><td>Kept in revenue, shown in Exceptions — unbilled revenue is a collections risk.</td></tr>
<tr><td>Invoice date before booking date (after date repair)</td><td class="num">${q.invoice_before_booking.length}</td><td>${li(q.invoice_before_booking)}</td><td>Flagged, not guessed; revenue kept, dates sent back to branches.</td></tr>
<tr><td>Negative-margin jobs (genuine, after extra-zero fix)</td><td class="num">${q.negative_margin.length}</td><td>${li(q.negative_margin)}</td><td>Kept and shown in Exceptions — hiding losses would flatter GP.</td></tr>
<tr><td>Invoices unpaid &gt; 60 days at 15 Dec 2026</td><td class="num">${q.unpaid_over_60}</td><td>see Exceptions tab</td><td>Kept; aged from invoice date to the latest date in the data.</td></tr>
</table>
<h3>Send back to branches to fix at source</h3>
<ul><li>Enter dates in one format (ISO yyyy-mm-dd) or use a form with a date picker — the day/month swap is the single biggest risk.</li>
<li>Record the INR amount and exchange rate used for USD/AED jobs at booking.</li>
<li>Confirm the ${q.extra_zero_corrected.length} extra-zero amounts and the ${q.cancelled_with_revenue.length} cancelled-with-revenue jobs.</li>
<li>Pick salesperson and zone from dropdowns (master lists), never free text.</li>
<li>Invoice every delivered job; explain the ${q.invoice_before_booking.length} invoice-before-booking rows.</li></ul>
</section>`;

/* ---------- Part C: enquiry tracker (localStorage) ---------- */
const KEY = "sar-enquiries-v1";
const todayStr = () => new Date().toISOString().slice(0,10);
let enquiries = JSON.parse(localStorage.getItem(KEY) || "null");
if (!enquiries) {  // first visit: 2 sample rows so due/overdue is visible; deletable
  const t = new Date(), iso = d => d.toISOString().slice(0,10);
  enquiries = [
    {id:1, customer:"Sample — Lotus Foods Pvt Ltd", contact:"", mode:"Sea", origin:"INNSA", destination:"NLRTM", volume:"4 TEU/month", followup: iso(t), stage:"Quoted"},
    {id:2, customer:"Sample — Global Steel Pvt Ltd", contact:"", mode:"Air", origin:"BOM", destination:"DXB", volume:"500 kg/week", followup: iso(new Date(t-864e5*2)), stage:"New"}];
  save();
}
function save(){ localStorage.setItem(KEY, JSON.stringify(enquiries)); }
$("enq-form").onsubmit = e => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  enquiries.unshift({id: Date.now(), stage: "New", ...f});
  save(); e.target.reset(); renderCrm();
};
window.setStage = (id, stage) => { enquiries.find(x=>x.id===id).stage = stage; save(); renderCrm(); };
window.delEnq = id => { enquiries = enquiries.filter(x=>x.id!==id); save(); renderCrm(); };
function enqTable(list){
  if (!list.length) return "<p class='note'>Nothing here.</p>";
  return `<table><tr><th>Customer</th><th>Contact</th><th>Mode</th><th>Route</th><th>Volume</th><th>Follow-up</th><th>Stage</th><th></th></tr>` +
   list.map(x => { const od = x.followup < todayStr() && !["Won","Lost"].includes(x.stage);
     return `<tr><td>${x.customer}</td><td>${x.contact||"—"}</td><td>${x.mode}</td>
     <td>${x.origin||"?"} → ${x.destination||"?"}</td><td>${x.volume||"—"}</td>
     <td class="${od?"bad":x.followup===todayStr()?"warn":""}">${x.followup}${od?" (overdue)":x.followup===todayStr()?" (today)":""}</td>
     <td><span class="stage ${x.stage}">${x.stage}</span></td>
     <td><select onchange="setStage(${x.id},this.value)">${["New","Quoted","Won","Lost"].map(s=>`<option ${s===x.stage?"selected":""}>${s}</option>`).join("")}</select>
     <button onclick="delEnq(${x.id})" title="Delete">✕</button></td></tr>`; }).join("") + "</table>";
}
function renderCrm(){
  const open = enquiries.filter(x => !["Won","Lost"].includes(x.stage));
  const due = open.filter(x => x.followup <= todayStr()).sort((a,b)=>a.followup.localeCompare(b.followup));
  $("crm-kpis").innerHTML = [["Open enquiries", open.length],["Due today", open.filter(x=>x.followup===todayStr()).length],
    ["Overdue", open.filter(x=>x.followup<todayStr()).length],["Won", enquiries.filter(x=>x.stage==="Won").length]]
    .map(([l,v])=>`<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div></div>`).join("");
  $("crm-due").innerHTML = enqTable(due);
  $("crm-list").innerHTML = enqTable([...enquiries].sort((a,b)=>a.followup.localeCompare(b.followup)));
}
renderCrm();
