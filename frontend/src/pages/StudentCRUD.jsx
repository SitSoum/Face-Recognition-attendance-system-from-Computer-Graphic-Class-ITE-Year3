import { useEffect, useState } from "react";
import { Heading } from "react-aria-components";
import { HiPencil, HiPlus, HiTrash, HiX } from "react-icons/hi";
import Chip from "../components/Chip";
import IconAction from "../components/IconAction";
import { ChoicePicker } from "../components/Pickers";
import { Pagination } from "../components/Pagination";
import SideDrawer from "../components/SideDrawer";
import TextField from "../components/TextField";
import { StudentForm } from "../components/studentCRUD/StudentForm";
import { StudentAvatar, StudentList } from "../components/studentCRUD/StudentList";
import { confirmAction, showFailure, showSuccess } from "../lib/alerts";
import { apiJSON, apiRequest } from "../lib/api";
import { usePagination } from "../lib/pagination";

/** Display the student directory and class filters; details, edits and new students open in the side drawer. */
export default function StudentCRUD() {
  const [students, setStudents] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);
  // `drawer` keeps what the drawer shows ("view", "edit" or "add") while `drawerOpen` slides it, so it can animate out.
  const [drawer, setDrawer] = useState({ mode: null, id: null });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filters, setFilters] = useState([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([apiJSON("/students", options), apiJSON("/subjects", options)])
      .then(([studentRows, subjectRows]) => {
        setStudents(studentRows);
        setSubjects(subjectRows);
      })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  /** Replace the directory with its current server records after an edit. */
  async function refreshStudents() {
    setStudents(await apiJSON("/students"));
  }

  /** Show the drawer in the given mode for a student, or for a new student when `id` is null. */
  function openDrawer(mode, id = null) {
    setDrawer({ mode, id });
    setDrawerOpen(true);
  }

  /** Confirm archiving the chosen student and report the result of the request. */
  async function archiveStudent(student) {
    if (!await confirmAction("Archive this student?", student.name, "Archive student")) return;
    try {
      await apiRequest("/students/" + student.id, { method: "DELETE" });
      setDrawerOpen(false);
      await refreshStudents();
      await showSuccess("Student archived");
    } catch (failure) {
      await showFailure("Could not archive student", failure);
    }
  }

  const matching = students.filter((item) =>
    [item.name, item.student_code].some((text) => text?.toLowerCase().includes(query.trim().toLowerCase())) &&
    (!filters.length || item.subjects?.some((subject) => filters.includes(subject.id)))
  );
  const pages = usePagination(matching, JSON.stringify([filters, query]), 10);
  const student = students.find((item) => item.id === drawer.id) || null;
  const showing = drawer.mode === "add" || Boolean(student);

  return (
    <section className="app-page">
      <header className="page-heading">
        <h1>Students</h1>
        <IconAction label="Add student" icon={HiPlus} variant="primary" onPress={() => openDrawer("add")} />
      </header>
      {error && <p role="alert" className="message error">{error}</p>}

      <div className="card directory">
        <div className="directory-tools">
          <ChoicePicker label="Filter by class" value="" placeholder="Add filter"
            options={subjects.filter((item) => !filters.includes(item.id)).map((item) => ({ id: String(item.id), label: item.name }))}
            onChange={(id) => { if (id) setFilters((items) => [...items, Number(id)]); }} />
          <TextField label="Search name or ID" type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        {filters.length > 0 && (
          <div className="chip-list" aria-label="Class filters">
            {filters.map((id) => {
              const label = subjects.find((item) => item.id === id)?.name || String(id);
              return <Chip key={id} removeLabel={"Remove " + label + " filter"}
                onRemove={() => setFilters((items) => items.filter((item) => item !== id))}>{label}</Chip>;
            })}
          </div>
        )}
        <StudentList students={pages.rows} loading={loading} openId={drawerOpen ? drawer.id : null}
          onOpen={(id) => openDrawer("view", id)} />
        <Pagination controls={pages} label="student" />
      </div>

      <SideDrawer isOpen={drawerOpen && showing} locked={saving} onClose={() => setDrawerOpen(false)}>
        {drawer.mode === "view" && student && (
          <StudentDetails student={student} onEdit={() => setDrawer({ mode: "edit", id: student.id })}
            onArchive={() => archiveStudent(student)} onClose={() => setDrawerOpen(false)} />
        )}
        {(drawer.mode === "add" || (drawer.mode === "edit" && student)) && (
          <StudentForm key={drawer.mode + (drawer.id ?? "")} subjects={subjects} editingStudent={drawer.mode === "edit" ? student : null}
            fetchStudents={refreshStudents} onBusyChange={setSaving}
            resetForm={() => drawer.mode === "edit" ? setDrawer({ mode: "view", id: drawer.id }) : setDrawerOpen(false)} />
        )}
      </SideDrawer>
    </section>
  );
}

/** Show one student's classes and photos, with edit, archive and close actions. */
function StudentDetails({ student, onEdit, onArchive, onClose }) {
  const classes = student.subjects?.filter((item) => !item.deleted) || [];
  const images = student.images || [];
  return (
    <>
      <div className="class-profile-header">
        <div className="student-profile">
          <StudentAvatar student={student} size="large" />
          <div>
            <Heading slot="title" className="break-words">{student.name}</Heading>
            <span className="id-tag" data-missing={student.student_code ? undefined : ""}>{student.student_code ? "ID " + student.student_code : "No student ID"}</span>
          </div>
        </div>
        <div className="table-actions">
          <IconAction label={"Edit " + student.name} icon={HiPencil} onPress={onEdit} />
          <IconAction label={"Archive " + student.name} icon={HiTrash} variant="danger" onPress={onArchive} />
          <IconAction label="Close student details" icon={HiX} onPress={onClose} />
        </div>
      </div>

      <section className="drawer-section" aria-labelledby="student-classes">
        <h3 id="student-classes" className="font-semibold">Classes ({classes.length})</h3>
        {classes.length
          ? <div className="chip-list">{classes.map((item) => <Chip key={item.id}>{item.name}</Chip>)}</div>
          : <p className="mt-2 text-sm muted">Not enrolled in a class.</p>}
      </section>

      <section className="drawer-section" aria-labelledby="student-photos">
        <h3 id="student-photos" className="font-semibold">Photos ({images.length})</h3>
        {images.length
          ? <div className="photo-grid">{images.map((image, index) => (
              <div className="photo-card" key={image.id || index}>
                <img src={image.image_url || image} loading="lazy" alt={"Photo " + (index + 1) + " of " + student.name} />
              </div>
            ))}</div>
          : <p className="mt-2 text-sm muted">No photos yet. Edit the student to add some.</p>}
      </section>
    </>
  );
}
