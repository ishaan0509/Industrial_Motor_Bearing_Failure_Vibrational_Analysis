"""Synthetic motor vibration: shaft hum + mains hum + noise + defect impacts ringing a housing resonance."""
import numpy as np
from bearing_dsp import SKF6205, fault_frequencies


def impacts(n, fs, rpm, fault, rng, b=SKF6205, slip=0.01):
    """Impulse train at the defect rate with ~1% random slip and load-zone modulation."""
    p = np.zeros(n)
    if fault is None:
        return p
    rpm = np.broadcast_to(np.asarray(rpm, float), (n,))
    ff = fault_frequencies(1.0, b)
    phase = np.cumsum(rpm * ff[fault]) / fs              # defect passes so far
    turn = np.cumsum(rpm) / 60 / fs
    cage = turn * ff["FTF"] / ff["fr"]
    k = np.arange(1, int(phase[-1]) + 1) + slip * rng.standard_normal(int(phase[-1]))
    for i in np.searchsorted(phase, k):
        if i < n:
            mod = {"BPFO": 1.0, "BPFI": .55 + .45 * np.cos(2 * np.pi * turn[i]),
                   "BSF": .6 + .4 * np.cos(2 * np.pi * cage[i]), "FTF": 1.0}[fault]
            p[i] += mod * (1 + .1 * rng.standard_normal())
    return p


def motor(n, fs=12000, rpm=1797, fault=None, severity=0.0, noise=0.05, wear=0.0, f_res=3200.0, decay=900.0, seed=0):
    """Acceleration in g. severity = impact peak in g, wear = extra 1x/2x shake (late damage)."""
    rng = np.random.default_rng(seed)
    r = np.broadcast_to(np.asarray(rpm, float), (n,))
    th = 2 * np.pi * np.cumsum(r) / 60 / fs
    t = np.arange(n) / fs
    x = (.012 + wear) * np.sin(th) + (.008 + .6 * wear) * np.sin(2 * th + .7) + .015 * np.sin(2 * np.pi * 100 * t)
    h = np.arange(int(.012 * fs)) / fs
    ring = np.exp(-decay * h) * np.sin(2 * np.pi * f_res * h)
    x = x + severity * np.convolve(impacts(n, fs, rpm, fault, rng), ring)[:n]
    return x + noise * rng.standard_normal(n)
