from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel
from app.services.supabase_client import supabase
from datetime import date, datetime, timezone

from app.routers.subject_router import get_subject
from app.routers.student_subject_router import get_students_in_subject
from app.services.attendance_export import build_attendance_workbook
from app.services.class_schedule import load_schedule, session_date, session_times

router = APIRouter(prefix="/attendance", tags=["attendance"])


class AttendanceItem(BaseModel):
    student_id: int
    subject_id: int
    subject_name: str = None  # optional, for display or file export
    timestamp: datetime = None


# ----------------------------
# MARK ATTENDANCE
# ----------------------------
@router.post("")
def mark_attendance_api(item: AttendanceItem):

    """Record a class check-in once per saved attendance date."""
    ts = item.timestamp or datetime.now(timezone.utc)
    ts = ts.replace(tzinfo=timezone.utc) if ts.tzinfo is None else ts.astimezone(timezone.utc)
    schedule = load_schedule(item.subject_id)
    date_only = session_date(schedule, ts) if schedule else ts.date()
    status = "Present"
    if schedule:
        try:
            start, cutoff, end = session_times(schedule, date_only)
        except (ValueError, OverflowError):
            return {"status": "invalid class hours for this date"}
        if not start <= ts < end:
            return {"status": "outside class hours"}
        if ts > cutoff:
            status = "Late"


    existing = (
        supabase.table("attendance")
        .select("*")
        .eq("student_id", item.student_id)
        .eq("subject_id", item.subject_id)
        .eq("date", date_only.isoformat())
        .execute()
    )

    if existing.data:
        return {"status": "already marked"}

    subject = get_subject(item.subject_id)
    if subject["deleted"]:
        return {"status": "class archived"}

    res = (
        supabase.table("attendance")
        .insert(
            {
                "student_id": item.student_id,
                "subject_id": item.subject_id,
                "subject_name": subject["name"],
                "timestamp": ts.isoformat(),  # full datetime
                "date": date_only.isoformat(),  # only date
                "status": status,
            }
        )
        .execute()
    )

    return {"status": "success", "data": res.data}


# ----------------------------
# GET ATTENDANCE BY STUDENT
# ----------------------------
@router.get("/student/{student_id}")
def get_attendance_by_student(student_id: int):
    res = (
        supabase.table("attendance").select("*").eq("student_id", student_id).execute()
    )
    return {"attendance": res.data}


# ----------------------------
# GET ATTENDANCE BY SUBJECT
# ----------------------------
@router.get("/subject/{subject_id}")
def get_attendance_by_subject(subject_id: int):
    res = (
        supabase.table("attendance").select("*").eq("subject_id", subject_id).execute()
    )
    return {"attendance": res.data}


@router.get("")
def get_attendance(subject_id: int, start_date: date, end_date: date):
    """Return ordered attendance records for a class and inclusive saved dates."""
    if start_date > end_date:
        raise HTTPException(422, "Start date must be on or before end date.")

    records = []
    page_size = 500
    while True:
        page = (
            supabase.table("attendance")
            .select("id,student_id,students(name),date,timestamp,status")
            .eq("subject_id", subject_id)
            .gte("date", start_date.isoformat())
            .lte("date", end_date.isoformat())
            .order("date")
            .order("timestamp", nullsfirst=True)
            .order("id")
            .range(len(records), len(records) + page_size - 1)
            .execute()
            .data
        )
        records.extend(page)
        if len(page) < page_size:
            break

    return [
        {
            "id": row["id"],
            "student_id": row["student_id"],
            "student_name": (row.get("students") or {}).get("name"),
            "date": row["date"],
            "timestamp": row["timestamp"],
            "time": row["timestamp"][11:19] if row["timestamp"] else None,
            "status": row.get("status"),
        }
        for row in records
    ]


@router.get("/export")
def export_attendance(subject_id: int, start_date: date, end_date: date):
    """Download the class register and log for the inclusive saved-date range."""
    subject = get_subject(subject_id)
    records = get_attendance(subject_id, start_date, end_date)
    roster = get_students_in_subject(subject_id)["students"]
    workbook = build_attendance_workbook(subject["name"], start_date, end_date, roster, records)
    filename = f"Attendance_{subject_id}_{start_date}_to_{end_date}.xlsx"
    return Response(
        workbook,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )



@router.get("/today")
def get_today_attendance(subject_id: int):

    now = datetime.now(timezone.utc)
    schedule = load_schedule(subject_id)
    today = (session_date(schedule, now) if schedule else now.date()).isoformat()

    res = (
        supabase.table("attendance")
        .select(
            """
    id,
    student_id,
    students(name),
    date,
    timestamp,
    status
"""
        )
        .eq("subject_id", subject_id)
        .eq("date", today)
        .order("timestamp", desc=True)
        .execute()
    )

    formatted = []
    for row in res.data:
        formatted.append(
            {
                "id": row["id"],  # IMPORTANT for delete
                "student_id": row["student_id"],
                "student_name": (
                    row["students"]["name"] if row.get("students") else None
                ),
                "timestamp": row["timestamp"],
                "time": row["timestamp"][11:19] if row["timestamp"] else None,
                "status": row.get("status", "Present"),
            }
        )

    return formatted


@router.delete("/{attendance_id}")
def delete_attendance(attendance_id: int):
    res = supabase.table("attendance").delete().eq("id", attendance_id).execute()

    return {"status": "deleted", "deleted": res.data}


@router.post("/reset")
def reset_student_today(student_id: int, subject_id: int):

    now = datetime.now(timezone.utc)
    schedule = load_schedule(subject_id)
    today = (session_date(schedule, now) if schedule else now.date()).isoformat()

    res = (
        supabase.table("attendance")
        .delete()
        .eq("student_id", student_id)
        .eq("subject_id", subject_id)
        .eq("date", today)
        .execute()
    )

    return {"status": "reset", "deleted": res.data}
