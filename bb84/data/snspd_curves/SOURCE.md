Measured points of published superconducting detectors (all University of Geneva), read from the vector drawing coordinates
inside the arXiv PDFs by `bb84/tools/extract_snspd_curves.py`. Nothing was read by eye, smoothed or fitted.

- `mosiCountRate`, `mosiRecovery`: C. Autebert et al., arXiv:2003.06290, Fig. 8 (red dots) and Fig. 3b.
- `conventional`: arXiv:2109.03126, Fig. 5, "conventional SNSPD"; the authors normalised its low-rate efficiency to their device B.
  This is the same measurement as `mosiCountRate`: 26 of 27 detection rates are identical. Do not count it as a second detector.
- `pixel14`: F. Grünenfelder et al., arXiv:2210.16126, Fig. 2, Z-basis detector.

`curves.json` records the SHA-256 of the PDFs. Only numerical values are kept here, not the figures.
The coordinates carry the precision of the plot, not of the measurement; the papers give no error bars for these points.
None of these curves was measured on the detectors of the 5 GHz experiment (arXiv:2007.15447), which published none.
