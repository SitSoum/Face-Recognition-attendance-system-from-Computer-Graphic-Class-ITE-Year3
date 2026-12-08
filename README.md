# YOLO + ArcFace Face Recognition Attendance System

A face recognition attendance system that uses **YOLO-face** for face detection and **ArcFace** for face recognition.

The project consists of a Python backend and a React frontend, with Supabase used for data storage and other backend services.

## Features

* Face detection using YOLO-face
* Face recognition using ArcFace
* Attendance management
* Python backend API
* React frontend
* Supabase integration

## Project Structure

```text
yolo_arcface_face_recognition_attendance_system/
│
│
├── backend-gpu/
│   └── Python backend
│
├── frontend/
│   └── React frontend
│
├── .gitignore
└── README.md
```

## Technologies

### Backend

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

The Go HTTP entry point is in backend-go/cmd/attendance. Its configuration
and routing live under backend-go/internal. It serves health and readiness
and forwards the app API to the existing Python service. The Python service
owns Supabase access, workbook generation and YOLO/ArcFace inference.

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
python -m venv venv
```

Windows:

```bash
venv\Scripts\activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

### 3. Environment Variables

Create a `.env` file in the appropriate backend directory.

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
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

Start the development server:

```bash
npm run dev
```

## Running the Project

Start the Python backend first with terminal.

```bash
cd backend-gpu
uvicorn main:app --reload
```

Then open up another terminal start the React frontend:

```bash
cd frontend
npm run dev
```

Open the URL shown by Vite in your browser.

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
