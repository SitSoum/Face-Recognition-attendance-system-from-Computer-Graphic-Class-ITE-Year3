import { useEffect, useRef, useState } from "react";
import { Heading } from "react-aria-components";
import { HiCheck, HiPhotograph, HiTrash, HiX } from "react-icons/hi";
import Chip from "../Chip";
import IconAction from "../IconAction";
import InfoTip from "../InfoTip";
import { ChoicePicker } from "../Pickers";
import TextField from "../TextField";
import { apiJSON, apiRequest } from "../../lib/api";
import { confirmAction, showFailure, showSuccess } from "../../lib/alerts";
import { supabase } from "../../lib/supabase";

const MAX_PHOTOS = 10;
const bucket = supabase.storage.from("student_images");

/** Render the student editor (inside the side drawer) and coordinate its confirmed photo operations. */
export function StudentForm({ subjects, editingStudent, resetForm, fetchStudents, onBusyChange }) {
  const [name, setName] = useState(editingStudent?.name || "");
  const [code, setCode] = useState(editingStudent?.student_code || "");
  const [selected, setSelected] = useState(() =>
    editingStudent?.subjects?.filter((item) => !item.deleted).map((item) => item.id) || []
  );
  const [studentId, setStudentId] = useState(editingStudent?.id);
  const [photos, setPhotos] = useState(() =>
    (editingStudent?.images || []).map((record) => ({ key: "saved-" + record.id, record, status: "saved" }))
  );
  const [removals, setRemovals] = useState([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");

  // The drawer stays open while a save is running, so an upload is never cut off by Esc or a click outside.
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);

  /** Add selected image files as previews with stable identifiers for retries. */
  async function addPhotos(event) {
    const input = event.target;
    const files = Array.from(input.files);
    input.value = "";
    if (!files.length) return;
    if (files.length + photos.length > MAX_PHOTOS || files.some((file) => !file.type.startsWith("image/"))) {
      await showFailure("Photos could not be added", "Select image files and keep at most " + MAX_PHOTOS + " photos.");
      return;
    }
    const entries = files.map((file) => ({
      file,
      key: Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16)).join("-"),
      status: "queued",
    }));
    setPhotos((current) => [...current, ...entries]);
  }

  /** Update the selected thumbnail while preserving its file and stable storage path. */
  function updatePhoto(key, change) {
    setPhotos((current) => current.map((photo) => photo.key === key ? { ...photo, ...change } : photo));
  }

  /** Stage a confirmed photo removal for the next save. */
  async function removePhoto(photo) {
    if (!await confirmAction("Remove this photo?", "Save the student to apply photo changes.", "Remove photo")) return;
    if (photo.record) setRemovals((current) => [...current, photo.record]);
    setPhotos((current) => current.filter((item) => item.key !== photo.key));
  }

  /** Store one photo and record its URL, keeping upload state so a retry can resume. */
  async function uploadPhoto(id, photo) {
    const extension = photo.file.name.match(/\.[a-zA-Z0-9]{1,6}$/)?.[0] || "";
    const path = id + "/" + photo.key + extension.toLowerCase();
    updatePhoto(photo.key, { status: "uploading" });
    try {
      if (!photo.stored) {
        const { error } = await bucket.upload(path, photo.file);
        if (error) throw error;
        updatePhoto(photo.key, { stored: true });
      }
      const { data } = bucket.getPublicUrl(path);
      const [record] = await apiJSON("/student-images/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ student_id: id, image_url: data.publicUrl }),
      });
      updatePhoto(photo.key, { record, status: "saved" });
    } catch {
      updatePhoto(photo.key, { status: "failed" });
      throw new Error(photo.file.name);
    }
  }

  /** Save the student and apply each pending image operation after confirmation. */
  async function saveStudent(event) {
    event.preventDefault();
    if (busy) return;
    if (!name.trim() || (!studentId && !selected.length)) {
      await showFailure("Student could not be saved", "Enter a name and assign at least one class for a new student.");
      return;
    }
    setBusy(true);
    try {
      if (!await confirmAction(studentId ? "Save student changes?" : "Add this student?", name.trim(), "Save student")) return;
      const saved = await apiJSON(studentId ? "/students/" + studentId : "/students", {
        method: studentId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), student_code: code.trim() || null, subject_ids: selected }),
      });
      const id = studentId ?? saved.id;
      setStudentId(id);

      const pending = photos.filter((photo) => photo.file && photo.status !== "saved");
      const errors = [];
      for (const [index, photo] of pending.entries()) {
        setProgress("Uploading photo " + (index + 1) + " of " + pending.length);
        try {
          await uploadPhoto(id, photo);
        } catch (failure) {
          errors.push(failure.message);
        }
      }

      for (const record of removals) {
        try {
          await apiRequest("/student-images/" + record.id, { method: "DELETE" });
          setRemovals((current) => current.filter((item) => item.id !== record.id));
          const path = record.image_url.split("/storage/v1/object/public/student_images/")[1];
          if (path) {
            const { error } = await bucket.remove([decodeURIComponent(path)]);
            if (error) errors.push("A removed photo could not be cleared from storage.");
          }
        } catch {
          errors.push("A photo could not be removed.");
        }
      }

      await fetchStudents();
      if (errors.length) {
        await showFailure("Some photo changes failed", "The student was saved. " + errors.join(" "));
        return;
      }
      await showSuccess("Student saved");
      resetForm();
    } catch (failure) {
      await showFailure("Could not save student", failure);
    } finally {
      setProgress("");
      setBusy(false);
    }
  }

  return (
    <form className="student-form" onSubmit={saveStudent}>
      <div className="class-profile-header">
        <Heading slot="title">{editingStudent ? "Edit student" : "Add student"}</Heading>
        <div className="table-actions">
          <IconAction label="Save student and photos" icon={HiCheck} variant="primary" type="submit" isDisabled={busy} />
          <IconAction label="Cancel student edit" icon={HiX} onPress={resetForm} isDisabled={busy} />
        </div>
      </div>
      <div className="student-form-fields">
        <TextField label="Student name" required value={name} disabled={busy} onChange={(event) => setName(event.target.value)} />
        <div className="with-tip">
          <TextField label="Student ID" maxLength={40} value={code} disabled={busy} onChange={(event) => setCode(event.target.value)} />
          <InfoTip label="About the student ID">The school's own ID, such as e20210123. It must be unique and appears in the lists and the Excel export. Leave it blank if the student has none yet.</InfoTip>
        </div>
        <ChoicePicker label="Add class" value="" disabled={busy} placeholder="Select class"
          onChange={(id) => { if (id) setSelected((current) => [...current, Number(id)]); }}
          options={subjects.filter((item) => !selected.includes(item.id)).map((item) => ({ id: String(item.id), label: item.name }))} />
      </div>
      {selected.length > 0 && (
        <div className="chip-list" aria-label="Selected classes">
          {selected.map((id) => {
            const label = subjects.find((item) => item.id === id)?.name || String(id);
            return <Chip key={id} removeLabel={"Remove class " + label} isDisabled={busy}
              onRemove={() => setSelected((ids) => ids.filter((value) => value !== id))}>{label}</Chip>;
          })}
        </div>
      )}

      <div className="photo-toolbar">
        <label className="control photo-picker">
          <HiPhotograph aria-hidden="true" /> Add photos
          <input aria-label="Add photos" type="file" multiple accept="image/*" disabled={busy || photos.length >= MAX_PHOTOS} onChange={addPhotos} />
        </label>
        <span className="muted">{photos.length} of {MAX_PHOTOS}</span>
      </div>
      <p role="status" className="muted mt-2 text-sm">{progress}</p>
      <div className="photo-grid">
        {photos.map((photo) => <PhotoTile key={photo.key} photo={photo} busy={busy} onRemove={removePhoto} />)}
      </div>
    </form>
  );
}

/** Show a photo preview with the queued, uploading, saved or failed state. */
function PhotoTile({ photo, busy, onRemove }) {
  const image = useRef(null);
  const file = photo.file;
  useEffect(() => {
    if (!file || !image.current) return;
    const preview = URL.createObjectURL(file);
    image.current.src = preview;
    return () => URL.revokeObjectURL(preview);
  }, [file]);
  const statuses = { queued: "Ready", uploading: "Uploading", saved: "Saved", failed: "Retry on save" };
  const label = file?.name || "Student photo";
  return (
    <div className="photo-card">
      <img ref={image} src={file ? undefined : photo.record?.image_url} alt={label} />
      {!busy && <div className="photo-remove"><IconAction label={"Remove " + label} icon={HiTrash} onPress={() => onRemove(photo)} /></div>}
      {photo.status === "uploading" && <span className="upload-ring" aria-hidden="true" />}
      <div className="photo-status" data-status={photo.status}>{statuses[photo.status]}</div>
    </div>
  );
}
