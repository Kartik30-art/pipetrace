"""Build compact L-Town replays. Usage: python tools/prepare.py [raw directory]."""
import json
import sys
import urllib.request
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import shortest_path

root = Path(__file__).resolve().parents[1]
raw = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "raw"
raw.mkdir(exist_ok=True)
files = ["L-TOWN.inp", "2018_SCADA_Pressures.csv", "2019_SCADA_Pressures.csv",
         "2019_SCADA_Flows.csv", "2019_Leakages.csv"]
for name in files:
    if not (raw / name).exists():
        urllib.request.urlretrieve("https://zenodo.org/records/4017659/files/" + name, raw / name)

def table(name):
    frame = pd.read_csv(raw / name, sep=";", decimal=",", index_col=0, parse_dates=[0])
    if len(frame) != 105120 or not frame.index.is_unique:
        raise ValueError("Incomplete dataset: " + name)
    return frame

sections = defaultdict(list)
section = ""
for line in (raw / files[0]).read_text().splitlines():
    line = line.split(";")[0].strip()
    if line.startswith("["):
        section = line
    elif line:
        sections[section].append(line.split())
xy = {n: [float(x), float(y)] for n,x,y in sections["[COORDINATES]"]}
nodes = list(xy)
idx = {n:i for i,n in enumerate(nodes)}
pipes = []
rows, cols, lengths = [], [], []
for kind in ["[PIPES]", "[VALVES]", "[PUMPS]"]:
    for fields in sections[kind]:
        name,a,b = fields[:3]
        length = float(fields[3]) if kind == "[PIPES]" else 1
        if kind == "[PIPES]":
            if fields[7].lower() == "closed":
                continue
            pipes.append([name,a,b,round(length,2)])
        rows.append(idx[a])
        cols.append(idx[b])
        lengths.append(length)
train,press,flow,truth = [table(f) for f in files[1:]]
sensors = list(press.columns)
dist = shortest_path(csr_matrix((lengths,(rows,cols)),shape=(len(nodes),len(nodes))),
                     directed=False,indices=[idx[s] for s in sensors])
mid = np.stack([np.minimum(dist[:,idx[a]],dist[:,idx[b]])+length/2 for _,a,b,length in pipes])
def slot(index):
    return index.dayofweek*288 + index.hour*12 + index.minute//5
med = train.groupby(slot(train.index)).median()
scale = train.sub(med.loc[slot(train.index)].set_axis(train.index)).abs().median().clip(lower=.1)
def frame(t):
    observed = press.loc[t]
    base = med.loc[slot(pd.DatetimeIndex([t]))[0]]
    return dict(time=str(t), pressure=observed.tolist(), expected=base.round(3).tolist(),
                flow=flow.loc[t].tolist())
def answer(t):
    active = truth.loc[t]
    return list(active[active>0].index)
# Deterministic dates chosen without inspecting leak labels.
dates = pd.date_range("2019-01-15 03:00", periods=12, freq="28D")
cases = []
for t in dates:
    times = pd.date_range(t, periods=13, freq="5min")
    cases.append(dict(frames=[frame(v) for v in times], answers=[answer(v) for v in times]))
daily = [dict(**frame(t),answer=answer(t)) for t in pd.date_range("2019-01-01 03:00","2019-12-31 03:00")]
out = root/"data"
out.mkdir(exist_ok=True)
def save(name,obj):
    (out/name).write_text(json.dumps(obj,separators=(",",":"),allow_nan=False))
save("network.json",dict(xy=xy,pipes=pipes,sensors=sensors,scale=scale.tolist(),
                         distances=np.where(np.isfinite(mid),mid,1000000).round().astype(int).tolist(),
                         flowNames=list(flow.columns)))
save("cases.json",cases)
save("evaluation.json",daily)
