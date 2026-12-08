from datetime import date
from zoneinfo import ZoneInfo
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, field_validator
from threading import Lock

from app.services.class_schedule import (
    ClassSchedule, ConversionRequest, describe_instant, load_schedule,
    local_to_utc, save_schedule, schedule_window,
)
from app.services.supabase_client import supabase

router = APIRouter(prefix="/subjects", tags=["subjects"])
subject_write_lock = Lock()


class SubjectItem(BaseModel):
    name: str = Field(min_length=1, max_length=120)

    @field_validator("name", mode="before")
    @classmethod
    def normalize_name(cls, value):
        """Collapse whitespace in a submitted string before validating its length."""
        return " ".join(value.split()) if isinstance(value, str) else value


def get_subject(subject_id):
    """Return the class row for an ID, including archived rows, or raise 404."""
    rows = supabase.table("subjects").select("*").eq("id", subject_id).execute().data
    if not rows:
        raise HTTPException(404, "Class not found.")
    return rows[0]


def list_subjects(include_archived=False):
    """Load class rows in stable ID order and optionally include archived rows."""
    rows = []
    page_size = 500
    while True:
        query = supabase.table("subjects").select("*").order("id")
        if not include_archived:
            query = query.eq("deleted", False)
        page = query.range(len(rows), len(rows) + page_size - 1).execute().data
        rows.extend(page)
        if len(page) < page_size:
            return rows


def ensure_available_name(name, subject_id=None):
    """Reject a normalized name already held by a different active class."""
    normalized = " ".join(name.split()).casefold()
    if any(
        row["id"] != subject_id and " ".join(row["name"].split()).casefold() == normalized
        for row in list_subjects()
    ):
        raise HTTPException(409, "An active class already has that name.")


@router.get("")
def get_subjects(include_archived: bool = False):
    """Return classes for the directory, with archived classes on request."""
    return list_subjects(include_archived)


@router.post("")
def add_subject(item: SubjectItem):
    """Create an active class from a validated name and return the new row list."""
    with subject_write_lock:
        ensure_available_name(item.name)
        return supabase.table("subjects").insert(
            {"name": item.name, "deleted": False}
        ).execute().data


@router.put("/{subject_id}")
def edit_subject(subject_id: int, item: SubjectItem):
    """Rename the identified active class and return its updated row list."""
    with subject_write_lock:
        subject = get_subject(subject_id)
        if subject["deleted"]:
            raise HTTPException(409, "Restore this class before renaming it.")
        ensure_available_name(item.name, subject_id)
        return supabase.table("subjects").update({"name": item.name}).eq(
            "id", subject_id
        ).execute().data


@router.delete("/{subject_id}")
def delete_subject(subject_id: int):
    """Archive the identified class and return its new archived state."""
    with subject_write_lock:
        get_subject(subject_id)
        supabase.table("subjects").update({"deleted": True}).eq("id", subject_id).execute()
    return {"deleted": True}


@router.post("/{subject_id}/restore")
def restore_subject(subject_id: int):
    """Restore an archived class by ID and return its new active state."""
    with subject_write_lock:
        subject = get_subject(subject_id)
        ensure_available_name(subject["name"], subject_id)
        supabase.table("subjects").update({"deleted": False}).eq("id", subject_id).execute()
    return {"deleted": False}

@router.get("/{subject_id}/schedule")
def get_schedule(subject_id: int, on: date | None = None):
    """Return the class schedule and UTC preview for the optional local date."""
    get_subject(subject_id)
    schedule = load_schedule(subject_id)
    try:
        window = schedule_window(schedule, on) if schedule else None
        warning = None
    except (OverflowError, ValueError) as exc:
        window = None
        warning = str(exc)
    return {"schedule": schedule, "window": window, "preview_warning": warning}


@router.put("/{subject_id}/schedule")
def update_schedule(subject_id: int, schedule: ClassSchedule):
    """Save settings for an active class and return the stored recurring times."""
    with subject_write_lock:
        if get_subject(subject_id)["deleted"]:
            raise HTTPException(409, "Restore this class before changing its schedule.")
        save_schedule(subject_id, schedule)
    return schedule


@router.post("/{subject_id}/schedule/convert")
def convert_schedule_time(subject_id: int, item: ConversionRequest):
    """Convert one local or UTC timestamp using the class time zone."""
    get_subject(subject_id)
    schedule = load_schedule(subject_id)
    if not schedule:
        raise HTTPException(409, "Set a schedule before converting times for this class.")
    zone = ZoneInfo(schedule.time_zone)
    try:
        instant = item.utc if item.utc is not None else local_to_utc(item.local, zone, item.fold)
        return describe_instant(instant, zone)
    except (OverflowError, ValueError) as exc:
        raise HTTPException(422, str(exc)) from exc
