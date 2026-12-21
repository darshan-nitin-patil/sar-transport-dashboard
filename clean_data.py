"""SAR Transport assignment: clean dataset.xlsx -> data.js + quality_stats.json
Every rule is documented in README Part B. Run: python clean_data.py dataset.xlsx
Requires pandas + openpyxl."""
import json, sys
import pandas as pd
from datetime import datetime

FX = {"INR": 1.0, "USD": 88.0, "AED": 24.0}  # stated assumption, see README
BRANCH_ZONE = {"Ahmedabad":"West","Mumbai":"West","Pune":"West","Delhi":"North",
 "Jaipur":"North","Ludhiana":"North","Bengaluru":"South","Chennai":"South",
 "Kochi":"South","Bhubaneswar":"East","Guwahati":"East","Kolkata":"East"}
NAME_FIX = {"priya nair":"Priya Nair","priya n":"Priya Nair","rahul sharma":"Rahul Sharma",
 "rahul  sharma":"Rahul Sharma","rahul s":"Rahul Sharma"}

def parse_date(v):
    """String cells are dd/mm/yyyy with day>12 (unambiguous).
    Datetime cells with day 9-12 are Excel mm/dd swaps of Sep-Dec dates
    (e.g. 09/10/2026 stored as 2026-09-10; 05/12/2026 stored as 2026-05-12) -> swap back."""
    if pd.isna(v): return None
    if isinstance(v, datetime):
        if v.day in (9, 10, 11, 12):
            return pd.Timestamp(v.year, v.day, v.month)
        return pd.Timestamp(v)
    return pd.to_datetime(v, format="%d/%m/%Y", errors="coerce")

def main(path="dataset.xlsx"):
    df = pd.read_excel(path, dtype=object)
    raw_rev = float(pd.to_numeric(df.revenue).sum())
    raw_cost = float(pd.to_numeric(df.cost).sum())
    stats = {"raw_rows": len(df), "raw_revenue_naive": raw_rev,
             "raw_gp_naive": raw_rev - raw_cost}
    # 1. exact duplicates
    dup = df.duplicated(keep="first")
    stats["exact_duplicates_removed"] = int(dup.sum())
    stats["duplicate_examples"] = df[dup].job_no.head(5).tolist()
    df = df[~dup].copy()
    # 2. dates
    swapped = 0
    for c in ["booking_date", "invoice_date", "payment_date"]:
        swapped += int(df[c].apply(lambda v: isinstance(v, datetime) and v.day in (9,10,11,12)).sum())
        df[c] = df[c].apply(parse_date)
    stats["dates_swapped_back"] = swapped
    # 3. salesperson variants
    before = df.salesperson.nunique()
    df["salesperson"] = df.salesperson.apply(
        lambda s: NAME_FIX.get(" ".join(str(s).lower().split()), str(s).strip()))
    stats["salesperson_variants"] = {"before": int(before), "after": int(df.salesperson.nunique())}
    # 4. branch->zone master
    wrong_zone = df.zone != df.branch.map(BRANCH_ZONE)
    stats["wrong_zone_rows"] = int(wrong_zone.sum())
    stats["wrong_zone_examples"] = df[wrong_zone].job_no.head(5).tolist()
    df["zone"] = df.branch.map(BRANCH_ZONE)
    # 5. money: FX + extra-zero correction
    df["rev"] = pd.to_numeric(df.revenue); df["cst"] = pd.to_numeric(df.cost)
    stats["currency_counts"] = df.currency.value_counts().to_dict()
    corrected = []
    for i, r in df.iterrows():
        if r.currency != "INR" or r.rev == 0: continue
        gp = (r.rev - r.cst) / r.rev
        if gp > 0.5 and 0 <= (r.rev/10 - r.cst) / (r.rev/10) <= 0.35:
            corrected.append({"job_no": r.job_no, "field": "revenue", "from": r.rev, "to": r.rev/10})
            df.at[i, "rev"] = r.rev / 10
        elif gp < -1 and 0 <= (r.rev - r.cst/10) / r.rev <= 0.35:
            corrected.append({"job_no": r.job_no, "field": "cost", "from": r.cst, "to": r.cst/10})
            df.at[i, "cst"] = r.cst / 10
    stats["extra_zero_corrected"] = corrected
    df["revenue_inr"] = df.rev * df.currency.map(FX)
    df["cost_inr"] = df.cst * df.currency.map(FX)
    # 6. flags / exceptions (kept, not silently dropped)
    asof = max(df.invoice_date.max(), df.payment_date.max())
    stats["as_of"] = str(asof.date())
    df["pay_days"] = (df.payment_date - df.invoice_date).dt.days
    df["unpaid_days"] = (asof - df.invoice_date).dt.days
    live = df[df.status != "Cancelled"]
    stats["cancelled_rows"] = int((df.status == "Cancelled").sum())
    stats["cancelled_with_revenue"] = df[(df.status=="Cancelled") & (df.rev>0)].job_no.tolist()
    stats["delivered_no_invoice"] = live[(live.status=="Delivered") & live.invoice_date.isna()].job_no.tolist()
    stats["invoice_before_booking"] = live[live.invoice_date < live.booking_date].job_no.tolist()
    stats["negative_margin"] = live[live.revenue_inr < live.cost_inr].job_no.tolist()
    stats["unpaid_over_60"] = int(((live.payment_date.isna()) & (live.unpaid_days > 60)).sum())
    stats["clean_rows"] = len(df); stats["live_rows"] = len(live)
    stats["clean_revenue_inr"] = float(live.revenue_inr.sum())
    stats["clean_gp_inr"] = float((live.revenue_inr - live.cost_inr).sum())
    stats["clean_gp_pct"] = stats["clean_gp_inr"] / stats["clean_revenue_inr"] * 100
    stats["avg_pay_days"] = float(live.pay_days.mean())
    stats["median_pay_days"] = float(live.pay_days.median())
    stats["paid_jobs"] = int(live.pay_days.notna().sum())
    out = []
    for _, r in df.iterrows():
        out.append({
            "job": r.job_no,
            "booking": str(r.booking_date.date()) if pd.notna(r.booking_date) else None,
            "month": r.booking_date.strftime("%Y-%m") if pd.notna(r.booking_date) else None,
            "branch": r.branch, "zone": r.zone, "salesperson": r.salesperson,
            "customer": r.customer, "mode": r["mode"], "direction": r.direction,
            "origin": r.origin, "destination": r.destination,
            "revenue": round(float(r.revenue_inr)), "cost": round(float(r.cost_inr)),
            "currency": r.currency,
            "invoice": str(r.invoice_date.date()) if pd.notna(r.invoice_date) else None,
            "payment": str(r.payment_date.date()) if pd.notna(r.payment_date) else None,
            "status": r.status,
            "payDays": None if pd.isna(r.pay_days) else int(r.pay_days),
            "unpaidDays": None if pd.isna(r.unpaid_days) else int(r.unpaid_days)})
    with open("data.js", "w") as f:
        f.write("const SHIPMENTS=" + json.dumps(out) + ";\n")
        f.write("const QUALITY=" + json.dumps(stats) + ";\n")
    with open("quality_stats.json", "w") as f:
        json.dump(stats, f, indent=1, default=str)
    print(json.dumps({k: v for k, v in stats.items() if not isinstance(v, list)}, indent=1, default=str))
    print("extra-zero:", len(corrected), "neg-margin:", len(stats["negative_margin"]))

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "dataset.xlsx")
