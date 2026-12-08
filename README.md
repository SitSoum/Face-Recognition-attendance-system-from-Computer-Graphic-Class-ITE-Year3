# YOLO + ArcFace Face Recognition Attendance System

A face recognition attendance system that uses **YOLO-face** for face detection and **ArcFace** for face recognition.

The project has three parts: a Go HTTP gateway that the browser talks to, a Python service that does the face detection, recognition, Supabase access and Excel export, and a React frontend.

```text
Browser (React, :5173)  ->  Go gateway (:8000)  ->  Python service (:8001)  ->  Supabase
```

## Features

* Face detection using YOLO-face
* Face recognition using ArcFace
* Attendance management
* Go HTTP gateway in front of the Python API
* Class schedules with a grace period (Present / Late)
* Excel export of attendance (register and check-in log)
* React frontend
* Supabase integration

## Project Structure

```text
yolo_arcface_face_recognition_attendance_system/
│
│
├── backend-go/
│   ├── cmd/attendance/      Go gateway entry point
│   └── internal/            config and HTTP routing
│
├── backend-gpu/
│   └── Python service (FastAPI, YOLO, ArcFace)
│
├── commands/
│   └── Windows setup, start and check commands
│
├── frontend/
│   └── React frontend
│
├── .gitignore
└── README.md
```

## Technologies

### Backend

* Go (standard library `net/http`, no third-party packages)
* Python
* YOLO
* ArcFace
* FastAPI
* Supabase

### Frontend

* React
* JavaScript
* Vite

### Database / Services

* Supabase

## Windows commands

- [Setup and installations](commands/setup.txt)
- [Start the backend and frontend](commands/spinup.txt)
- [Run model rebuilds, exports, and checks](commands/code-run-commands.txt)

## Go gateway

The browser and the frontend call the Go gateway, not the Python service.
The gateway is in `backend-go/cmd/attendance`, with its configuration and
routing under `backend-go/internal`. The Python service still owns Supabase
access, Excel generation and YOLO/ArcFace inference.

What it does:

* `GET /health` answers from Go itself: `{"status":"ok","backend":"go"}`.
* `GET /ready` checks the Python service's `/health` and answers 200 when it
  responds, or 503 when it does not.
* It forwards `/subjects`, `/students`, `/student-subject`, `/student-images`,
  `/attendance`, `/recognize`, `/video_feed_webcam/` and `/video_feed_ip/` to
  the Python service unchanged (path, query and body). Video streams are
  passed through without buffering.
* It handles CORS for the frontend origin only. Other origins get no CORS
  headers. CORS headers from the Python service are dropped so the gateway
  is the only source.
* If the Python service is down, forwarded routes answer 502 with
  `{"detail":"The Python attendance service is unavailable."}`.

Settings (environment variables, all optional):

| Variable | Default | Meaning |
|---|---|---|
| `ATTENDANCE_LISTEN_ADDR` | `127.0.0.1:8000` | Address the gateway listens on |
| `ATTENDANCE_WORKER_URL` | `http://127.0.0.1:8001` | Origin of the Python service |
| `ATTENDANCE_FRONTEND_ORIGIN` | `http://localhost:5173` | The one origin allowed by CORS |

The two URLs must be plain origins (`http` or `https`, no path or query), or
the gateway refuses to start.

Checks, from `backend-go`:

```powershell
go test ./...
go vet ./...
```

## Using the app

To export, open **Attendance**, select a class and date range, then choose
**Load records** and **Export Excel**. The workbook contains a register and a
check-in log. Blank register cells mean there is no saved mark for that student
and date. Dates come from saved attendance records and times display in UTC.

In **Classes**, set the start time, end time, time zone and grace period.
An end before the start belongs to the next local day. Scheduled classes
accept check-ins during the class session and classify them as late after the
grace cutoff. Use the date picker under the schedule to preview UTC times.
The backend stores schedules in its local SQLite file. Set
ATTENDANCE_SCHEDULE_DB to choose a persistent location per deployment.

## Getting Started

### 1. Clone the Repository

```bash
git clone https://github.com/SitSoum/Face-Recognition-attendance-system-from-Computer-Graphic-Class-ITE-Year3.git
cd yolo_arcface_face_recognition_attendance_system
```

### 2. Backend Setup

```bash
cd backend-gpu
```

Create and activate a virtual environment:

```bash
python -m venv .venv
```

Windows:

```bash
.venv\Scripts\activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

### 3. Environment Variables

Create a `.env` file in `backend-gpu` (copy `.env.example`).

Example:

```env
SUPABASE_URL=your_supabase_url
SUPABASE_SERVICE_KEY=your_supabase_service_key
```

Do not commit `.env` files to GitHub.

### 4. Frontend Setup

Open another terminal:

```bash
cd frontend
```

Install dependencies:

```bash
npm install
```

Create a `.env` file if required:

```env
VITE_SUPABASE_URL=your_supabase_url
VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY=your_supabase_public_key
VITE_API_URL=http://localhost:8000
```

`VITE_API_URL` points at the Go gateway. Use the public key here; the service
key stays in the backend.

### 5. Go Setup

Install Go 1.22 or later, then build once to check it:

```bash
cd backend-go
go build ./...
```

## Running the Project

Open three terminals in the project folder.

Terminal 1, the Python service on port 8001:

```bash
cd backend-gpu
.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8001
```

Terminal 2, the Go gateway on port 8000:

```bash
cd backend-go
go run ./cmd/attendance
```

Terminal 3, the React frontend on port 5173:

```bash
cd frontend
npm run dev -- --host localhost --port 5173 --strictPort
```

Open http://localhost:5173. To check everything is connected, open
http://localhost:8000/ready: it should show `{"status":"ready"}`.

**Python-only mode:** skip terminal 2 and start the Python service with
`--port 8000` instead. `/ready` does not exist in this mode; use `/health`.

More commands are in [commands/spinup.txt](commands/spinup.txt).

## Environment Variables

For security, sensitive information should be stored in `.env` files.

Example `.env.example` files can be provided so other developers know which environment variables are required without exposing actual credentials.

## Git Workflow

After making changes:

```bash
git status
git add .
git commit -m "Describe your changes"
git push
```

Do not commit:

```text
.env
node_modules/
__pycache__/
venv/
dist/
```
