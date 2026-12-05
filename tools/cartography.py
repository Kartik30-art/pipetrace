"""Extract map assets and interpolate elevation contours from the nominal L-Town INP."""
import json
import sys
from collections import defaultdict
from pathlib import Path

import contourpy
import numpy as np
from scipy.interpolate import LinearNDInterpolator

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "raw/L-TOWN.inp"
sections = defaultdict(list)
section = ""
for raw in source.read_text().splitlines():
    line = raw.partition(";")[0].strip()
    if line.startswith("["):
        section = line
    elif line:
        sections[section].append(line.split())

coords = {name: (float(x), float(y)) for name, x, y in sections["[COORDINATES]"]}
elevation = {f[0]: float(f[1]) for f in sections["[JUNCTIONS]"]}
xy = np.asarray([coords[name] for name in elevation])
x = np.linspace(xy[:, 0].min(), xy[:, 0].max(), 160)
y = np.linspace(xy[:, 1].min(), xy[:, 1].max(), 100)
surface = LinearNDInterpolator(xy, list(elevation.values()))(*np.meshgrid(x, y))
contours = contourpy.contour_generator(x=x, y=y, z=surface)
lines = []
for level in range(5, 160, 2):
    for line in contours.lines(level):
        if len(line) > 2:
            lines.append([level, line.round().astype(int).tolist()])
asset = {
    "contours": lines,
    "diameters": {f[0]: int(float(f[4])) for f in sections["[PIPES]"]},
    "facilities": {**{f[0]: "Reservoir" for f in sections["[RESERVOIRS]"]},
                   **{f[0]: "Tank" for f in sections["[TANKS]"]}},
}
(root / "data/cartography.json").write_text(json.dumps(asset, separators=(",", ":")))
