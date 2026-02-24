import argparse
import random
import re
import threading
import time
from typing import Dict, List

from flask import Flask, jsonify, render_template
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
    while True:
        count = random.choice([0, 1, 1, 2, 2, 3])
        detections = []
        for _ in range(count):
            w = random.choice([8, 10, 12, 16])
            h = random.choice([8, 10, 12, 16])
            x = random.randint(0, max(0, sensor_size - w))
            y = random.randint(0, max(0, sensor_size - h))
            detections.append(
                {
                    "label": "person",
                    "score": random.uniform(0.62, 0.97),
                    "x": x,
                    "y": y,
                    "width": w,
                    "height": h,
                }
            )
        publish_frame(detections, "demo")
        time.sleep(0.25)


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


def main() -> None:
    parser = argparse.ArgumentParser(description="ESP32 person tracker web UI")
    parser.add_argument("--port", default="/dev/cu.usbmodem1101", help="Serial port of the ESP32")
    parser.add_argument("--baud", type=int, default=115200, help="Serial baudrate")
    parser.add_argument("--host", default="0.0.0.0", help="Web host")
    parser.add_argument("--web-port", type=int, default=8000, help="Web server port")
    parser.add_argument("--demo", action="store_true", help="Use fake demo data instead of serial input")
    parser.add_argument("--sensor-size", type=int, default=DEFAULT_SENSOR_SIZE, help="Sensor grid size")
    args = parser.parse_args()

    if args.demo:
        t = threading.Thread(target=demo_thread, args=(args.sensor_size,), daemon=True)
    else:
        t = threading.Thread(target=serial_reader_thread, args=(args.port, args.baud), daemon=True)
    t.start()

    app.run(host=args.host, port=args.web_port, debug=False)


if __name__ == "__main__":
    main()
