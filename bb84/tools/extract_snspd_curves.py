#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Behçet Büyükacar (photonicquantumcore)
# SPDX-License-Identifier: GPL-3.0-or-later OR LicenseRef-PhotonicQuantumCore-Commercial
"""Yayımlanmış SNSPD ölçüm noktalarını makalelerin PDF'lerindeki vektör çizim koordinatlarından okur (gözle okuma ya da
piksel ölçümü yok). Eksenler PDF'teki ızgara/çentik çizgileriyle ölçeklenir.
Kullanım: python3 -I bb84/tools/extract_snspd_curves.py <PDF klasörü>   (2003.06290.pdf, 2109.03126.pdf, 2210.16126.pdf; pip: pdfplumber)
Çıktı: bb84/data/snspd_curves/curves.json"""
import hashlib, json, os, sys
import pdfplumber

SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "snspd_curves", "curves.json")
lin = lambda p0, v0, p1, v1: (lambda p: v0 + (p - p0) * (v1 - v0) / (p1 - p0))
sig = lambda x, n=5: float(f"{x:.{n}g}")
mid = lambda c: ((c["x0"] + c["x1"]) / 2, (c["top"] + c["bottom"]) / 2)
page = lambda f, n: pdfplumber.open(os.path.join(SRC, f)).pages[n - 1]
inside = lambda c, b: b[0] <= c["x0"] <= b[2] and b[1] <= c["top"] <= b[3]

# arXiv:2003.06290 Fig. 8: kırmızı noktalar (ölçüm). Dikey ızgara 10^4…10^10, yatay 10^7…10^4
p = page("2003.06290.pdf", 6)
fx, fy = lin(95.547, 4, 277.399, 10), lin(77.394, 7, 170.453, 4)
fig8 = sorted([sig(10 ** fx(x)), sig(10 ** fy(y))] for x, y in (mid(c) for c in p.curves if len(c["pts"]) == 10 and inside(c, (60, 50, 290, 200))))
# arXiv:2003.06290 Fig. 3b: %50 (elmas, 5 nokta) ve %90 (daire, 10 nokta) toparlanma süresi; gösterge işaretleri siyah değil
p = page("2003.06290.pdf", 3)
fx, fy = lin(360.24, 9, 547.01, 13), lin(203.37, 140, 318.34, 40)
rec = lambda n: sorted([round(fx(x), 2), sig(fy(y), 4)] for x, y in (mid(c) for c in p.curves if len(c["pts"]) == n and c["non_stroking_color"] in (0, (0,)) and inside(c, (355, 200, 550, 322))))
t50, t90 = rec(5), rec(10)
# arXiv:2109.03126 Fig. 5: mor eğri, "conventional SNSPD" (27 köşe = 27 ölçüm)
p = page("2109.03126.pdf", 5)
fx, fy = lin(95.64, 5, 288.35, 9), lin(217.27, 0, 66.28, 80)
conv = [[sig(10 ** fx(x)), sig(fy(y), 4)] for c in p.curves if len(c["pts"]) == 27 and c["x0"] < 310 for x, y in c["pts"]]
# arXiv:2210.16126 Fig. 2: Z bazı, 14 pikselli SNSPD (18 köşe = 18 ölçüm)
p = page("2210.16126.pdf", 2)
fx, fy = lin(362.559, 6, 545.178, 9), lin(82.184, 0.8, 190.305, 0.3)
pix = [[sig(10 ** fx(x)), sig(fy(y), 4)] for c in p.curves if len(c["pts"]) == 18 for x, y in c["pts"]]
assert (len(fig8), len(t50), len(t90), len(conv), len(pix)) == (30, 9, 9, 27, 18), (len(fig8), len(t50), len(t90), len(conv), len(pix))

sha = lambda f: hashlib.sha256(open(os.path.join(SRC, f), "rb").read()).hexdigest()
json.dump({
    "pdfSha256": {f: sha(f) for f in ("2003.06290.pdf", "2109.03126.pdf", "2210.16126.pdf")},
    "mosiCountRate": {"source": "arXiv:2003.06290 Fig. 8, red dots", "columns": ["incident photons/s", "detections/s"], "points": fig8},
    "mosiRecovery": {"source": "arXiv:2003.06290 Fig. 3b", "columns": ["bias current uA", "ns"], "t50": t50, "t90": t90},
    "conventional": {"source": "arXiv:2109.03126 Fig. 5, purple hollow circles", "columns": ["detections/s", "SDE % (normalised by the authors)"], "points": conv},
    "pixel14": {"source": "arXiv:2210.16126 Fig. 2, Z basis", "columns": ["detections/s", "system detection efficiency"], "points": pix},
}, open(OUT, "w"), indent=1)
print(f"{len(fig8)} + {len(t50)} + {len(t90)} + {len(conv)} + {len(pix)} nokta → {os.path.relpath(OUT)}")
