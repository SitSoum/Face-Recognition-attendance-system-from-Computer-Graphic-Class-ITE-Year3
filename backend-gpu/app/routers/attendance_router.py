from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel
from app.services.supabase_client import supabase
from datetime import date, datetime, timezone

from app.routers.subject_router import get_subject
from app.routers.student_subject_router import get_students_in_subject
from app.services.attendance_export import build_attendance_workbook
from app.services.class_schedule import DEFAULT_ZONE, describe_attendance, load_schedule, session_date, session_times

router = APIRouter(prefix="/attendance", tags=["attendance"])

RECORD_COLUMNS = "id,student_id,students(name,student_code),date,timestamp,check_out,status"


def parse_instant(value):
    """Read a stored timestamp as an aware UTC datetime, or None."""
    if not value:
        return None
    moment = datetime.fromisoformat(value)
    return moment.replace(tzinfo=timezone.utc) if moment.tzinfo is None else moment.astimezone(timezone.utc)


def format_record(row, schedule, now):
    """Shape one attendance row for the app and the export, with its late and early-leave figures."""
    student = row.get("students") or {}
    check_in, check_out = parse_instant(row.get("timestamp")), parse_instant(row.get("check_out"))
    return {
        "id": row["id"],
        "student_id": row["student_id"],
        "student_code": student.get("student_code"),
        "student_name": student.get("name"),
        "date": row["date"],
        "timestamp": row["timestamp"],
        "check_out": row.get("check_out"),
        "status": row.get("status") or "Present",
        **describe_attendance(schedule, date.fromisoformat(row["date"]), check_in, check_out, now),
    }


def record_check_out(student_id: int, subject_id: int, seen_at: datetime | None = None):
    """Move today's check-out to this sighting when it falls inside class hours and is later than the last one."""
    seen_at = seen_at or datetime.now(timezone.utc)
    schedule = load_schedule(subject_id)
    on = session_date(schedule, seen_at) if schedule else seen_at.date()
    if schedule:
        try:
            _, _, end = session_times(schedule, on)
        except (ValueError, OverflowError):
            return {"status": "invalid class hours for this date"}
        if seen_at >= end:
            return {"status": "outside class hours"}
    rows = (
        supabase.table("attendance").select("id,timestamp,check_out")
        .eq("student_id", student_id).eq("subject_id", subject_id).eq("date", on.isoformat())
        .limit(1).execute().data
    )
    if not rows:
        return {"status": "not checked in"}
    latest = parse_instant(rows[0].get("check_out")) or parse_instant(rows[0].get("timestamp"))
    if latest and seen_at <= latest:
        return {"status": "unchanged"}
    supabase.table("attendance").update({"check_out": seen_at.isoformat()}).eq("id", rows[0]["id"]).execute()
    return {"status": "checked out", "check_out": seen_at.isoformat()}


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
        # A later sighting of someone already checked in moves their check-out forward.
        return {"status": "already marked", "check_out": record_check_out(item.student_id, item.subject_id, ts)}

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
            .select(RECORD_COLUMNS)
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

    schedule = load_schedule(subject_id)
    now = datetime.now(timezone.utc)
    return [format_record(row, schedule, now) for row in records]


@router.get("/export")
def export_attendance(subject_id: int, start_date: date, end_date: date):
    """Download the class register and log for the inclusive saved-date range."""
    subject = get_subject(subject_id)
    records = get_attendance(subject_id, start_date, end_date)
    roster = get_students_in_subject(subject_id)["students"]
    schedule = load_schedule(subject_id)
    time_zone = schedule.time_zone if schedule else DEFAULT_ZONE
    workbook = build_attendance_workbook(subject["name"], start_date, end_date, roster, records, time_zone, schedule)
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

    rows = (
        supabase.table("attendance")
        .select(RECORD_COLUMNS)
        .eq("subject_id", subject_id)
        .eq("date", today)
        .order("timestamp", desc=True)
        .execute()
        .data
    )
    return [format_record(row, schedule, now) for row in rows]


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
