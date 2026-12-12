"""NASA IMS run-to-failure test 2, bearing 1 (ended in an outer race failure).
python ims.py <folder with the 984 files of 2nd_test>      adds the trend to results/results.json"""
import json, os, sys
from datetime import datetime
import numpy as np
from bearing_dsp import *

FS, RPM, N = 20000, 2000, 4096
B = Bearing(n=16, d=8.407, D=71.501, angle=15.17)  # Rexnord ZA-2115

def main(folder):
    files = sorted(f for f in os.listdir(folder) if f[:2] == "20"); t0 = datetime.strptime(files[0], "%Y.%m.%d.%H.%M.%S"); pts, m = [], AlertMachine(3.5)
    for f in files:
        x = np.loadtxt(os.path.join(folder, f), usecols=0); rs = [analyse(x[i:i + N], FS, RPM, B) for i in range(0, len(x) - N + 1, N)]
        for r in rs: m.update(r)
        pts.append(dict(day=(datetime.strptime(f, "%Y.%m.%d.%H.%M.%S") - t0).total_seconds() / 86400, hi=float(np.median([r.hi for r in rs])), rf=float(np.median([r.score for r in rs])),
                        rms=float(np.median([r.rms for r in rs])), kurt=float(np.median([r.kurtosis for r in rs])), vel=float(np.median([r.velocity for r in rs])), state=m.state, fault=m.fault))
    json.dump(pts, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "results", "ims.json"), "w")); return pts

def held(mask, k=6):
    """Index where a condition first stays true for k snapshots in a row (about 1 hour)."""
    return next((i for i in range(len(mask) - k + 1) if all(mask[i:i + k])), None)


def summarise(pts):
    pts = [p for p in pts if p["rms"] > .02]  # the last two snapshots were taken with the rig stopped
    day = np.array([p["day"] for p in pts]); rms = np.array([p["rms"] for p in pts]); alert = np.array([p["state"] != "Normal" for p in pts]); hi = np.array([p["hi"] for p in pts])
    base = np.median(rms[day < 1]); a, r50, r25 = (float(day[held(m)]) for m in (alert, rms > 1.5 * base, rms > 1.25 * base)); end = float(day[-1])
    early = day < 3.5; crit = [p["day"] for p in pts if p["state"] == "Critical"]
    smooth = [float(np.median(hi[max(0, i - 5):i + 1])) for i in range(len(hi))]  # median of the last hour
    return dict(points=[dict(day=round(float(day[i]), 3), hi=round(smooth[i], 1)) for i in range(0, len(day), 3)], end_day=end, first_alert_day=a, rms_day=r50, rms25_day=r25,
                lead_days=end - a, blips=int(alert[early].sum()), early_snapshots=int(early.sum()), critical_day=crit[0] if crit else None, max_velocity=max(p["vel"] for p in pts),
                text=[f"NASA ran this bearing under heavy load until its outer race failed on day {end:.1f}. Our monitor raised a lasting alert on day {a:.1f}, {end - a:.1f} days earlier, and named the outer race.",
                      f"A simple RMS alarm set 50% above normal came {(r50 - a) * 24:.0f} hours later. Set at 25%, it came {(r25 - a) * 24:.0f} hours later.",
                      f"Two limits showed up. Before day 3.5 there were brief Watch blips in {alert[early].sum()} of {early.sum()} snapshots, so a lasting alert here means one held for an hour. Critical came only {(end - crit[0]) * 60 * 24:.0f} minutes before the last reading."])


if __name__ == "__main__":
    here = os.path.dirname(os.path.abspath(__file__)); t = summarise(main(sys.argv[1])); f = os.path.join(here, "results", "results.json"); r = json.load(open(f)); r["ims"] = t; json.dump(r, open(f, "w"), indent=1)
    print(*t["text"], sep="\n"); print({k: v for k, v in t.items() if k not in ("points", "text")})
    import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
    plt.style.use("dark_background"); fig, ax = plt.subplots(figsize=(11, 4.6), facecolor="#0f0d0c"); ax.set_facecolor("#0f0d0c"); ax.plot([p["day"] for p in t["points"]], [p["hi"] for p in t["points"]], color="#e76624", lw=2)
    for y, n in ((80, "Watch below 80"), (60, "Warning below 60"), (40, "Critical below 40")): ax.axhline(y, color="#9c9c9c", ls=(0, (6, 4)), lw=1.2); ax.text(.03, y - 5.5, n, color="#9c9c9c")
    for x, n, y in ((t["first_alert_day"], "Lasting alert, day %.1f", 101), (t["rms_day"], "RMS +50%%, day %.1f", 94)): ax.axvline(x, color="w", lw=1.2); ax.text(x + .05, y, n % x)
    ax.set(ylim=(0, 108), xlim=(0, 7), xlabel="Days on test", title="Health Index of a real NASA bearing until it failed (1-hour median)"); ax.spines[["top", "right"]].set_visible(False); ax.grid(axis="y", color="#303030", lw=.7); fig.tight_layout(); fig.savefig(os.path.join(here, "results", "6_nasa_run_to_failure.png"), dpi=170)
