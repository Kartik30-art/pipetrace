import { investigate, shortlist, visibleSensors } from "./model.js";

const byId = (id) => document.getElementById(id);
const fmt = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
async function loadData(name) {
  const response = await fetch("data/" + name + ".json");
  if (!response.ok) throw Error("Could not load " + name);
  return response.json();
}
function writing(id, text) {
  byId(id).textContent = text;
}
function metric(id, value, unit) {
  const small = document.createElement("small");
  small.textContent = unit;
  byId(id).replaceChildren(document.createTextNode(value + " "), small);
}
function setupCanvas(canvas) {
  const { clientWidth: w, clientHeight: h } = canvas;
  const ratio = Math.min(devicePixelRatio || 1, 3);
  if (
    canvas.width !== Math.round(w * ratio) ||
    canvas.height !== Math.round(h * ratio)
  ) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

function networkMap(net, geo) {
  const canvas = byId("map");
  const coords = Object.values(net.xy);
  const xs = coords.map((p) => p[0]),
    ys = coords.map((p) => p[1]);
  const left = Math.min(...xs),
    right = Math.max(...xs),
    bottom = Math.min(...ys),
    top = Math.max(...ys);
  let zoom = 1,
    dx = 0,
    dy = 0,
    state,
    drag,
    selected;
  let transform;
  function zoomBy(factor) {
    const next = Math.min(6, Math.max(1, zoom * factor));
    dx *= next / zoom;
    dy *= next / zoom;
    zoom = next;
    if (zoom === 1) {
      dx = 0;
      dy = 0;
    }
    paint();
  }
  function fit() {
    zoom = 1;
    dx = 0;
    dy = 0;
    paint();
  }
  function paint() {
    if (!state) return;
    const { ctx, w, h } = setupCanvas(canvas);
    if (!w || !h) return;
    const pad = w < 450 ? 20 : 38;
    const scale =
      Math.min((w - pad * 2) / (right - left), (h - 70) / (top - bottom)) *
      zoom;
    dx = Math.min(w * 0.42 * zoom, Math.max(-w * 0.42 * zoom, dx));
    dy = Math.min(h * 0.42 * zoom, Math.max(-h * 0.42 * zoom, dy));
    const ox = w / 2 + dx - (left + right) * 0.5 * scale,
      oy = h / 2 + dy + (top + bottom) * 0.5 * scale;
    const pt = ([x, y]) => [ox + x * scale, oy - y * scale];
    const node = (id) => pt(net.xy[id]);
    transform = { pt, node };
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, "#162e3b");
    bg.addColorStop(0.55, "#1b3741");
    bg.addColorStop(1, "#112a32");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const spacing = 250 * scale;
    ctx.lineWidth = 0.65;
    ctx.strokeStyle = "rgba(146,186,192,.12)";
    ctx.beginPath();
    for (let x = ox % spacing; x < w; x += spacing) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = oy % spacing; y < h; y += spacing) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
    if (byId("terrain").checked) {
      for (const [level, line] of geo.contours) {
        ctx.beginPath();
        line.forEach((p, i) => {
          const q = pt(p);
          if (i === 0) ctx.moveTo(...q);
          else ctx.lineTo(...q);
        });
        ctx.strokeStyle =
          level % 10 === 0 ? "rgba(164,189,153,.33)" : "rgba(131,169,143,.16)";
        ctx.lineWidth = level % 10 === 0 ? 1.1 : 0.7;
        ctx.stroke();
      }
    }
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    function pipePath(p) {
      ctx.beginPath();
      ctx.moveTo(...node(p[1]));
      ctx.lineTo(...node(p[2]));
    }
    const lineScale = Math.sqrt(zoom);
    for (const p of net.pipes) {
      pipePath(p);
      const trunk = geo.diameters[p[0]] >= 250;
      ctx.strokeStyle = trunk ? "#77aab1" : "#548793";
      ctx.lineWidth = (trunk ? 1.85 : 1.05) * lineScale;
      ctx.stroke();
    }
    for (const p of state.list) {
      pipePath(p);
      ctx.strokeStyle = "rgba(255,157,62,.20)";
      ctx.lineWidth = 6 * lineScale;
      ctx.stroke();
      ctx.strokeStyle = "#ffa45d";
      ctx.lineWidth = 2.55 * lineScale;
      ctx.stroke();
    }
    const actual = new Set(state.active);
    for (const p of net.pipes.filter((p) => actual.has(p[0]))) {
      pipePath(p);
      ctx.strokeStyle = "#ff78a5";
      ctx.lineWidth = 3.3 * lineScale;
      ctx.stroke();
    }
    function mark(x, y, color, radius = 3.1) {
      ctx.beginPath();
      ctx.arc(x, y, radius + 2.4, 0, Math.PI * 2);
      ctx.fillStyle = "#142c35";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
    function label(x, y, text, color) {
      ctx.font = "600 10px ui-monospace,monospace";
      const width = ctx.measureText(text).width + 12;
      x = Math.max(3, Math.min(w - width - 3, x));
      y = Math.max(3, Math.min(h - 20, y));
      ctx.fillStyle = "#102832";
      ctx.fillRect(x, y, width, 17);
      ctx.strokeStyle = color;
      ctx.lineWidth = 0.65;
      ctx.strokeRect(x + 0.5, y + 0.5, width - 1, 16);
      ctx.fillStyle = color;
      ctx.fillText(text, x + 6, y + 12);
    }
    for (const i of state.visible) {
      const [x, y] = node(net.sensors[i]);
      mark(x, y, "#7fe2d3", w < 450 ? 2.1 : 2.8);
    }
    for (const [id, type] of Object.entries(geo.facilities)) {
      const [x, y] = node(id);
      ctx.fillStyle = "#a6c7d8";
      ctx.fillRect(x - 3, y - 3, 6, 6);
      if (w > 450 || zoom > 1.5)
        label(x + 6, y - 19, type.toUpperCase() + " " + id, "#acc9ce");
    }
    if (state.extra !== null) {
      const [x, y] = node(net.sensors[state.extra]);
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, Math.PI * 2);
      ctx.strokeStyle = "#f1bb72";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      mark(x, y, state.measured ? "#d6b6ff" : "#ffbd7a", 3.1);
      label(
        x + 10,
        y + 8,
        (state.measured ? "READ " : "CHECK ") + net.sensors[state.extra],
        "#ffd2a0",
      );
    }
    if (selected) {
      const [x, y] = pt(selected.xy);
      ctx.beginPath();
      ctx.arc(x, y, 10, 0, Math.PI * 2);
      ctx.strokeStyle = "white";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    byId("plus").disabled = zoom >= 6;
    byId("minus").disabled = zoom <= 1;
  }
  function pick(x, y) {
    if (!transform) return;
    const { node } = transform;
    let choice = null,
      best = 12;
    function consider(distance, xy, text) {
      if (distance < best) {
        best = distance;
        choice = { xy, text };
      }
    }
    for (const p of net.pipes) {
      const a = node(p[1]),
        b = node(p[2]),
        vx = b[0] - a[0],
        vy = b[1] - a[1];
      const u = Math.min(
        1,
        Math.max(
          0,
          ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy || 1),
        ),
      );
      const A = net.xy[p[1]],
        B = net.xy[p[2]];
      consider(
        Math.hypot(x - a[0] - u * vx, y - a[1] - u * vy),
        [A[0] + u * (B[0] - A[0]), A[1] + u * (B[1] - A[1])],
        "Pipe " + p[0] + " · " + p[3] + " m · Ø " + geo.diameters[p[0]] + " mm",
      );
    }
    for (const i of state.visible) {
      const id = net.sensors[i],
        [px, py] = node(id);
      if (Math.hypot(px - x, py - y) < 8) {
        choice = {
          xy: net.xy[id],
          text:
            "Sensor " +
            id +
            " · " +
            state.frame.pressure[i].toFixed(2) +
            " m pressure head",
        };
        break;
      }
    }
    selected = choice;
    byId("inspect").hidden = !choice;
    if (choice) writing("asset", choice.text);
    paint();
  }
  byId("lookup").onsubmit = (e) => {
    e.preventDefault();
    const query = byId("query").value.trim().toLowerCase();
    if (!query) return;
    const pipe = net.pipes.find((p) => p[0].toLowerCase() === query);
    const id = Object.keys(net.xy).find((id) => id.toLowerCase() === query);
    if (!id && !pipe) {
      selected = null;
      writing("asset", "No matching asset: " + query);
      byId("inspect").hidden = false;
      paint();
      return;
    }
    let xy, description;
    if (pipe) {
      const a = net.xy[pipe[1]],
        b = net.xy[pipe[2]];
      xy = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      description =
        "Pipe " +
        pipe[0] +
        " · " +
        pipe[3] +
        " m · Ø " +
        geo.diameters[pipe[0]] +
        " mm";
    } else {
      xy = net.xy[id];
      const i = net.sensors.indexOf(id);
      description =
        (geo.facilities[id] || (i >= 0 ? "Sensor" : "Junction")) + " " + id;
      if (state.visible.includes(i))
        description +=
          " · " + state.frame.pressure[i].toFixed(2) + " m pressure head";
      else if (i >= 0) description += " · reading withheld";
    }
    selected = { xy, text: description };
    zoom = 2.5;
    const { clientWidth: w, clientHeight: h } = canvas,
      pad = w < 450 ? 20 : 38;
    const scale =
      Math.min((w - pad * 2) / (right - left), (h - 70) / (top - bottom)) *
      zoom;
    dx = ((left + right) / 2 - xy[0]) * scale;
    dy = (xy[1] - (top + bottom) / 2) * scale;
    writing("asset", description);
    byId("inspect").hidden = false;
    paint();
  };
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, dx, dy, moved: false };
  };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    const x = e.clientX - drag.x,
      y = e.clientY - drag.y;
    if (Math.hypot(x, y) > 4) drag.moved = true;
    if (drag.moved) {
      dx = drag.dx + x;
      dy = drag.dy + y;
      paint();
    }
  };
  canvas.onpointerup = (e) => {
    if (drag && !drag.moved) {
      const r = canvas.getBoundingClientRect();
      pick(e.clientX - r.left, e.clientY - r.top);
    }
    drag = null;
  };
  canvas.onpointercancel = () => {
    drag = null;
  };
  canvas.onkeydown = (e) => {
    const shifts = {
      ArrowLeft: [35, 0],
      ArrowRight: [-35, 0],
      ArrowUp: [0, 35],
      ArrowDown: [0, -35],
    };
    if (shifts[e.key]) {
      e.preventDefault();
      dx += shifts[e.key][0];
      dy += shifts[e.key][1];
      paint();
    }
    if (e.key === "+") zoomBy(1.4);
    if (e.key === "-") zoomBy(1 / 1.4);
    if (e.key === "Home") {
      e.preventDefault();
      fit();
    }
  };
  byId("plus").onclick = () => zoomBy(1.45);
  byId("minus").onclick = () => zoomBy(1 / 1.45);
  byId("fit").onclick = fit;
  byId("terrain").onchange = paint;
  byId("close").onclick = () => {
    selected = null;
    byId("inspect").hidden = true;
    paint();
  };
  new ResizeObserver(paint).observe(canvas);
  return (next) => {
    state = next;
    selected = null;
    byId("inspect").hidden = true;
    paint();
  };
}

function flowMeters(names) {
  const meters = names.map((name) => {
    const item = document.createElement("div");
    item.className = "meter";
    const title = document.createElement("small");
    title.textContent = name.replace("_", " ");
    const output = document.createElement("strong"),
      canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    item.append(title, output, canvas);
    byId("flows").append(item);
    return { output, canvas };
  });
  let frames,
    current = 0;
  function draw() {
    if (!frames) return;
    meters.forEach(({ output, canvas }, i) => {
      output.textContent = frames[current].flow[i].toFixed(1);
      const { ctx, w, h } = setupCanvas(canvas);
      const values = frames.map((f) => f.flow[i]),
        lo = Math.min(...values),
        hi = Math.max(...values);
      const point = (k) => [
        3 + ((w - 6) * k) / Math.max(1, values.length - 1),
        hi === lo ? h / 2 : 4 + ((h - 8) * (hi - values[k])) / (hi - lo),
      ];
      ctx.beginPath();
      values.forEach((_, k) => {
        if (!k) ctx.moveTo(...point(k));
        else ctx.lineTo(...point(k));
      });
      ctx.strokeStyle = "#b2c8c6";
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(...point(0));
      for (let k = 1; k <= current; k++) ctx.lineTo(...point(k));
      ctx.strokeStyle = "#167c70";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(...point(current), 2.7, 0, Math.PI * 2);
      ctx.fillStyle = "#147668";
      ctx.fill();
    });
  }
  new ResizeObserver(draw).observe(byId("flows"));
  return (series, t) => {
    frames = series;
    current = t;
    draw();
  };
}
function hydraulicLab(net, lab) {
  const pipeSelect = byId("labpipe"),
    sensorSelect = byId("labsensor");
  const canvas = byId("labmap");
  for (const site of lab.sites) pipeSelect.add(new Option(site.id, site.id));
  lab.sensors.forEach((name, index) =>
    sensorSelect.add(new Option(name, index)),
  );
  const points = Object.values(net.xy);
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  const bounds = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  const sitesById = new Map(lab.sites.map((site) => [site.id, site]));
  let sealed = false,
    markers = [];
  function drawMap(pipe, drops, selected) {
    const { ctx, w, h } = setupCanvas(canvas);
    if (!w || !h) return;
    const [xmin, xmax, ymin, ymax] = bounds;
    const scale = Math.min((w - 38) / (xmax - xmin), (h - 50) / (ymax - ymin));
    const xy = (id) => {
      const [x, y] = net.xy[id];
      return [
        w / 2 + (x - (xmin + xmax) / 2) * scale,
        h / 2 - (y - (ymin + ymax) / 2) * scale,
      ];
    };
    for (const [, a, b] of net.pipes) {
      ctx.beginPath();
      ctx.moveTo(...xy(a));
      ctx.lineTo(...xy(b));
      ctx.lineWidth = 1;
      ctx.strokeStyle = "#547b86";
      ctx.stroke();
    }
    markers = lab.sensors.map((id, index) => {
      const [x, y] = xy(id),
        drop = drops[index];
      const color =
        drop >= 1
          ? "#dc5284"
          : drop >= 0.25
            ? "#ed7953"
            : drop >= 0.05
              ? "#dfab6a"
              : "#61bcb2";
      const radius = 3 + Math.min(7, Math.sqrt(Math.max(0, drop)) * 5);
      ctx.beginPath();
      ctx.arc(x, y, radius + 4, 0, Math.PI * 2);
      ctx.fillStyle = color + "35";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      if (index === selected) {
        ctx.strokeStyle = "white";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      return [x, y];
    });
    const a = xy(pipe[1]),
      b = xy(pipe[2]),
      x = (a[0] + b[0]) / 2,
      y = (a[1] + b[1]) / 2;
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.strokeStyle = "#fcebc9";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.font = "600 12px monospace";
    const text = pipe[0] + " · " + (sealed ? "sealed" : "opening"),
      width = ctx.measureText(text).width + 12;
    const left = Math.min(Math.max(3, x + 12), w - width - 3),
      top = Math.max(3, y - 27);
    ctx.fillStyle = "#0d222c";
    ctx.fillRect(left, top, width, 20);
    ctx.fillStyle = "#fff1c8";
    ctx.fillText(text, left + 6, top + 14);
  }
  function render(selectStrongest = false) {
    const site = sitesById.get(pipeSelect.value),
      diameter = sealed ? 0 : Number(byId("aperture").value);
    const control = site.runs[0],
      run = site.runs.find((r) => r.diameter === diameter);
    const drops = control.pressure.map((p, i) => p - run.pressure[i]);
    const order = drops.map((v, i) => i).sort((a, b) => drops[b] - drops[a]);
    if (selectStrongest) sensorSelect.value = String(order[0]);
    const i = Number(sensorSelect.value);
    metric("labflow", run.litresPerMinute.toFixed(1), "L/min");
    metric("labvolume", fmt.format(run.litresPerMinute * 60), "L");
    metric("labdrop", drops[order[0]].toFixed(3), "m");
    metric(
      "labaffected",
      drops.filter((d) => d >= 0.05).length,
      "/ " + drops.length,
    );
    writing("labbase", control.pressure[i].toFixed(3) + " m");
    writing("labnow", run.pressure[i].toFixed(3) + " m");
    writing(
      "labstate",
      site.id + " · " + (sealed ? "sealed" : diameter + " mm opening"),
    );
    writing("seal", sealed ? "Reopen leak" : "Seal opening");
    byId("labtop").replaceChildren();
    if (sealed) writing("labtop", "All sensors match their sealed reference.");
    else
      for (const index of order.slice(0, 4)) {
        const row = document.createElement("div");
        row.className = "deltarow";
        const track = document.createElement("span");
        track.className = "track";
        const fill = document.createElement("i");
        fill.style.width =
          (100 * Math.max(0, drops[index])) / (drops[order[0]] || 1) + "%";
        track.append(fill);
        row.append(lab.sensors[index], track, drops[index].toFixed(3) + " m");
        byId("labtop").append(row);
      }
    const pipe = net.pipes.find((p) => p[0] === site.id);
    drawMap(pipe, drops, i);
  }
  pipeSelect.onchange = () => {
    sealed = false;
    render(true);
  };
  byId("aperture").onchange = () => {
    sealed = false;
    render(true);
  };
  byId("seal").onclick = () => {
    sealed = !sealed;
    render();
  };
  sensorSelect.onchange = () => render();
  canvas.onclick = (e) => {
    const rect = canvas.getBoundingClientRect();
    let best = 15,
      picked = -1;
    markers.forEach(([x, y], i) => {
      const d = Math.hypot(x - e.clientX + rect.left, y - e.clientY + rect.top);
      if (d < best) {
        best = d;
        picked = i;
      }
    });
    if (picked !== -1) {
      sensorSelect.value = String(picked);
      render();
    }
  };
  new ResizeObserver(() => {
    if (!byId("lab").hidden) render();
  }).observe(canvas);
  render(true);
}

function showMetrics(m, budget, method) {
  byId("metrics").replaceChildren();
  const scores = m.budgets[budget];
  const paired = scores[method];
  const labels = [
    ["Nearest sensor", scores.baseline.before],
    ["Nearest + reading", scores.baseline.after],
    ["Multiple sensors", scores.rank.before],
    ["Multi + reading", scores.rank.after],
  ];
  for (const [label, value] of labels) {
    const row = document.createElement("div");
    row.className = "barrow";
    const text = document.createElement("span");
    text.textContent = label;
    const track = document.createElement("div");
    track.className = "track";
    const bar = document.createElement("i");
    bar.style.width = (100 * value) / m.active + "%";
    track.append(bar);
    const score = document.createElement("span");
    score.className = "mono";
    score.textContent = value + "/" + m.active;
    row.append(text, track, score);
    byId("metrics").append(row);
  }
  const note = document.createElement("p");
  note.className = "note";
  note.textContent =
    "Days with at least one recorded pipe inside " +
    fmt.format(budget) +
    " m. For the selected method, the extra reading turned " +
    paired.gained +
    " misses into hits and " +
    paired.lost +
    " hits into misses.";
  byId("metrics").append(note);
}
async function start() {
  const [net, geo, cases, metrics, daily, lab] = await Promise.all(
    ["network", "cartography", "cases", "results", "evaluation", "lab"].map(
      loadData,
    ),
  );
  const draw = networkMap(net, geo),
    updateFlow = flowMeters(net.flowNames),
    visible = visibleSensors(net);
  hydraulicLab(net, lab);
  let blindCase = null,
    brief = "";
  const activeCase = () => blindCase || cases[Number(byId("cases").value)];
  function view() {
    const inLab = location.hash === "#lab";
    byId("lab").hidden = !inLab;
    byId("investigation").hidden = inLab;
    for (const [id, on] of [
      ["lab-tab", inLab],
      ["invest-tab", !inLab],
    ]) {
      if (on) byId(id).setAttribute("aria-current", "page");
      else byId(id).removeAttribute("aria-current");
    }
    if (inLab) stop();
    if (location.hash === "#lab" || location.hash === "#investigation")
      window.scrollTo(0, 0);
    else if (["#network", "#telemetry", "#benchmark"].includes(location.hash))
      document.querySelector(location.hash).scrollIntoView();
  }
  let timer = null,
    measured = false,
    revealed = false;
  const dateFormat = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  cases.forEach((c, i) =>
    byId("cases").add(
      new Option(
        dateFormat.format(
          new Date(c.frames[0].time.slice(0, 10) + "T12:00:00Z"),
        ),
        i,
      ),
    ),
  );
  const randomOption = new Option("Blind snapshot", "blind");
  randomOption.disabled = true;
  randomOption.hidden = true;
  byId("cases").add(randomOption);
  byId("cases").value = String(cases.length - 1);
  metric(
    "network-km",
    (net.pipes.reduce((s, p) => s + p[3], 0) / 1000).toFixed(1),
    "km",
  );
  writing("assetcount", net.pipes.length + " pipes");
  function render() {
    const c = activeCase(),
      t = Number(byId("time").value),
      f = c.frames[t];
    const first = investigate(net, f, visible),
      extra = first.next;
    const indices = measured && extra !== null ? [...visible, extra] : visible;
    const current = indices === visible ? first : investigate(net, f, indices);
    const method = byId("method").value,
      budget = Number(byId("budget").value);
    const list = shortlist(net, current[method], budget),
      before = shortlist(net, first[method], budget);
    showMetrics(metrics, budget, method);
    byId("play").disabled = !!blindCase;
    byId("time").disabled = !!blindCase;
    writing(
      "blindstate",
      blindCase
        ? "Blind snapshot · " + (revealed ? f.time.slice(0, 10) : "date hidden")
        : "",
    );
    metric("sensors", indices.length, "/ " + net.sensors.length);
    metric("search-km", fmt.format(list.length), "m");
    metric("pipe-count", list.pipes.length, "/ " + net.pipes.length);
    writing("clock", f.time.slice(11, 16));
    byId("time").setAttribute("aria-valuetext", f.time);
    writing(
      "ids",
      list.pipes.map((p) => p[0]).join(" · ") ||
        "No pipes shortlisted at this time.",
    );
    const i = current.strongest;
    writing(
      "status",
      i === undefined ? "Below alert threshold" : "Pressure anomaly",
    );
    if (i === undefined) {
      writing("pressure", "No alert");
      writing(
        "evidence",
        "Visible readings are below the investigation threshold.",
      );
    } else {
      metric("pressure", f.pressure[i].toFixed(2), "m head");
      writing(
        "evidence",
        "Sensor " +
          net.sensors[i] +
          " · expected " +
          f.expected[i].toFixed(2) +
          " m. Largest standardized pressure drop.",
      );
    }
    const deficits = indices
      .map((index) => ({ index, drop: f.expected[index] - f.pressure[index] }))
      .filter((row) => row.drop > 0)
      .sort((a, b) => b.drop - a.drop)
      .slice(0, 3);
    byId("balances").replaceChildren(
      ...deficits.map(({ index, drop }) => {
        const row = document.createElement("div");
        row.className = "balance";
        const track = document.createElement("span");
        track.className = "track";
        const fill = document.createElement("i");
        fill.style.width = (100 * drop) / deficits[0].drop + "%";
        track.append(fill);
        const value = document.createElement("output");
        value.textContent = "−" + drop.toFixed(2) + " m";
        row.append(net.sensors[index], track, value);
        return row;
      }),
    );
    byId("measure").disabled = measured || extra === null;
    writing("measure", measured ? "Reading added" : "Take extra reading");
    writing(
      "advice",
      extra === null
        ? "No field reading recommended at this time."
        : measured
          ? "Sensor " +
            net.sensors[extra] +
            " recorded " +
            f.pressure[extra].toFixed(2) +
            " m. The inspection shortlist has been recalculated."
          : "Measure at " +
            net.sensors[extra] +
            ". This location best separates the leading pipe candidates.",
    );
    const active = revealed ? c.answers[t] : [];
    const hits = (pipes) => pipes.filter((p) => active.includes(p[0])).length;
    writing(
      "answer",
      revealed
        ? "Before: " +
            hits(before.pipes) +
            "/" +
            active.length +
            " recorded pipes. Current: " +
            hits(list.pipes) +
            "/" +
            active.length +
            ". " +
            active.join(", ")
        : "",
    );
    writing(
      "reveal",
      revealed ? "Hide recorded leaks" : "Reveal recorded leaks",
    );
    const pipeLines = list.pipes.map(
      ([id, a, b, length]) =>
        id +
        " | " +
        a +
        " to " +
        b +
        " | " +
        length +
        " m | diameter " +
        geo.diameters[id] +
        " mm",
    );
    brief = [
      "PipeTrace inspection brief",
      "Simulated L-Town benchmark",
      "Snapshot: " + (blindCase && !revealed ? "blind snapshot" : f.time),
      "Method: " + byId("method").selectedOptions[0].text,
      "Budget: " + budget + " m, shortlisted: " + list.length.toFixed(1) + " m",
      "Sensors used: " + indices.length + " of " + net.sensors.length,
      byId("evidence").textContent,
      byId("advice").textContent,
      "",
      "Ranked candidate pipes",
      ...pipeLines,
      "",
      revealed ? byId("answer").textContent : "Recorded locations withheld.",
    ].join("\n");
    updateFlow(c.frames, t);
    draw({
      list: list.pipes,
      active,
      visible: indices,
      extra,
      measured,
      frame: f,
    });
    byId("step").disabled = t >= c.frames.length - 1;
  }
  function stop() {
    clearInterval(timer);
    timer = null;
    writing("play", "▶︎");
    byId("play").setAttribute("aria-label", "Play replay");
  }
  function reset() {
    measured = false;
    revealed = false;
    render();
  }
  function step() {
    const slider = byId("time");
    slider.value = Math.min(+slider.max, +slider.value + 1);
    reset();
    if (+slider.value >= +slider.max) stop();
  }
  byId("play").onclick = () => {
    if (timer) {
      stop();
      return;
    }
    if (+byId("time").value >= +byId("time").max) {
      byId("time").value = 0;
      reset();
    }
    writing("play", "Ⅱ");
    byId("play").setAttribute("aria-label", "Pause replay");
    timer = setInterval(step, 1100);
  };
  byId("method").onchange = byId("budget").onchange = () => {
    stop();
    render();
  };
  byId("export").onclick = () => {
    const url = URL.createObjectURL(
      new Blob([brief], { type: "text/plain;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "pipetrace-inspection.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  byId("blind").onclick = () => {
    stop();
    const f = daily[Math.floor(Math.random() * daily.length)];
    blindCase = { frames: [f], answers: [f.answer] };
    byId("cases").value = "blind";
    byId("time").max = 0;
    byId("time").value = 0;
    reset();
  };
  byId("cases").onchange = () => {
    blindCase = null;
    stop();
    byId("time").value = 0;
    byId("time").max = cases[+byId("cases").value].frames.length - 1;
    reset();
  };
  byId("step").onclick = () => {
    stop();
    step();
  };
  byId("time").oninput = () => {
    stop();
    reset();
  };
  byId("measure").onclick = () => {
    stop();
    measured = true;
    render();
  };
  byId("reveal").onclick = () => {
    stop();
    revealed = !revealed;
    render();
  };
  window.addEventListener("hashchange", view);
  view();
  render();
}
start().catch((error) => {
  byId("problem").hidden = false;
  writing("problem", error.message + ". Reload the page to retry.");
});
