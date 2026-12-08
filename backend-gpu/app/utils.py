import os
import requests
import numpy as np
from concurrent.futures import ThreadPoolExecutor, as_completed
from tempfile import TemporaryDirectory
from threading import Semaphore

from app.services.supabase_client import supabase
from app.services.face_database import (
    crop_faces_from_raw,
    get_face_embeddings_from_folder,
)
from app.services.live_recognition import db_cache


# 🔒 GLOBAL LIMIT
download_semaphore = Semaphore(20)

# ⚙️ THREAD COUNT
MAX_WORKERS = 10


# 📁 DB folder
FACE_DB_FOLDER = "face_databases"
os.makedirs(FACE_DB_FOLDER, exist_ok=True)

progress_store = {}
def update_progress(subject_id, stage, current, total, message):
    """Publish the supplied class job counters, stage and message for polling."""
    progress_store[subject_id] = {
        "stage": stage,
        "progress": current,
        "total": total,
        "message": message,
    }



def download_image(img_url, save_path):
    """Download one enrolled image to its local working path or raise on failure."""
    with download_semaphore:
        response = requests.get(img_url, timeout=10)
        response.raise_for_status()
        with open(save_path, "wb") as output:
            output.write(response.content)



def process_face_db(subject_id: int):
    """Build and atomically publish a new model from the active class image set."""

    update_progress(subject_id, "starting", 0, 0, "Initializing...")

    # 1️⃣ Fetch students
    res = (
        supabase.table("student_subject")
        .select(
            """
            student:students(
                id,
                name,
                deleted,
                student_images(*)
            )
        """
        )
        .eq("subject_id", subject_id)
        .eq("student.deleted", False)
        .execute()
    )

    students = [row["student"] for row in res.data if row.get("student")]

    if not students:
        raise ValueError("No active students were found.")

    image_tasks = [
        (student, image)
        for student in {student["id"]: student for student in students}.values()
        for image in student.get("student_images", [])
        if not image.get("deleted", False) and image.get("image_url")
    ]
    total = len(image_tasks)
    if not total:
        raise ValueError("No active student images were found.")

    with TemporaryDirectory(prefix=f"class-{subject_id}-", dir=FACE_DB_FOLDER) as work:
        raw_folder = os.path.join(work, "raw")
        crop_folder = os.path.join(work, "crops")
        update_progress(subject_id, "downloading", 0, total, "Downloading images...")
        with ThreadPoolExecutor(max_workers=MAX_WORKERS) as executor:
            futures = []
            for index, (student, image) in enumerate(image_tasks):
                student_folder = os.path.join(raw_folder, f"{student['id']}_student")
                os.makedirs(student_folder, exist_ok=True)
                futures.append(executor.submit(
                    download_image, image["image_url"], os.path.join(student_folder, f"{index}.jpg")
                ))
            for completed, future in enumerate(as_completed(futures), 1):
                future.result()
                update_progress(subject_id, "downloading", completed, total, f"Downloading {completed}/{total}")

        update_progress(subject_id, "cropping", 0, 1, "Cropping faces...")
        crop_faces_from_raw(raw_folder=raw_folder, save_folder=crop_folder)
        update_progress(subject_id, "embedding", 0, 1, "Extracting features...")
        face_db = get_face_embeddings_from_folder(face_folder=crop_folder)
        face_db = {student_id: entry for student_id, entry in face_db.items() if entry["embeddings"]}
        if not face_db:
            raise ValueError("No usable face embeddings were found.")
        for student in students:
            if student["id"] in face_db:
                face_db[student["id"]]["name"] = student["name"]

        temporary_model = os.path.join(work, "model.npy")
        db_file = os.path.join(FACE_DB_FOLDER, f"face_db_subject_{subject_id}.npy")
        np.save(temporary_model, face_db)
        os.replace(temporary_model, db_file)

    db_cache.pop(subject_id, None)
    update_progress(subject_id, "done", 1, 1, f"Model rebuilt for {len(face_db)} students.")
