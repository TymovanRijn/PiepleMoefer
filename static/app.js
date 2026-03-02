const SENSOR   = 96;
const TRAIL_LEN = 18;
const POLL_MS   = 150;
const HIST_MAX  = 60;

const canvas   = document.getElementById("tracker-canvas");
const ctx      = canvas.getContext("2d");
const histCvs  = document.getElementById("history-canvas");
const histCtx  = histCvs.getContext("2d");

const frameIdEl     = document.getElementById("frame-id");
const personCountEl = document.getElementById("person-count");
const sourceEl      = document.getElementById("source");
const ageEl         = document.getElementById("age");
const statusDot     = document.getElementById("status-dot");
const statusLabel   = document.getElementById("status-label");
const detectionList = document.getElementById("detection-list");
const camImg        = document.getElementById("cam-img");
const camPlaceholder= document.getElementById("cam-placeholder");
const camIpInput    = document.getElementById("cam-ip-input");
const camConnectBtn = document.getElementById("cam-connect-btn");

// ── State ──────────────────────────────────────────────────────────────────

let trails         = {};
let lastDets       = [];
let histData       = [];
let lastFrameId    = -1;
let camUrl         = null;  // proxy URL: /api/cam?ip=...
let camIp          = null;  // ESP32 IP
let useDirectUrl   = false; // fallback: direct naar ESP32 als proxy faalt

// ── Status ─────────────────────────────────────────────────────────────────

function setStatus(label, cls) {
  statusLabel.textContent = label;
  statusDot.className = `status-dot ${cls}`;
}

// ── Grid ───────────────────────────────────────────────────────────────────

function drawGrid(scale) {
  const sz = canvas.width;
  // subtle background gradient
  const bg = ctx.createLinearGradient(0, 0, 0, sz);
  bg.addColorStop(0, "#080d18");
  bg.addColorStop(1, "#05080f");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, sz, sz);

  for (let i = 0; i <= SENSOR; i += 8) {
    const p = i * scale;
    const major = i % 16 === 0;
    ctx.strokeStyle = major
      ? "rgba(59,130,246,0.18)"
      : "rgba(59,130,246,0.07)";
    ctx.lineWidth = major ? 1 : 0.5;
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(sz, p); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, sz); ctx.stroke();
  }

  // corner crosshairs
  const arm = 18;
  const off = 14;
  [[off, off], [sz-off, off], [off, sz-off], [sz-off, sz-off]].forEach(([cx, cy]) => {
    ctx.strokeStyle = "rgba(59,130,246,0.35)";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(cx - arm, cy); ctx.lineTo(cx + arm, cy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy - arm); ctx.lineTo(cx, cy + arm); ctx.stroke();
  });
}

// ── Trail ──────────────────────────────────────────────────────────────────

function drawTrail(trail, scale) {
  if (trail.length < 2) return;
  for (let i = 1; i < trail.length; i++) {
    const t    = i / trail.length;
    const prev = trail[i - 1];
    const cur  = trail[i];
    ctx.strokeStyle = `rgba(34,211,168,${t * 0.55})`;
    ctx.lineWidth   = t * 5;
    ctx.lineCap     = "round";
    ctx.beginPath();
    ctx.moveTo(prev.cx * scale, prev.cy * scale);
    ctx.lineTo(cur.cx  * scale, cur.cy  * scale);
    ctx.stroke();
  }
}

// ── Detection ─────────────────────────────────────────────────────────────

function drawDetection(d, idx, scale) {
  const x  = d.x  * scale;
  const y  = d.y  * scale;
  const w  = Math.max(scale, d.width  * scale);
  const h  = Math.max(scale, d.height * scale);
  const cx = d.cx * scale;
  const cy = d.cy * scale;
  const r  = 6;

  // box fill
  ctx.fillStyle = "rgba(59,130,246,0.07)";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();

  // box stroke
  ctx.strokeStyle = "rgba(59,130,246,0.85)";
  ctx.lineWidth   = 1.8;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.stroke();

  // glow halo
  const grd = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * 0.9);
  grd.addColorStop(0,   "rgba(34,211,168,0.22)");
  grd.addColorStop(1,   "rgba(34,211,168,0)");
  ctx.fillStyle = grd;
  ctx.fillRect(x - w * 0.5, y - h * 0.5, w * 2, h * 2);

  // center dot with glow
  const dGrd = ctx.createRadialGradient(cx, cy, 0, cx, cy, 14);
  dGrd.addColorStop(0,   "rgba(34,211,168,1)");
  dGrd.addColorStop(0.35,"rgba(34,211,168,0.6)");
  dGrd.addColorStop(1,   "rgba(34,211,168,0)");
  ctx.fillStyle = dGrd;
  ctx.beginPath();
  ctx.arc(cx, cy, 14, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#22d3a8";
  ctx.beginPath();
  ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // score badge
  const pct    = Math.round(d.score * 100);
  const label  = `${d.label}  ${pct}%`;
  ctx.font = "600 13px Inter, sans-serif";
  const tw  = ctx.measureText(label).width;
  const bx  = x;
  const by  = Math.max(0, y - 26);
  const bw  = tw + 14;
  const bh  = 22;

  ctx.fillStyle   = "rgba(59,130,246,0.9)";
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 6);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.fillText(label, bx + 7, by + 15);

  // index number
  ctx.fillStyle   = "rgba(59,130,246,0.9)";
  ctx.beginPath();
  ctx.arc(x + w - 10, y + 10, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.font = "bold 11px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(idx + 1, x + w - 10, y + 14);
  ctx.textAlign = "left";
}

// ── History chart ─────────────────────────────────────────────────────────

function drawHistory() {
  const w = histCvs.width;
  const h = histCvs.height;
  histCtx.clearRect(0, 0, w, h);

  if (histData.length < 2) return;

  const maxVal = Math.max(1, ...histData);
  const step   = w / (HIST_MAX - 1);

  // fill
  const grad = histCtx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "rgba(59,130,246,0.35)");
  grad.addColorStop(1, "rgba(59,130,246,0)");
  histCtx.fillStyle = grad;
  histCtx.beginPath();
  histCtx.moveTo(0, h);
  histData.forEach((v, i) => {
    histCtx.lineTo(i * step, h - (v / maxVal) * (h - 6));
  });
  histCtx.lineTo((histData.length - 1) * step, h);
  histCtx.closePath();
  histCtx.fill();

  // line
  histCtx.strokeStyle = "rgba(59,130,246,0.9)";
  histCtx.lineWidth   = 1.5;
  histCtx.lineJoin    = "round";
  histCtx.beginPath();
  histData.forEach((v, i) => {
    const px = i * step;
    const py = h - (v / maxVal) * (h - 6);
    i === 0 ? histCtx.moveTo(px, py) : histCtx.lineTo(px, py);
  });
  histCtx.stroke();
}

// ── Detection list ────────────────────────────────────────────────────────

function updateDetectionList(dets) {
  detectionList.innerHTML = "";
  if (dets.length === 0) {
    detectionList.innerHTML = `<li style="color:var(--muted);font-size:0.8rem;padding:8px 10px;">Geen detecties</li>`;
    return;
  }
  dets.forEach((d, i) => {
    const li = document.createElement("li");
    li.innerHTML = `
      <div class="det-badge">${i + 1}</div>
      <div class="det-info">
        <span class="det-label">${d.label}</span>
        <span class="det-coords">x: ${d.x}, y: ${d.y} &nbsp;·&nbsp; ${d.width}×${d.height}</span>
      </div>
      <span class="det-score">${Math.round(d.score * 100)}%</span>
    `;
    detectionList.appendChild(li);
  });
}

// ── Render ────────────────────────────────────────────────────────────────

function render(data) {
  const dets  = data.detections || [];
  const scale = canvas.width / SENSOR;

  // update trails
  const seen = new Set();
  dets.forEach((d, i) => {
    const id = `${d.x}-${d.y}-${i}`;
    seen.add(id);
    if (!trails[id]) trails[id] = [];
    trails[id].push({ cx: d.cx, cy: d.cy });
    if (trails[id].length > TRAIL_LEN) trails[id].shift();
  });
  // clean up stale trails
  Object.keys(trails).forEach(k => { if (!seen.has(k)) delete trails[k]; });

  drawGrid(scale);
  Object.values(trails).forEach(t => drawTrail(t, scale));
  dets.forEach((d, i) => drawDetection(d, i, scale));

  // metrics
  if (data.frame_id !== lastFrameId) {
    lastFrameId = data.frame_id;
    histData.push(dets.length);
    if (histData.length > HIST_MAX) histData.shift();
  }

  frameIdEl.textContent     = data.frame_id ?? "—";
  personCountEl.textContent = dets.length;
  sourceEl.textContent      = data.source ?? "—";
  ageEl.textContent         = data.age_ms == null ? "—" : `${data.age_ms} ms`;

  if (data.stale) {
    setStatus("Wachten op data…", "dot-stale");
  } else {
    setStatus("Live", "dot-live");
  }

  updateDetectionList(dets);
  drawHistory();

  // Live camera — proxy of direct
  const rawUrl = data.cam_url || null;
  const ip = extractIp(rawUrl) || camIp;
  if (ip) {
    camIp = ip;
    camUrl = useDirectUrl ? "http://" + ip + "/cam" : "/api/cam?ip=" + encodeURIComponent(ip);
    camPlaceholder.classList.add("hidden");
    camImg.classList.remove("hidden");
  } else if (camIp && camUrl) {
    camPlaceholder.classList.add("hidden");
    camImg.classList.remove("hidden");
  } else {
    camPlaceholder.classList.remove("hidden");
    camImg.classList.add("hidden");
    camImg.removeAttribute("src");
  }
}

function extractIp(url) {
  if (!url || typeof url !== "string") return null;
  const m = url.match(/\/\/([^\/:]+)/);
  return m ? m[1] : null;
}

// ── Poll ──────────────────────────────────────────────────────────────────

async function poll() {
  try {
    const res  = await fetch("/api/state", { cache: "no-store" });
    const data = await res.json();
    render(data);
  } catch {
    setStatus("Server niet bereikbaar", "dot-waiting");
  }
}

// ── Live camera refresh ────────────────────────────────────────────────────

async function refreshCam() {
  if (!camIp) return;
  const url = useDirectUrl
    ? "http://" + camIp + "/cam?t=" + Date.now()
    : "/api/cam?ip=" + encodeURIComponent(camIp) + "&t=" + Date.now();
  try {
    const res = await fetch(url, { cache: "no-store", mode: useDirectUrl ? "cors" : "same-origin" });
    if (res.ok) {
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      if (camImg._prevBlob) URL.revokeObjectURL(camImg._prevBlob);
      camImg._prevBlob = blobUrl;
      camImg.src = blobUrl;
    }
  } catch (_) {}
}

// ── Init ──────────────────────────────────────────────────────────────────

drawGrid(canvas.width / SENSOR);
setStatus("Verbinden…", "dot-waiting");
poll();
setInterval(poll, POLL_MS);
setInterval(refreshCam, 200);

camConnectBtn.addEventListener("click", () => {
  const ip = (camIpInput.value || "").trim();
  if (ip) {
    camIp = ip;
    camUrl = useDirectUrl ? "http://" + ip + "/cam" : "/api/cam?ip=" + encodeURIComponent(ip);
    camImg.classList.remove("hidden");
    camPlaceholder.classList.add("hidden");
    refreshCam();
  }
});

camImg.addEventListener("error", () => {
  if (camIp && !useDirectUrl) {
    useDirectUrl = true;
    camUrl = "http://" + camIp + "/cam";
    camImg.src = camUrl + "?t=" + Date.now();
  }
});
