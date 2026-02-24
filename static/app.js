const SENSOR_SIZE = 96;
const canvas = document.getElementById("tracker-canvas");
const ctx = canvas.getContext("2d");

const frameIdEl = document.getElementById("frame-id");
const personCountEl = document.getElementById("person-count");
const sourceEl = document.getElementById("source");
const ageEl = document.getElementById("age");
const statusPill = document.getElementById("status-pill");

function setStatus(text, className) {
  statusPill.textContent = text;
  statusPill.className = `pill ${className}`;
}

function drawGrid() {
  const size = canvas.width;
  const step = size / SENSOR_SIZE;
  ctx.clearRect(0, 0, size, size);

  for (let i = 0; i <= SENSOR_SIZE; i += 8) {
    const p = i * step;
    ctx.strokeStyle = i % 16 === 0 ? "rgba(148, 163, 184, 0.32)" : "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1;

    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
  }
}

function drawDetections(detections) {
  const scale = canvas.width / SENSOR_SIZE;

  detections.forEach((d) => {
    const x = d.x * scale;
    const y = d.y * scale;
    const w = Math.max(1, d.width * scale);
    const h = Math.max(1, d.height * scale);
    const cx = d.cx * scale;
    const cy = d.cy * scale;

    ctx.strokeStyle = "rgba(88, 166, 255, 0.95)";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);

    ctx.fillStyle = "rgba(43, 227, 138, 0.95)";
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();

    const scoreText = `${d.label} ${Math.round(d.score * 100)}%`;
    ctx.font = "14px Inter, sans-serif";
    ctx.fillStyle = "rgba(12, 18, 28, 0.95)";
    const tw = ctx.measureText(scoreText).width + 10;
    ctx.fillRect(x, Math.max(0, y - 20), tw, 18);
    ctx.fillStyle = "rgba(220, 236, 255, 0.95)";
    ctx.fillText(scoreText, x + 5, Math.max(13, y - 6));
  });
}

function render(data) {
  drawGrid();
  drawDetections(data.detections || []);

  frameIdEl.textContent = data.frame_id ?? "-";
  personCountEl.textContent = (data.detections || []).length;
  sourceEl.textContent = data.source ?? "-";
  ageEl.textContent = data.age_ms == null ? "-" : `${data.age_ms} ms`;

  if (data.stale) {
    setStatus("Wachten op live data", "pill-stale");
  } else {
    setStatus("Live", "pill-live");
  }
}

async function poll() {
  try {
    const res = await fetch("/api/state", { cache: "no-store" });
    const data = await res.json();
    render(data);
  } catch (e) {
    setStatus("Server niet bereikbaar", "pill-waiting");
  }
}

drawGrid();
setStatus("Verbinden...", "pill-waiting");
poll();
setInterval(poll, 120);
