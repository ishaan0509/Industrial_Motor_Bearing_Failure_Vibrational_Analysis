"""Load CWRU recordings in g, at 12 kHz.

The four healthy files (97-100) are stored at 48 kHz: their shaft and bearing lines only
match the faulty recordings when read at 48 kHz. They are decimated to 12 kHz here.
"""
import os, urllib.request
import numpy as np, scipy.io, scipy.signal as ss

DATA = os.environ.get("CWRU_DIR", os.path.join(os.path.dirname(os.path.abspath(__file__)), "cwru_data"))
URL = "https://engineering.case.edu/sites/default/files/{}.mat"
RPM = (1797, 1772, 1750, 1730)  # nominal speed at 0, 1, 2, 3 hp load
FS = 12000
FILES = {  # (condition, severity in inches): file number at 0..3 hp
    ("Healthy", 0.0): (97, 98, 99, 100),
    ("Outer", .007): (130, 131, 132, 133), ("Outer", .014): (197, 198, 199, 200), ("Outer", .021): (234, 235, 236, 237),
    ("Inner", .007): (105, 106, 107, 108), ("Inner", .014): (169, 170, 171, 172), ("Inner", .021): (209, 210, 211, 212),
    ("Ball", .007): (118, 119, 120, 121), ("Ball", .014): (185, 186, 187, 188), ("Ball", .021): (222, 223, 224, 225)}
TRUTH = {"Outer": "BPFO", "Inner": "BPFI", "Ball": "BSF"}


def load(cond, sev, load_hp=0):
    n = FILES[(cond, sev)][load_hp]
    p = os.path.join(DATA, f"{n}.mat")
    if not os.path.exists(p):
        os.makedirs(DATA, exist_ok=True)
        urllib.request.urlretrieve(URL.format(n), p)
    m = scipy.io.loadmat(p)
    x = m[f"X{n:03d}_DE_time"].ravel().astype(float)
    if cond == "Healthy":
        x = ss.decimate(x, 4, ftype="fir", zero_phase=True)
    return x - x.mean(), RPM[load_hp]
