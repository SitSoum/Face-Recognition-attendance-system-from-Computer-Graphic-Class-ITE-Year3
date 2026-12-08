# app/routes.py
from fastapi import APIRouter, UploadFile, File, HTTPException
from fastapi.responses import StreamingResponse
from app.services.face_database import recognize_face_from_crop
from app.services.live_recognition import get_video_stream, get_cached_face_db
import cv2
import numpy as np
from app.services.subjects import get_subject_by_id

router = APIRouter()


@router.get("/health")
def health():
    return {"status": "ok"}


@router.post("/recognize/")
async def recognize(class_id: int, file: UploadFile = File(...)):
    """Decode an uploaded image and return its best match for an active class ID."""
    if not get_subject_by_id(class_id):
        raise HTTPException(404, "Active class not found.")
    contents = await file.read()
    np_arr = np.frombuffer(contents, np.uint8)
    img = cv2.imdecode(np_arr, cv2.IMREAD_COLOR) if contents else None
    if img is None:
        raise HTTPException(422, "Upload a valid image.")

    face_db = get_cached_face_db(class_id)
    student_id, student_name, score = recognize_face_from_crop(img, face_db)

    return {
        "student_id": student_id,
        "student_name": student_name,
        "score": float(score)
    }


@router.get("/video_feed_webcam/{subject_id}")
def video_feed_webcam(subject_id: int):
    """Stream webcam frames for the identified active class."""
    subject_info = get_subject_by_id(subject_id)
    if not subject_info:
        raise HTTPException(404, "Active class not found.")
    subject_name = subject_info['name']

    return StreamingResponse(
        get_video_stream(subject_id, subject_name),
        media_type="multipart/x-mixed-replace; boundary=frame"
    )
    
@router.get("/video_feed_ip/{ip}/{subject_id}")
def video_feed_ip(ip: str, subject_id: int):
    """Stream frames from the supplied camera address for an active class."""
    subject_info = get_subject_by_id(subject_id)
    if not subject_info:
        raise HTTPException(404, "Active class not found.")
    subject_name = subject_info['name']

    return StreamingResponse(
        get_video_stream(subject_id, subject_name, ip),
        media_type="multipart/x-mixed-replace; boundary=frame"
    )
