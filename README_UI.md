# ESP32 Person Tracker UI

## Live camera

Om het live camerabeeld te zien:

1. **WiFi configureren** in `esp32_camera3/esp32_camera3.ino`:
   ```cpp
   #define WIFI_SSID     "jouw_wifi_naam"
   #define WIFI_PASSWORD "jouw_wachtwoord"
   ```

2. **Upload** de sketch naar de ESP32.

3. Na opstarten print de ESP32 in de Serial Monitor:
   ```
   WiFi OK. Live camera: http://192.168.1.xxx/cam
   CAM_IP:192.168.1.xxx
   ```

4. De Python UI leest `CAM_IP:` automatisch van serial en toont het beeld.  
   Of vul handmatig het ESP32-IP in en klik **Toon**.

## Starten

```bash
cd "/Users/tymo/Documents/CAS_Projects/Sensor_Positioning"
source .venv/bin/activate
python3 tracker_ui.py --port /dev/cu.usbmodem1101 --baud 115200 --web-port 8000
```

Open: http://localhost:8000

## Demo (zonder hardware)

```bash
python3 tracker_ui.py --demo
```
