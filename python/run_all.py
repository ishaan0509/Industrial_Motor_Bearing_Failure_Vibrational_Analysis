"""Run every simulation. Writes results/results.json and results/*.png.   python run_all.py"""
import json, os, sys, time
import numpy as np, scipy.signal as ss
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
import cwru
from bearing_dsp import *
from synth import motor

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "results"); os.makedirs(OUT, exist_ok=True)
FS, N = 12000, 4096
BLUE, ORANGE, AQUA, INK, MUTED, GRID, BG = "#338ced", "#e76624", "#00a888", "#efefef", "#9c9c9c", "#303030", "#0d0d0d"
plt.rcParams.update({"figure.facecolor": BG, "axes.facecolor": BG, "savefig.facecolor": BG, "text.color": INK,
    "axes.labelcolor": MUTED, "xtick.color": MUTED, "ytick.color": MUTED, "axes.edgecolor": "#474747", "grid.color": GRID,
    "axes.grid": True, "axes.spines.top": False, "axes.spines.right": False, "font.size": 12, "axes.titlesize": 13,
    "axes.titlelocation": "left", "legend.frameon": False, "font.family": ["Arial", "DejaVu Sans"], "lines.linewidth": 2})
R = {"settings": {"fs": FS, "window": N, "window_ms": N / FS * 1e3, "bin_hz": FS / N}}


def save(fig, name):
    fig.tight_layout(); fig.savefig(os.path.join(OUT, name + ".png"), dpi=200); plt.close(fig)


def label(key): return key[0] if key[0] == "Healthy" else f"{key[0]} {key[1]:.3f}\""


def windows(x, n=N): return [x[i:i + n] for i in range(0, len(x) - n + 1, n)]


def decisions(res, cutoff):
    m, out = AlertMachine(cutoff), []
    for i, r in enumerate(res):
        m.update(r)
        if i >= m.span - 1: out.append((m.state, m.fault))
    return out


# 1 bearing kinematics
R["kinematics"] = {str(rpm): {k: round(v, 2) for k, v in fault_frequencies(rpm).items()} for rpm in (1797, 1772, 1750, 1730)}

# 3, 5, 8 real recordings: every condition, severity and load
runs = {k: [[analyse(w, FS, rpm) for w in windows(x)] for x, rpm in (cwru.load(*k, hp) for hp in range(4))] for k in cwru.FILES}
R["severity"] = []
for k, loads in runs.items():
    w = [r for l in loads for r in l]; want = cwru.TRUTH.get(k[0])
    row = {"name": label(k), "fault": k[0], "severity_in": k[1], "windows": len(w),
           **{a: round(float(np.median([getattr(r, a) for r in w])), 3) for a in ("rms", "kurtosis", "crest", "velocity", "score", "hi")}}
    row["zone"] = iso_zone(row["velocity"])
    for c in (3.0, 3.5):
        d = [x for l in loads for x in decisions(l, c)]
        row["decisions"] = len(d)
        row[f"alarm_{c}"] = round(np.mean([s != "Normal" for s, _ in d]), 4)
        row[f"correct_{c}"] = round(np.mean([f == want for _, f in d]), 4)
    R["severity"].append(row)

cuts = [1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 8, 10]
faulty, race = [k for k in runs if k[0] != "Healthy"], [k for k in runs if k[0] in ("Outer", "Inner")]
R["roc"] = []
for c in cuts:
    one = lambda ks: np.mean([r.score >= c for k in ks for l in runs[k] for r in l])
    three = lambda ks: np.mean([s != "Normal" for k in ks for l in runs[k] for s, _ in decisions(l, c)])
    h = [("Healthy", 0.0)]
    R["roc"].append(dict(cutoff=c, single_fa=one(h), single_race=one(race), single_all=one(faulty),
                         voted_fa=three(h), voted_race=three(race), voted_all=three(faulty)))
conf = {t: {p: 0 for p in ("None", *FAULTS)} for t in ("Healthy", "Outer", "Inner", "Ball")}
for k, loads in runs.items():
    for l in loads:
        for s, f in decisions(l, 3.5): conf[k[0]][f or "None"] += 1
R["confusion"] = conf

# 4 raw FFT vs envelope spectrum
fig, ax = plt.subplots(2, 3, figsize=(15, 7))
for j, (k, mark) in enumerate(((("Healthy", 0.0), None), (("Outer", .007), "BPFO"), (("Inner", .007), "BPFI"))):
    x, rpm = cwru.load(*k); r = analyse(x[:16384], FS, rpm, keep=True); a = r.arrays
    m = a["f"] <= 500
    ax[0, j].plot(a["f"][m], a["raw"][m] * 1e3, color=BLUE, lw=1.3); ax[0, j].set_title(f"{label(k)}: raw FFT")
    m = a["fe"] <= 500
    ax[1, j].plot(a["fe"][m], a["me"][m] * 1e3, color=ORANGE, lw=1.3); ax[1, j].set_title(f"{label(k)}: envelope spectrum")
    ax[1, j].set_xlabel("Frequency (Hz)")
    top = ax[1, j].get_ylim()[1] * 1.15; ax[1, j].set_ylim(0, top)
    for i_, q in enumerate([mark] if mark else ["BPFO", "BPFI"]):
        for row in (0, 1): ax[row, j].axvline(a["ff"][q], color=MUTED, ls=(0, (6, 4)), lw=1.2)
        ax[1, j].text(a["ff"][q] + 6, top * (.97 - .08 * i_), f"{q} {a['ff'][q]:.1f} Hz", color=INK, fontsize=11)
ax[0, 0].set_ylabel("Amplitude (mg)"); ax[1, 0].set_ylabel("Amplitude (mg)")
save(fig, "1_raw_vs_envelope")

# 6 run to failure (synthetic)
days, st, M = np.linspace(0, 100, 101), [], AlertMachine()
for i, p in enumerate(days):
    g = max(0, (p - 30) / 70)
    rs = [analyse(motor(N, fault="BPFO" if p > 30 else None, severity=.9 * g ** 1.5, wear=.22 * max(0, (p - 75) / 25) ** 2, seed=1000 + 7 * i + s), FS, 1797) for s in range(5)]
    for r in rs: M.update(r)
    st.append(dict(life=p, hi=float(np.median([r.hi for r in rs])), rf=float(np.median([r.score for r in rs])),
                   velocity=float(np.median([r.velocity for r in rs])), state=M.state))
first = lambda f: next((s["life"] for s in st if f(s)), None)
R["trend"] = {"points": st, "first_alert": first(lambda s: s["state"] != "Normal"), "iso_c": first(lambda s: s["velocity"] > 2.8),
              "iso_d": first(lambda s: s["velocity"] > 4.5), "critical": first(lambda s: s["state"] == "Critical")}
fig, ax = plt.subplots(2, 1, figsize=(11, 7), sharex=True)
ax[0].plot(days, [s["hi"] for s in st], color=ORANGE); ax[0].set_ylim(0, 105); ax[0].set_title("Health Index (simulated run to failure)")
for y, t in ((80, "Watch below 80"), (60, "Warning below 60"), (40, "Critical below 40")):
    ax[0].axhline(y, color=MUTED, ls=(0, (6, 4)), lw=1.2); ax[0].text(1, y + 1.5, t, color=MUTED, fontsize=10)
ax[1].plot(days, [s["velocity"] for s in st], color=BLUE); ax[1].set_title("ISO 20816-3 velocity (mm/s RMS)"); ax[1].set_xlabel("Bearing life used (%)")
for y, t in zip(ISO_ZONES, ("Zone B above 1.4", "Zone C above 2.8", "Zone D above 4.5")):
    ax[1].axhline(y, color=MUTED, ls=(0, (6, 4)), lw=1.2); ax[1].text(1, y + .08, t, color=MUTED, fontsize=10)
for a_, when, t in ((ax[0], R["trend"]["first_alert"], "First alert"), (ax[1], R["trend"]["iso_c"], "Zone C reached")):
    if when is not None: a_.axvline(when, color=INK, lw=1.2); a_.text(when - 1, a_.get_ylim()[1] * .9, f"{t}: {when:.0f}%", color=INK, ha="right")
save(fig, "2_health_trend")

# 7 noise robustness on real recordings
snrs, rng = [20, 10, 5, 0, -5, -10, -15], np.random.default_rng(1); R["noise"] = {"snr": snrs}
for k in (("Outer", .007), ("Inner", .007), ("Inner", .021), ("Outer", .021)):
    line = []
    for s in snrs:
        d = []
        for hp in range(4):
            x, rpm = cwru.load(*k, hp); x = x + x.std() * 10 ** (-s / 20) * rng.standard_normal(len(x))
            d += decisions([analyse(w, FS, rpm) for w in windows(x)], 3.5)
        line.append(round(float(np.mean([f == cwru.TRUTH[k[0]] for _, f in d])) * 100, 1))
    R["noise"][label(k)] = line
fig, ax = plt.subplots(figsize=(9, 5.2))
for k, c in (('Outer 0.007"', ORANGE), ('Inner 0.007"', BLUE), ('Inner 0.021"', AQUA)):
    ax.plot(snrs, R["noise"][k], color=c, marker="o", ms=8, mec=BG, mew=2, label=k)
ax.invert_xaxis(); ax.set_ylim(-3, 106); ax.legend(); ax.set_xlabel("Signal-to-noise ratio (dB), noisier to the right"); ax.set_ylabel("Correct fault named (%)")
ax.set_title("Real CWRU faults with added white noise, 3-of-5 rule"); save(fig, "3_noise")

# 8 plot
fig, ax = plt.subplots(figsize=(9, 5.2))
for key, c, t in (("voted_race", ORANGE, "Race faults detected, 3-of-5"), ("single_race", BLUE, "Race faults detected, single window"), ("single_fa", AQUA, "False alarms, single window")):
    ax.plot(cuts, [100 * r[key] for r in R["roc"]], color=c, label=t)
ax.plot(cuts, [100 * r["voted_fa"] for r in R["roc"]], color=INK, label="False alarms, 3-of-5")
ax.axvline(3.5, color=MUTED, ls=(0, (6, 4)), lw=1.2); ax.text(3.6, 66, "Cutoff 3.5", color=MUTED)
ax.set_xlabel("Rf cutoff"); ax.set_ylabel("Windows (%)"); ax.legend(loc="upper left", bbox_to_anchor=(.42, .48), fontsize=10); ax.set_title("Detection and false alarms, CWRU"); save(fig, "4_thresholds")

fig, ax = plt.subplots(figsize=(11, 5)); rows = R["severity"]; y = np.arange(len(rows))
ax.barh(y, [100 * r["alarm_3.5"] for r in rows], height=.55, color=ORANGE, zorder=3); ax.set_yticks(y, [r["name"] for r in rows]); ax.invert_yaxis()
for i, r in enumerate(rows): ax.text(100 * r["alarm_3.5"] + 1, i, f"{100 * r['alarm_3.5']:.0f}%", va="center", color=INK)
ax.grid(axis="y", visible=False); ax.set_xlim(0, 108); ax.set_xlabel("Decisions that raised an alert (%)"); ax.set_title("Alert rate on real recordings (Healthy should be 0)"); save(fig, "5_severity")

# 9 start-up masking (synthetic): healthy motor whose 100 Hz inrush torque shake fades over the 2 s run-up
def startup(mask):
    n, false = 12 * N, 0
    for s in range(30):
        ramp = np.minimum(1, np.arange(n) / (6 * N)); rpm = 1797 * np.maximum(ramp, .05)
        x = motor(n, rpm=rpm, seed=s) + (.5 + .02 * s) * (1 - ramp) ** .5 * np.sin(2 * np.pi * 100 * np.arange(n) / FS)
        m, hit = AlertMachine(), False
        for i, w in enumerate(windows(x)):
            m.update(analyse(w, FS, float(rpm[i * N:i * N + N].mean())), starting=mask and ramp[i * N] < 1); hit |= m.state == "Critical"
        false += hit
    return false / 30
R["startup"] = {"runs": 30, "false_trip_unmasked": startup(False), "false_trip_masked": startup(True)}

# 10 variable speed
R["vfd"] = []
for rpm in range(900, 1801, 100):
    det = {"tracked": [], "fixed": []}
    for s in range(12):
        x = motor(N, rpm=rpm, fault="BPFO", severity=.35, seed=50 + s)
        for m, assumed in (("tracked", rpm), ("fixed", 1800)):
            r = analyse(x, FS, assumed); det[m].append(r.score >= 3.5 and r.fault == "BPFO")
    R["vfd"].append(dict(rpm=rpm, **{m: float(np.mean(v)) * 100 for m, v in det.items()}))

# 11 fixed point: every buffer rounded to 16 bits with a shared block exponent
def q(x, bits=16):
    e = 2.0 ** np.ceil(np.log2(np.abs(x).max() + 1e-30)); s = 2 ** (bits - 1); return np.clip(np.round(x / e * s), -s, s - 1) / s * e
def analyse_fixed(x, rpm, bits):
    x = np.clip(np.round(x / 16 * 32768), -32768, 32767) / 32768 * 16   # IIS3DWB, 16-bit at +-16 g
    x = q(x - x.mean(), bits); ys = [q(bandpass(x, FS, b), bits) for b in sub_bands(FS)]
    env = q(envelope(ys[int(np.argmax([excess_kurtosis(y) for y in ys]))]), bits); fe, me = spectrum(env, FS); me = q(me, bits)
    ff = fault_frequencies(rpm); rf = {k: fault_ratio(fe, me, ff[k])[0] for k in FAULTS}; f = max(rf, key=rf.get); return f, rf[f]
R["fixed"] = {}
for bits in (16, 12, 8):
    err, agree = [], []
    for k in runs:
        for hp in range(4):
            x, rpm = cwru.load(*k, hp)
            for w, r in zip(windows(x), runs[k][hp]):
                f, v = analyse_fixed(w, rpm, bits); err.append(abs(v - r.score) / r.score); agree.append((v >= 3.5) == (r.score >= 3.5) and (f == r.fault or r.score < 3.5))
    R["fixed"][str(bits)] = dict(median_rf_error_pct=100 * float(np.median(err)), same_decision_pct=100 * float(np.mean(agree)), windows=len(err))
biquad, fft = 4 * 2 * 2 * 5 * N, 4 * (N // 2) * 12 * 4
macs = biquad + fft + 8 * N
R["mcu"] = dict(multiplies=macs, est_ms_480mhz=macs * 5 / 480e6 * 1e3, est_ms_240mhz=macs * 8 / 240e6 * 1e3, sram_kb=5 * N * 4 / 1024, window_ms=N / FS * 1e3)

# 12 data budget
pkt = {"id": "M01", "t": 1797111327, "hi": 48, "st": "WARNING", "flt": "BPFO", "rf": 16.5, "v": 0.22, "z": "A", "k": 4.7, "cf": 5.3, "T": 41.5}
b = len(json.dumps(pkt, separators=(",", ":"))); raw = 26667 * 3 * 2 * 60
R["data"] = dict(packet=pkt, packet_bytes=b, packets_per_min=6, summary_bytes_per_min=6 * b, raw_bytes_per_min=raw, cut_pct=100 * (1 - 6 * b / raw))

# 13 what each sensor would see (real recordings, band-limited and resampled)
R["sensors"] = []
def sense(x, rate, bw, noise_ug, lsb, g):
    if rate < FS: x = ss.resample_poly(ss.sosfiltfilt(ss.butter(4, bw, fs=FS, output="sos"), x), rate // 100, FS // 100)
    r_ = min(rate, FS); x = x + noise_ug * 1e-6 * np.sqrt(min(bw, r_ / 2)) * g.standard_normal(len(x)); return np.round(x / lsb) * lsb, r_
for name, *spec in (("IIS3DWB", 26667, 6300, 75, 16 / 32768), ("ADXL345", 3200, 1600, 290, .0039), ("MPU6050", 1000, 260, 400, 2 / 32768)):
    row = {"name": name, "rate": spec[0], "bandwidth": spec[1]}
    for k in (("Healthy", 0.0), ("Outer", .007), ("Inner", .007), ("Inner", .014), ("Outer", .021)):
        d = []
        for hp in range(4):
            x, rpm = cwru.load(*k, hp); y, fr = sense(x, *spec, np.random.default_rng(3)); n = int(round(N * fr / FS)) // 2 * 2
            d += decisions([analyse(w, fr, rpm) for w in windows(y, n)], 3.5)
        row[label(k)] = round(100 * float(np.mean([(f == cwru.TRUTH.get(k[0])) if k[0] != "Healthy" else s != "Normal" for s, f in d])), 1)
    R["sensors"].append(row)

json.dump(R, open(os.path.join(OUT, "results.json"), "w"), indent=1, default=float)
print(json.dumps({k: v for k, v in R.items() if k not in ("trend", "severity")}, default=float, indent=None)); print({k: v for k, v in R["trend"].items() if k != "points"})
for r in R["severity"]: print(r)
