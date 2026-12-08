# app/routers/student_router.py

from fastapi import APIRouter, BackgroundTasks, HTTPException
from postgrest.exceptions import APIError
from pydantic import BaseModel, Field, field_validator
from app.services.supabase_client import supabase
from app.utils import process_face_db, progress_store, update_progress
from app.services.subjects import get_subject_by_id
from threading import Lock
import logging

import os
import numpy as np

router = APIRouter(prefix="/students", tags=["students"])


class StudentItem(BaseModel):
    name: str
    # The school's own student ID; blank means none.
    student_code: str | None = Field(default=None, max_length=40)
    subject_ids: list[int] = []

    @field_validator("student_code")
    @classmethod
    def clean_code(cls, value):
        """Trim the school ID and store a blank one as none."""
        value = (value or "").strip()
        return value or None


def save_student_row(write, code):
    """Run an insert or update, turning a duplicate school ID into a clear 409."""
    try:
        return write()
    except APIError as error:
        if error.code == "23505":
            raise HTTPException(409, f"Another student already has the ID {code}.") from None
        raise


# GET all students (not deleted)
@router.get("")
def get_students():
    res = (
        supabase.table("students")
        .select(
            """
            id,
            name,
            student_code,
            student_images(*),
            student_subject(
                subjects(id, name, deleted)
            )
        """
        )
        .eq("deleted", False)
        .execute()
    )

    students = []
    for s in res.data:
        students.append(
            {
                "id": s["id"],
                "name": s["name"],
                "student_code": s.get("student_code"),
                "subjects": [
                    ss["subjects"]
                    for ss in s.get("student_subject", [])
                    if ss.get("subjects")
                ],
                "images": [
                    img
                    for img in s.get("student_images", [])
                    if not img.get("deleted", False)
                ],
            }
        )

    return students


# ADD student
@router.post("")
def add_student(item: StudentItem):
    res = save_student_row(
        lambda: supabase.table("students")
        .insert({"name": item.name, "student_code": item.student_code, "deleted": False})
        .execute(),
        item.student_code,
    )

    student = res.data[0]

    for sid in item.subject_ids:
        supabase.table("student_subject").insert(
            {"student_id": student["id"], "subject_id": sid}
        ).execute()

    return student


# UPDATE student
@router.put("/{student_id}")
def update_student(student_id: int, item: StudentItem):
    """Update a student and change active class links while preserving archived links."""
    # Save the name and school ID first, so a duplicate ID stops the update before class links change.
    save_student_row(
        lambda: supabase.table("students").update({"name": item.name, "student_code": item.student_code})
        .eq("id", student_id).execute(),
        item.student_code,
    )
    existing = (
        supabase.table("student_subject")
        .select("subject_id, subjects(deleted)")
        .eq("student_id", student_id)
        .execute()
        .data
    )
    current_ids = {row["subject_id"] for row in existing}
    active_ids = {
        row["subject_id"] for row in existing if (row.get("subjects") or {}).get("deleted") is False
    }
    wanted_ids = set(item.subject_ids)
    new_ids = wanted_ids - current_ids
    if new_ids:
        active_new = (
            supabase.table("subjects").select("id")
            .in_("id", sorted(new_ids)).eq("deleted", False).execute().data
        )
        if {row["id"] for row in active_new} != new_ids:
            raise HTTPException(422, "Students can only be added to active classes.")
        supabase.table("student_subject").insert([
            {"student_id": student_id, "subject_id": subject_id} for subject_id in sorted(new_ids)
        ]).execute()

    removed_ids = active_ids - wanted_ids
    if removed_ids:
        supabase.table("student_subject").delete().eq("student_id", student_id).in_(
            "subject_id", sorted(removed_ids)
        ).execute()
    return {"updated": True}



# SOFT DELETE
@router.delete("/{student_id}")
def delete_student(student_id: int):
    supabase.table("students").update({"deleted": True}).eq(
        "id", student_id
    ).execute()

    return {"deleted": True}


# 🚀 START face DB update (background)
face_job_lock = Lock()
running_face_jobs = set()


def run_face_job(subject_id: int):
    """Run a queued class model rebuild, publishing failures and releasing its job slot."""
    try:
        process_face_db(subject_id)
    except Exception:
        logging.exception("Could not rebuild face model for class %s", subject_id)
        update_progress(subject_id, "failed", 0, 0, "Model rebuild failed. Check the backend log.")
    finally:
        with face_job_lock:
            running_face_jobs.discard(subject_id)


@router.post("/update-face-db/subject/{subject_id}")
def update_face_db(subject_id: int, bg: BackgroundTasks):
    """Queue one rebuild per active class ID and return its accepted status."""
    if not get_subject_by_id(subject_id):
        raise HTTPException(404, "Active class not found.")
    with face_job_lock:
        if subject_id in running_face_jobs:
            raise HTTPException(409, "A model rebuild is already running for this class.")
        running_face_jobs.add(subject_id)
        update_progress(subject_id, "queued", 0, 0, "Model rebuild queued.")
    bg.add_task(run_face_job, subject_id)
    return {"status": "Processing started in background", "subject_id": subject_id}



@router.get("/update-face-db/progress/{subject_id}")
def get_progress(subject_id: int):
    return {
        "subject_id": subject_id,
        **progress_store.get(subject_id, {
            "stage": "idle",
            "progress": 0,
            "total": 0,
            "message": "No task running"
        })
    }


# 📁 Feature DB path
PROJECT_ROOT = os.path.dirname(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
)
FEATURE_DB_FOLDER = os.path.join(PROJECT_ROOT, "face_databases")


# 📊 Count students in feature DB
@router.get("/feature-db-count/{subject_id}")
def get_feature_db_count(subject_id: int):
    db_file = os.path.join(
        FEATURE_DB_FOLDER,
        f"face_db_subject_{subject_id}.npy"
    )

    if not os.path.exists(db_file):
        return {"student_num": 0}

    db = np.load(db_file, allow_pickle=True).item()
    return {"student_num": len(db)}


# 📊 Count students in subject (DB)
@router.get("/count-by-subject/{subject_id}")
def count_students_by_subject(subject_id: int):

    res = (
        supabase.table("student_subject")
        .select("student_id")
        .eq("subject_id", subject_id)
        .execute()
    )

    student_ids = [r["student_id"] for r in res.data]

    if not student_ids:
        return {"student_num": 0}

    students = (
        supabase.table("students")
        .select("id")
        .in_("id", student_ids)
        .eq("deleted", False)
        .execute()
    )

    return {"student_num": len(students.data)}
