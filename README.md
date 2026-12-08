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
* Student IDs: an optional, unique school ID for each student
* Check-out: the last time the camera sees a student during class
* Class schedules with late and early-leave minutes (on time, late, left early)
* Times shown in the class camera's time zone, with the UTC offset
* Excel export of attendance (daily log and register)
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

### Students and student IDs

In **Students**, choose **Add student** or open a student and choose **Edit**.
**Student ID** is the school's own ID, such as `e20210123`. It is optional,
must be unique (saving a duplicate shows "Another student already has the ID
…"), and is stored in `students.student_code`. The ID shows in the student
list, the class roster, today's attendance, the Attendance page and the Excel
export, and the student search matches names and IDs. A student without an ID
appears in the export under the app's internal ID, with a note.

### Class schedules, late and leaving early

Open a class in **Classes** and set its start time, end time and time zone.
The time zone is where the class camera is, such as `Asia/Phnom_Penh`; every
time in the app and the export uses that clock, with its UTC offset beside it.
An end before the start belongs to the next local day.

Two settings decide the status of each check-in:

* **Late, minutes after start:** a first check-in more than this many minutes
  after the start is marked Late.
* **Leaving early, minutes before end:** a check-out more than this many minutes
  before the end counts as leaving early.

The form shows the result as clock times, for example "Arriving after 08:10 is
late" and "Leaving before 09:45 is early", with a bar across the class hours.
The two settings together must be shorter than the class. Use **Check a date**
to see the saved times for one date where clocks change for summer time.
Schedules are stored in the backend's local SQLite file; set
`ATTENDANCE_SCHEDULE_DB` to choose a persistent location per deployment.

### Check-in and check-out

The camera records a check-in the first time it recognizes a student during
class, once per class date. Check-out is the last time the camera sees that
student during class: it moves forward at most once a minute while the student
stays in view, and again whenever they come back into view. It never moves back
and is not recorded after the class ends. It is stored in
`attendance.check_out`.

Leaving early is decided only once the class has ended. A student seen only at
check-in counts as leaving early, so keep the camera running until the class
ends. Hours logged is check-out minus check-in.

### Exporting to Excel

Open **Attendance**, select a class and date range, then choose **Load
records** and **Export Excel**. The workbook has two sheets:

* **Daily log:** class details, the attendance key and one row per student and
  date with ID, name, check-in, check-out, UTC offset, status, minutes late,
  minutes left early and hours logged.
* **Register:** one row per student and one column per recorded date, with
  totals for each code.

Status codes: **A** attended, **L** late, **E** left early, **LE** late and left
early, **X** absent. Students on the class roster with no check-in on a recorded
date are marked X, including today's date while the class may still be running.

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

### 4. Database Setup

The student ID and check-out need two columns that the original tables do not
have. Open the Supabase dashboard, go to **SQL Editor**, paste the contents of
`backend-gpu/migrations/2026-12-08_student_code_and_check_out.sql` and run it.
The script is safe to run more than once. Until it has run, the students,
roster and attendance requests fail.

### 5. Frontend Setup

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

### 6. Go Setup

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
