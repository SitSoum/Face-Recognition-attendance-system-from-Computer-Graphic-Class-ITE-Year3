import { useEffect, useState } from "react";
import { HiPlus, HiX } from "react-icons/hi";
import IconAction from "../components/IconAction";
import { ChoicePicker } from "../components/Pickers";
import { Pagination } from "../components/Pagination";
import { StudentForm } from "../components/studentCRUD/StudentForm";
import { StudentTable } from "../components/studentCRUD/StudentTable";
import { confirmAction, showFailure, showSuccess } from "../lib/alerts";
import { apiJSON, apiRequest } from "../lib/api";
import { usePagination } from "../lib/pagination";

/** Display the paginated student directory, class filters and student editor. */
export default function StudentCRUD() {
  const [students, setStudents] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editor, setEditor] = useState(null);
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

  /** Confirm archiving the chosen student and report the result of the request. */
  async function archiveStudent(student) {
    if (!await confirmAction("Archive this student?", student.name, "Archive student")) return;
    try {
      await apiRequest("/students/" + student.id, { method: "DELETE" });
      await refreshStudents();
      await showSuccess("Student archived");
    } catch (failure) {
      await showFailure("Could not archive student", failure);
    }
  }

  const matching = students.filter((item) =>
    item.name.toLowerCase().includes(query.trim().toLowerCase()) &&
    (!filters.length || item.subjects?.some((subject) => filters.includes(subject.id)))
  );
  const pages = usePagination(matching, JSON.stringify([filters, query]), 10);

  return (
    <section className="app-page">
      <header className="page-heading">
        <h1>Students</h1>
        {!editor && <IconAction label="Add student" icon={HiPlus} variant="primary" onPress={() => setEditor({ student: null })} />}
      </header>
      {error && <p role="alert" className="message error">{error}</p>}
      {editor && <StudentForm key={editor.student?.id || "new"} subjects={subjects} editingStudent={editor.student}
        resetForm={() => setEditor(null)} fetchStudents={refreshStudents} />}
      <div className="filters">
        <label>Search students<input value={query} type="search" onChange={(event) => setQuery(event.target.value)} /></label>
        <ChoicePicker label="Filter by class" value="" placeholder="Add filter"
          options={subjects.filter((item) => !filters.includes(item.id)).map((item) => ({ id: String(item.id), label: item.name }))}
          onChange={(id) => { if (id) setFilters((items) => [...items, Number(id)]); }} />
        <div className="table-actions">
          {filters.map((id) => {
            const label = subjects.find((item) => item.id === id)?.name || String(id);
            return (
              <span className="status-pill inline-flex items-center gap-2" key={id}>
                {label}
                <IconAction label={"Remove " + label + " filter"} icon={HiX} onPress={() => setFilters((items) => items.filter((item) => item !== id))} />
              </span>
            );
          })}
        </div>
      </div>
      <StudentTable students={pages.rows} loading={loading}
        openEditForm={(student) => setEditor({ student })} onDelete={archiveStudent} />
      <Pagination controls={pages} label="student" />
    </section>
  );
}
