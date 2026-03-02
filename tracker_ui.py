import argparse
import random
import re
import threading
import time
from typing import Dict, List
from urllib.request import urlopen, Request
from urllib.error import URLError

from flask import Flask, jsonify, render_template, request, Response
import serial


DEFAULT_SENSOR_SIZE = 96
OLD_FORMAT_PATTERN = re.compile(
    r"^\s*([A-Za-z0-9_-]+)\s+\(([0-9.]+)\)\s+\[\s*x:\s*(\d+),\s*y:\s*(\d+),\s*width:\s*(\d+),\s*height:\s*(\d+)\s*\]"
)


app = Flask(__name__)

state_lock = threading.Lock()
latest_state: Dict = {
    "frame_id": 0,
    "timestamp": 0.0,
    "detections": [],
    "source": "boot",
    "cam_url": None,  # http://IP/cam voor live beeld
}


def _normalize_detection(det: Dict) -> Dict:
    x = int(det["x"])
    y = int(det["y"])
    w = max(1, int(det["width"]))
    h = max(1, int(det["height"]))
    return {
        "label": det.get("label", "person"),
        "score": round(float(det.get("score", 0.0)), 4),
        "x": x,
        "y": y,
        "width": w,
        "height": h,
        "cx": x + (w / 2.0),
        "cy": y + (h / 2.0),
    }


def publish_frame(detections: List[Dict], source: str) -> None:
    normalized = [_normalize_detection(d) for d in detections]
    now = time.time()
    with state_lock:
        latest_state["frame_id"] += 1
        latest_state["timestamp"] = now
        latest_state["detections"] = normalized
        latest_state["source"] = source


def serial_reader_thread(port: str, baudrate: int) -> None:
    frame_buffer: List[Dict] = []
    collecting_frame = False

    while True:
        try:
            with serial.Serial(port, baudrate=baudrate, timeout=1) as ser:
                print(f"[serial] Connected: {port} @ {baudrate}")
                while True:
                    raw = ser.readline()
                    if not raw:
                        continue

                    line = raw.decode(errors="ignore").strip()
                    if not line:
                        continue

                    if line == "FRAME_START":
                        collecting_frame = True
                        frame_buffer = []
                        continue

                    if line == "FRAME_END":
                        publish_frame(frame_buffer, "structured")
                        collecting_frame = False
                        frame_buffer = []
                        continue

                    if line.startswith("DET,"):
                        parts = line.split(",")
                        if len(parts) == 7:
                            try:
                                frame_buffer.append(
                                    {
                                        "label": parts[1],
                                        "score": float(parts[2]),
                                        "x": int(parts[3]),
                                        "y": int(parts[4]),
                                        "width": int(parts[5]),
                                        "height": int(parts[6]),
                                    }
                                )
                            except ValueError:
                                pass
                        continue

                    if line.startswith("CAM_IP:"):
                        ip = line[7:].strip()
                        if ip:
                            with state_lock:
                                latest_state["cam_url"] = f"http://{ip}/cam"
                            print(f"[serial] Live camera: http://{ip}/cam")
                        continue

                    m = OLD_FORMAT_PATTERN.match(line)
                    if m and not collecting_frame:
                        publish_frame(
                            [
                                {
                                    "label": m.group(1),
                                    "score": float(m.group(2)),
                                    "x": int(m.group(3)),
                                    "y": int(m.group(4)),
                                    "width": int(m.group(5)),
                                    "height": int(m.group(6)),
                                }
                            ],
                            "legacy",
                        )
        except serial.SerialException as e:
            print(f"[serial] Waiting for port {port}: {e}")
            time.sleep(2)


def demo_thread(sensor_size: int) -> None:
    walkers: List[Dict] = []
    target_min = 1
    target_max = 3

    while True:
        # Spawn occasionally so people appear to walk through the area.
        target_count = random.randint(target_min, target_max)
        if len(walkers) < target_count and random.random() < 0.35:
            w = random.choice([8, 10, 12, 14])
            h = random.choice([8, 10, 12, 14, 16])
            walkers.append(
                {
                    "x": -w - random.randint(0, 14),
                    "y": random.randint(8, max(8, sensor_size - h - 8)),
                    "width": w,
                    "height": h,
                    "vx": random.uniform(1.2, 2.2),
                    "vy": random.uniform(-0.25, 0.25),
                    "score": random.uniform(0.72, 0.95),
                }
            )

        next_walkers: List[Dict] = []
        detections: List[Dict] = []

        for walker in walkers:
            # Smooth forward movement with a little vertical drift.
            walker["x"] += walker["vx"]
            walker["y"] += walker["vy"] + random.uniform(-0.08, 0.08)
            walker["y"] = max(0, min(sensor_size - walker["height"], walker["y"]))
            walker["score"] = max(0.6, min(0.98, walker["score"] + random.uniform(-0.015, 0.015)))

            if walker["x"] <= sensor_size + 3:
                next_walkers.append(walker)
                detections.append(
                    {
                        "label": "person",
                        "score": walker["score"],
                        "x": int(round(walker["x"])),
                        "y": int(round(walker["y"])),
                        "width": int(walker["width"]),
                        "height": int(walker["height"]),
                    }
                )

        walkers = next_walkers
        publish_frame(detections, "demo")
        time.sleep(0.55)


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/state")
def api_state():
    with state_lock:
        payload = dict(latest_state)

    age_ms = int((time.time() - payload["timestamp"]) * 1000) if payload["timestamp"] else None
    payload["age_ms"] = age_ms
    payload["stale"] = True if age_ms is None else age_ms > 2000
    return jsonify(payload)


@app.route("/api/cam")
def api_cam():
    """Proxy voor ESP32 camera — browser haalt van localhost, geen caching/CORS."""
    ip = request.args.get("ip", "").strip()
    if not ip:
        return "Missing ip", 400
    url = f"http://{ip}/cam"
    try:
        req = Request(url, headers={"Cache-Control": "no-cache", "User-Agent": "SensorTrack/1.0"})
        with urlopen(req, timeout=5) as r:
            data = r.read()
            ct = r.headers.get("Content-Type", "image/jpeg")
    except (URLError, OSError) as e:
        print(f"[cam] Proxy failed {url}: {e}")
        return str(e), 503
    resp = Response(data, mimetype=ct)
    resp.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    resp.headers["Pragma"] = "no-cache"
    resp.headers["Expires"] = "0"
    return resp


def main() -> None:
    parser = argparse.ArgumentParser(description="ESP32 person tracker web UI")
    parser.add_argument("--port", default="/dev/cu.usbmodem101", help="Serial port of the ESP32")
    parser.add_argument("--baud", type=int, default=115200, help="Serial baudrate")
    parser.add_argument("--host", default="0.0.0.0", help="Web host")
    parser.add_argument("--web-port", type=int, default=8000, help="Web server port")
    parser.add_argument("--demo", action="store_true", help="Use fake demo data instead of serial input")
    parser.add_argument("--sensor-size", type=int, default=DEFAULT_SENSOR_SIZE, help="Sensor grid size")
    parser.add_argument("--esp32-ip", help="ESP32 IP voor live camera (of wordt automatisch van serial gelezen)")
    args = parser.parse_args()

    if args.esp32_ip:
        with state_lock:
            latest_state["cam_url"] = f"http://{args.esp32_ip}/cam"

    if args.demo:
        t = threading.Thread(target=demo_thread, args=(args.sensor_size,), daemon=True)
    else:
        t = threading.Thread(target=serial_reader_thread, args=(args.port, args.baud), daemon=True)
    t.start()

    app.run(host=args.host, port=args.web_port, debug=False)


if __name__ == "__main__":
    main()
