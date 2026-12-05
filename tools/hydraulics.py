"""Generate offline EPANET 2.2 comparisons for the hypothetical leak laboratory."""
import hashlib
import json
import math
import sys
import tempfile
from pathlib import Path

import numpy as np
import wntr

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "raw/L-TOWN.inp"
if hashlib.md5(source.read_bytes()).hexdigest() != "bfbb16b8b463e0576200ba6ad360f68e":
    raise ValueError("Use the nominal L-TOWN.inp from Zenodo record 4017659")
network = json.loads((root / "data/network.json").read_text())
sensors = network["sensors"]
model = wntr.network.WaterNetworkModel(str(source))
model.options.time.duration = 0
model.options.hydraulic.accuracy = 0.0001
model.options.hydraulic.trials = 200
pipes = [p for p in network["pipes"] if p[3] >= 10]
midpoints = np.array([(np.array(network["xy"][a])+network["xy"][b])/2 for _,a,b,_ in pipes])
# Eight sites spread over the model. Selection uses geometry alone.
chosen = [int(np.argmin(np.linalg.norm(midpoints - midpoints.mean(axis=0), axis=1)))]
while len(chosen) < 8:
    distances = np.linalg.norm(midpoints[:, None] - midpoints[chosen], axis=2)
    chosen.append(int(np.argmax(distances.min(axis=1))))

def readings(results):
    return [round(float(results.node["pressure"].at[0, name]), 5) for name in sensors]

sites = []
with tempfile.TemporaryDirectory() as tmp:
    for idx in chosen:
        pipe_id = pipes[idx][0]
        split = wntr.morph.split_pipe(model, pipe_id, "lab_segment", "lab_mid")
        node = split.get_node("lab_mid")
        runs = []
        for diameter in [0, 5, 15, 30]:
            area = math.pi * (diameter / 2000) ** 2
            node.emitter_coefficient = 0.62 * area * math.sqrt(2 * 9.80665)
            result = wntr.sim.EpanetSimulator(split).run_sim(
                file_prefix=str(Path(tmp) / "scenario"), version=2.2, convergence_error=True)
            pressure = readings(result)
            outflow = float(result.node["demand"].at[0, "lab_mid"]) * 60000
            if not all(math.isfinite(v) for v in pressure) or outflow < 0:
                raise ValueError(f"Invalid simulation for {pipe_id}")
            runs.append({"diameter":diameter,"pressure":pressure,"litresPerMinute":round(outflow,3)})
        assert runs[0]["litresPerMinute"] == 0 and all(a["litresPerMinute"] < b["litresPerMinute"] for a,b in zip(runs,runs[1:]))
        sites.append({"id":pipe_id, "runs":runs})
(root / "data/lab.json").write_text(json.dumps({"sensors":sensors,"sites":sites},separators=(",",":"),allow_nan=False))
