# PipeTrace

Decide which underground pipes to inspect and where to take another pressure reading. This offline replay uses measured outputs of the **simulated L-Town network** from BattLeDIM. It is a research prototype for crew decision support.

## Try the public demo
[Open PipeTrace](https://pipetrace.onrender.com/) or [jump to the hydraulic lab](https://pipetrace.onrender.com/#lab).

1. In **Hydraulic lab**, select pipe **p254** and a **30 mm** opening. In this scenario the modeled outflow is **561.7 L/min**. Use **Seal opening** to compare all 33 sensor pressures against the sealed reference.
2. In **Leak investigation**, choose **500 m** and **Draw a blind case**. Try the two ranking methods, spend one withheld sensor reading, then reveal the recorded pipe IDs. The brief downloads the current shortlist and evidence. Truth is included only after reveal.
3. Compare both methods at the same budget in **Benchmark results**. Across 365 daily snapshots, at 500 m the multi-sensor method goes from **55 to 132** days containing at least one recorded leak, gaining 84 and losing 7. At 2 km the nearest-sensor method wins. The daily observations include repeated leak events.

## Open the demo locally
Clone this repo, open its folder in Antigravity and start `py -m http.server 8000` in the terminal (Linux/macOS: `python3 -m http.server 8000`). Open http://localhost:8000. No packages, credentials or external services are needed to run the app.

The initial case, **19 November 2019 at 03:00**, illustrates a successful extra measurement. Inspect the orange shortlist, take the suggested reading, then reveal the recorded pipes. At that timestamp the initial shortlist misses every active leak; the updated list contains one. Try January for a low-evidence example. The twelve one-hour replays start every 28 days from January 15; this opening example was selected for demonstration.

## Method
Expected pressures are 2018 medians for each sensor and five-minute slot of the week. Pressure deficits are scaled by each sensor's median absolute deviation from these estimates (floor 0.1 m). A two-scale-unit threshold opens a snapshot investigation. The comparison ranks pipes by network distance from the most unusual sensor. The multi-sensor heuristic fits a positive deficit that decays exponentially with network distance (500 m scale) at each candidate pipe. This approximation omits hydraulic controls, varying demand and simultaneous-leak interactions. Distances use nominal pipe lengths, open pipes, and one-metre links for valves and pumps. Flow is displayed for context.

Every fourth pressure sensor is withheld. Before reading it, the app picks the hidden sensor with the largest range of predicted standardized drops across the 30 highest-ranked candidates. Both rankings use the same selected total pipe budget (250, 500, 1,000, 2,000 or 4,000 m). For a method comparison, both use the same extra sensor selected by the multi-sensor heuristic. Listed length is pipe length, not crew travel distance. The objective is better allocation of this budget. The reveal uses all pipes with positive recorded leakage at that time. Compact replay answer keys are public and accessible in source; rankings never read them.

## Evaluation
At a 2,000 m inspection budget, across 365 daily 03:00 snapshots of 2019, all had at least one active leak. Within the inspection budget the nearest-sensor method included at least one active pipe on **299 days**, the multi-sensor method on **255**, and the multi-sensor method with one extra reading on **268**. The simpler baseline performed best. These are repeated snapshot hits, not unique events or operational detection accuracy. This sample cannot measure false alarms on leak-free days. No field deployment or water savings have been demonstrated.

## Reproduce
Install numpy, pandas and scipy for optional data preparation. From the repository root run `python tools/prepare.py` to download the source files to ignored raw/ and regenerate the compact extracts. Then run `node tools/evaluate.mjs` (Node 20+) for the evaluation, budget and withheld-input checks. Data generation requires internet. Serve the folder again to reload results.

## Attribution
Derived data: Vrachimis and colleagues, *Dataset of BattLeDIM: Battle of the Leakage Detection and Isolation Methods*, [Zenodo](https://doi.org/10.5281/zenodo.4017659), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Transformations include topology extraction, shortest paths, downsampling and historical pressure profiles. This initial implementation was created with ChatGPT/Codex.

### Reading the distribution map
Drag to pan, zoom with the plus/minus controls, and select a pipe to inspect its nominal length and diameter. Teal points are pressure sensors; the outlined measurement point is the suggested field check. The faint contours interpolate elevations between modeled junctions. Reservoir and tank labels use nominal model IDs. The flow traces cover the selected replay hour; their dots mark the current frame. Only measurements available at the selected time feed the ranking. To regenerate the map layer, install contourpy alongside the preparation dependencies and run `python tools/cartography.py raw/L-TOWN.inp`.

## Hydraulic experiment
The laboratory contains eight geographically spaced pipes from the nominal L-Town model. A midpoint junction splits each pipe. EPANET 2.2 solves one sealed control and three scenarios with a pressure-dependent emitter. Opening diameters are 5, 15 and 30 mm. The model uses a discharge coefficient of 0.62, flow proportional to the square root of pressure head, and the initial demand patterns, tank levels and controls from the nominal model. Sensor responses are relative to the matched sealed run. These are controlled simulations; they do not estimate the size of a recorded 2019 leak. The constant-rate one-hour volume is an illustration, not measured water savings.

Regenerate the 32 solves with Python 3.12, WNTR 1.5.0 and six: run `python tools/hydraulics.py raw/L-TOWN.inp` after downloading the nominal model. The published demo bundles the resulting pressure values and runs offline. The 2019 replay and its ranking do not consume this scenario file.
