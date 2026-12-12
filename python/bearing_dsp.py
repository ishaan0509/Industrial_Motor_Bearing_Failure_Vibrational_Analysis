"""8-stage bearing diagnosis pipeline (Slide 4), team FGPA, OVERCLOCK 2027 PS-03.

Only NumPy and SciPy are used. The browser version (site/js/dsp.js) and the MATLAB
version (matlab/) follow the same steps and are checked against this file.
"""
from dataclasses import dataclass, field
import numpy as np
import scipy.signal as ss

FAULTS = ("BPFO", "BPFI", "BSF", "FTF")
G = 9806.65  # mm/s^2 per g
RF_WATCH, RF_ALARM = 3.0, 3.5
ISO_ZONES = (1.4, 2.8, 4.5)  # mm/s RMS, ISO 20816-3 Group 2, rigid support


@dataclass(frozen=True)
class Bearing:
    n: int = 9            # rolling elements (SKF 6205-2RS)
    d: float = 7.94       # ball diameter, mm
    D: float = 39.04      # pitch diameter, mm
    angle: float = 0.0    # contact angle, degrees


SKF6205 = Bearing()


def fault_frequencies(rpm, b=SKF6205):
    fr = rpm / 60
    g = b.d / b.D * np.cos(np.radians(b.angle))
    return {"fr": fr, "BPFO": b.n / 2 * fr * (1 - g), "BPFI": b.n / 2 * fr * (1 + g),
            "BSF": b.D / (2 * b.d) * fr * (1 - g * g), "FTF": fr / 2 * (1 - g)}


def excess_kurtosis(x):
    x = x - x.mean()
    v = np.mean(x * x)
    return float(np.mean(x ** 4) / (v * v + 1e-30) - 3)


def spectrum(x, fs):
    """Single-sided amplitude spectrum with a Hann window."""
    w = np.hanning(len(x))
    m = 2 / w.sum() * np.abs(np.fft.rfft((x - x.mean()) * w))
    return np.fft.rfftfreq(len(x), 1 / fs), m


def velocity_rms(x_g, fs, lo=10.0, hi=1000.0):
    """ISO 20816 broadband velocity (mm/s RMS): integrate acceleration over 10-1000 Hz."""
    w = np.hanning(len(x_g))
    F = np.fft.rfft((x_g - x_g.mean()) * G * w)
    f = np.fft.rfftfreq(len(x_g), 1 / fs)
    k = (f >= lo) & (f <= hi)
    p = np.sum(np.abs(F[k] / (2 * np.pi * f[k])) ** 2)
    return float(np.sqrt(2 * p / (len(x_g) * np.sum(w * w))))


def iso_zone(v):
    return "ABCD"[sum(v > z for z in ISO_ZONES)]


def sub_bands(fs, n=4):
    """Stage 3 candidate bands: four equal bands from 500 Hz to 0.95 Nyquist."""
    e = np.linspace(min(500.0, fs / 24), 0.95 * fs / 2, n + 1)
    return list(zip(e[:-1], e[1:]))


def bandpass(x, fs, band):
    sos = ss.butter(2, band, "bandpass", fs=fs, output="sos")
    return ss.sosfiltfilt(sos, x)


def envelope(y):
    a = np.abs(ss.hilbert(y))
    return a - a.mean()


def fault_ratio(f, m, target):
    """Rf = Mf / (PN + eps): peak near the target over the local median floor."""
    df = f[1] - f[0]
    tol = max(1.5 * df, 0.02 * target)
    near = np.abs(f - target) <= tol
    ring = (np.abs(f - target) > tol) & (np.abs(f - target) <= tol + 12 * df) & (f > 1.5 * df)
    if not near.any() or ring.sum() < 4:
        return 0.0, target
    i = np.flatnonzero(near)[np.argmax(m[near])]
    return float(m[i] / (np.median(m[ring]) + 1e-12)), float(f[i])


@dataclass
class Result:
    rms: float; kurtosis: float; crest: float; velocity: float; zone: str
    bands: list; band: tuple; rf: dict; peak_hz: dict
    score: float = 0.0; fault: str = "BPFO"; hi: float = 100.0
    arrays: dict = field(default_factory=dict, repr=False)


def health_index(rf, kurt, velocity):
    """Stage 7: fuse Rf, kurtosis and RMS velocity into 0-100 (100 = healthy).

    Rf carries the early warning, kurtosis supports it, ISO velocity covers late damage.
    Rf = 3.0 maps to 80, the Normal/Watch boundary; Zone D forces Critical. Rf and kurtosis
    alone stop at 43 (Warning), so an early spall asks for a repair but never trips the motor.
    """
    r = max(rf, 1e-6)
    p_rf = 20 * (r / 3) ** 2 if r <= 3 else 20 + 25 * min(np.log10(r / 3), 1)
    p_k = 12 * np.clip(kurt / 6, 0, 1) if rf >= 3 else 0.0
    p_v = 45 * np.clip((velocity - 1.4) / (4.5 - 1.4), 0, 1)
    hi = 100 - p_rf - p_k - p_v
    if velocity > ISO_ZONES[2]:
        hi = min(hi, 39)
    return float(np.clip(hi, 0, 100))


def analyse(x, fs, rpm, b=SKF6205, keep=False):
    """Run stages 1-7 on one window of acceleration in g."""
    x = np.asarray(x, float)
    x = x - x.mean()                                             # 1 detrend
    rms = float(np.sqrt(np.mean(x * x)))
    f, raw = spectrum(x, fs)                                     # 2 raw FFT + ISO velocity
    v = velocity_rms(x, fs)
    ys = [(bd, bandpass(x, fs, bd)) for bd in sub_bands(fs)]     # 3 + 4 bands
    ks = [excess_kurtosis(y) for _, y in ys]
    k = int(np.argmax(ks))
    env = envelope(ys[k][1])                                     # 5 Hilbert
    fe, me = spectrum(env, fs)                                   # 6 envelope spectrum
    ff = fault_frequencies(rpm, b)
    rf, pk = {}, {}
    for name in FAULTS:
        rf[name], pk[name] = fault_ratio(fe, me, ff[name])
    r = Result(rms, excess_kurtosis(x), float(np.abs(x).max() / (rms + 1e-12)), v, iso_zone(v),
               ks, ys[k][0], rf, pk)
    r.fault = max(rf, key=rf.get)
    r.score = rf[r.fault]                                        # 7 Rf + health index
    r.hi = health_index(r.score, r.kurtosis, v)
    if keep:
        r.arrays = dict(x=x, f=f, raw=raw, y=ys[k][1], env=env, fe=fe, me=me, ff=ff)
    return r


def grade(hi):
    return "Normal" if hi >= 80 else "Watch" if hi >= 60 else "Warning" if hi >= 40 else "Critical"


class AlertMachine:
    """Stage 8: a state change needs the same fault in 3 of the last 5 windows.

    Windows taken while the motor is starting (speed not settled) are masked.
    """
    def __init__(self, cutoff=RF_WATCH, need=3, span=5):
        self.cutoff, self.need, self.span, self.hist = cutoff, need, span, []
        self.state, self.fault = "Normal", None

    def update(self, r, starting=False):
        if starting:
            return self.state
        self.hist = (self.hist + [r])[-self.span:]
        zone_d = [h for h in self.hist if h.zone == "D"]
        hits = [h for h in self.hist if h.score >= self.cutoff]
        top = max(FAULTS, key=lambda k: sum(h.fault == k for h in hits))
        same = [h for h in hits if h.fault == top]
        if len(zone_d) >= self.need:
            self.state, self.fault = "Critical", (top if len(same) >= self.need else None)
        elif len(same) >= self.need:
            self.state, self.fault = grade(min(79.9, float(np.median([h.hi for h in same])))), top
        else:
            self.state, self.fault = "Normal", None
        return self.state
