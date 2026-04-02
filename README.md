# Drone 2 DOF — Flight Telemetry Dashboard

A professional Electron.js desktop application for monitoring drone attitude (Roll, Pitch, Yaw), vibration, thrust, and system telemetry via serial COM port.

---

## Features

- **Artificial Horizon (ADI)** — Smooth animated horizon with roll bank arc and pitch ladder
- **Real-time Roll & Pitch Chart** — Scrolling line chart
- **Vibration & Thrust Chart** — Dual-channel scrolling chart
- **Serial COM Port** — Auto-detect, connect/disconnect, configurable baud rate
- **Data Logging** — Start/Stop and Download CSV with timestamps
- **White & Gray Design** — Professional dark instrument theme
- **Custom Titlebar** — Frameless window with minimize/maximize/close

---

## Setup

### 1. Install Node.js
Download from https://nodejs.org (v18+ recommended)

### 2. Install dependencies
```bash
cd drone-2dof
npm install
```

### 3. Run the application
```bash
npm start
```

---

## Serial Data Format

The application expects newline-terminated ASCII from the COM port.

**Format:**
```
ROLL:0.0,PITCH:0.0,YAW:0.0,VIB:0.0000,THRUST:0,PRESSURE:1013.25,LOAD:45,BMP:1013.25
```

- Keys are case-insensitive
- Delimiters: comma, semicolon, or space
- Missing keys are ignored (last value retained)
- Thrust unit: kilograms (max 20 kg)

**Arduino example:**
```cpp
Serial.print("ROLL:"); Serial.print(roll, 2);
Serial.print(",PITCH:"); Serial.print(pitch, 2);
Serial.print(",YAW:"); Serial.print(yaw, 2);
Serial.print(",VIB:"); Serial.print(vibration, 4);
Serial.print(",THRUST:"); Serial.println(thrust, 2);
```

---

## Data Logging

1. Click **▶ Start Logging** to begin recording
2. Click **■ Stop Logging** when done
3. Click **↓ Download CSV** to save to disk

CSV columns: `timestamp, roll, pitch, yaw, vibration, thrust, pressure, load`

---

## Troubleshooting

| Issue | Fix |
|-------|-----|
| No ports listed | Click Refresh; check USB cable; install CH340/CP2102 driver |
| Connection fails | Verify baud rate matches firmware; close other serial monitors |
| Data not updating | Check serial format matches expected schema above |
