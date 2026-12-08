import { useEffect, useRef, useState } from "react";
import { HiArchive, HiCalendar, HiCheck, HiPencil, HiPlus, HiRefresh, HiReply, HiUserGroup, HiX } from "react-icons/hi";
import IconAction, { IconLink } from "../components/IconAction";
import ClassSchedule from "../components/studentCRUD/ClassSchedule";
import { Pagination } from "../components/Pagination";
import { usePagination } from "../lib/pagination";
import { confirmAction, showFailure, showSuccess } from "../lib/alerts";
import { apiJSON } from "../lib/api";

const button = "control";
const input = "w-full";

/** Render the class directory, class settings, roster and model rebuild controls. */
export default function SubjectCRUD() {
  const [subjects, setSubjects] = useState([]);
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(null);
  const [name, setName] = useState("");
  const [search, setSearch] = useState("");
  const [view, setView] = useState("active");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);

  const [error, setError] = useState("");
  const [details, setDetails] = useState(null);
  const [progress, setProgress] = useState("");
  const modelRequest = useRef(null);

  const subject = subjects.find((item) => item.id === selected);
  const visible = subjects.filter((item) =>
    Boolean(item.deleted) === (view === "archived") &&
    item.name.toLowerCase().includes(search.trim().toLowerCase())
  ).sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
  const classPages = usePagination(visible, view + search, 10);

  useEffect(() => {
    const controller = new AbortController();
    apiJSON("/subjects?include_archived=true", { signal: controller.signal })
      .then(setSubjects)
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.allSettled([
      apiJSON("/student-subject/subject/" + selected, options),
      apiJSON("/students/feature-db-count/" + selected, options),
    ]).then(([roster, model]) => {
      if (controller.signal.aborted) return;
      setDetails({
        id: selected,
        roster: roster.status === "fulfilled" ? roster.value.students : null,
        count: model.status === "fulfilled" ? model.value.student_num : null,
      });
    });
    return () => controller.abort();
  }, [selected, refresh]);

  useEffect(() => () => modelRequest.current?.abort(), []);

  /** Open the name form for creation or for the supplied class. */
  function openForm(item = null) {
    setForm(item ? "rename" : "add");
    setName(item?.name || "");
    setError("");

  }

  /** Save the requested class change and refresh the directory on success. */
  async function save(event) {
    event.preventDefault();
    const normalized = name.trim().replace(/\s+/g, " ");
    if (!normalized || busy) return;
    const adding = form === "add";
    await changeClass(async () => {
      const [saved] = await apiJSON(adding ? "/subjects" : "/subjects/" + selected, {
        method: adding ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: normalized }),
      });
      setSelected(saved.id);
      setView("active");
      setSearch("");
      setForm(null);
      return adding ? "Class created" : "Class renamed";
    }, adding ? "Add this class?" : "Rename this class?", normalized, adding ? "Add class" : "Rename class");
  }

  /** Archive or restore the selected class without deleting its history. */
  async function setArchived(archived) {
    await changeClass(async () => {
      await apiJSON("/subjects/" + selected + (archived ? "" : "/restore"), {
        method: archived ? "DELETE" : "POST",
      });
      setView(archived ? "archived" : "active");
      setForm(null);
      return archived ? "Class archived" : "Class restored";
    }, archived ? "Archive this class?" : "Restore this class?", subject.name, archived ? "Archive class" : "Restore class");
  }

  /** Run a class mutation, translating its returned message or failure into UI state. */
  async function changeClass(action, title, detail, label) {
    if (busy) return;
    setBusy(true);
    setError("");

    try {
      if (!await confirmAction(title, detail, label)) return;
      const result = await action();
      setLoading(true);
      setDetails(null);
      setRefresh((value) => value + 1);
      await showSuccess(result);
    } catch (failure) {
      await showFailure("Could not update class", failure);
    } finally {
      setBusy(false);
    }
  }

  /** Start and monitor a single model job for the selected class. */
  async function rebuild() {
    if (modelRequest.current) return;
    const controller = new AbortController();
    modelRequest.current = controller;
    setBusy(true);

    setError("");
    setProgress("Starting model rebuild...");
    try {
      if (!await confirmAction("Rebuild the face model?", subject.name, "Rebuild model")) return;
      const options = { signal: controller.signal };
      await apiJSON("/students/update-face-db/subject/" + selected, { ...options, method: "POST" });
      while (!controller.signal.aborted) {
        const status = await apiJSON("/students/update-face-db/progress/" + selected, options);
        setProgress(status.message);
        if (status.stage === "failed") throw new Error(status.message);
        if (status.stage === "done") {
          await showSuccess(status.message);
          setRefresh((value) => value + 1);
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 750));
      }
    } catch (failure) {
      if (!controller.signal.aborted) await showFailure("Could not rebuild face model", failure);
    } finally {
      if (!controller.signal.aborted) {
        setProgress("");
        setBusy(false);
      }
      modelRequest.current = null;
    }
  }

  const selectedDetails = details?.id === selected ? details : null;
  const rosterPages = usePagination(selectedDetails?.roster || [], selected, 10);

  return (
    <section className="app-page">
      <header className="page-heading">
        <h1 className="text-3xl font-bold tracking-tight">Class management</h1>
        <IconAction label="Add class" icon={HiPlus} variant="primary" isDisabled={busy} onPress={() => openForm()} />
      </header>

      {error && <p role="alert" className="message error">{error}</p>}
      {form && (
        <form onSubmit={save} className="card mb-5">
          <label htmlFor="class-name" className="mb-2 block font-semibold">{form === "add" ? "New class name" : "Rename class"}</label>
          <div className="flex flex-wrap gap-2">
            <input autoFocus id="class-name" className={input + " flex-1 min-w-[176px]"} value={name} maxLength={120} required onChange={(event) => setName(event.target.value)} />
            <IconAction label="Save class" icon={HiCheck} variant="primary" type="submit" isDisabled={busy || !name.trim()} />
            <IconAction label="Cancel class edit" icon={HiX} isDisabled={busy} onPress={() => setForm(null)} />
          </div>
        </form>
      )}

      <div className="class-layout">
        <div className="card directory">
          <div className="segmented" aria-label="Class status">
            {["active", "archived"].map((status) => (
              <button key={status} className="segment" aria-pressed={view === status} disabled={busy} onClick={() => { setView(status); setSelected(null); setForm(null); }}>
                {status === "active" ? "Active" : "Archived"}
              </button>
            ))}
          </div>
          <input type="search" className={input} aria-label="Search class names" placeholder="Search classes" value={search} onChange={(event) => setSearch(event.target.value)} />
          <ul className="mt-3 grid gap-1">
            {classPages.rows.map((item) => (
              <li key={item.id}>
                <button className="directory-item"
                  aria-pressed={selected === item.id} aria-label={item.name} disabled={busy} onClick={() => { setSelected(item.id); setForm(null); setError(""); }}>
                  <span>{item.name}</span><span className="directory-id">#{item.id}</span>
                </button>
              </li>
            ))}
          </ul>
          <Pagination controls={classPages} label="class" />
          {loading && <p className="mt-3 text-sm muted">Loading classes...</p>}
          {!loading && visible.length === 0 && <p className="mt-3 text-sm muted">No matching classes.</p>}
          {!loading && error && <button className={button + " mt-3"} onClick={() => { setError(""); setLoading(true); setRefresh((value) => value + 1); }}>Reload classes</button>}
        </div>

        <div className="card">
          {!subject ? <p className="muted">Select a class to view its settings and roster.</p> : (
            <>
              <div className="class-profile-header">
                <div>
                  <h2 className="break-words text-xl font-bold">{subject.name}</h2>
                  <div className="class-meta"><span>Class #{subject.id}</span><span className="class-state">{subject.deleted ? "Archived" : "Active"}</span></div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!subject.deleted && <IconAction label="Rename class" icon={HiPencil} isDisabled={busy} onPress={() => openForm(subject)} />}
                  <IconAction label={subject.deleted ? "Restore class" : "Archive class"} icon={subject.deleted ? HiReply : HiArchive} isDisabled={busy} onPress={() => setArchived(!subject.deleted)} />
                  <IconLink label="View class attendance" icon={HiCalendar} to={"/attendance?class=" + subject.id} />
                </div>
              </div>

              <ClassSchedule key={subject.id} subject={subject} />
              <div className="model-status">
                <div>
                  <h3 className="font-semibold">Face model</h3>
                  <p className="text-sm muted">{!selectedDetails ? "Loading model..." : selectedDetails.count === null ? "Model count unavailable" : selectedDetails.count + (selectedDetails.count === 1 ? " student in model" : " students in model")}</p>
                  {progress && <p role="status" className="mt-1 text-sm muted">{progress}</p>}
                </div>
                {!subject.deleted && <IconAction label="Rebuild model" icon={HiRefresh} onPress={rebuild} isDisabled={busy || !selectedDetails?.roster?.length} />}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-semibold">Roster {selectedDetails?.roster && "(" + selectedDetails.roster.length + ")"}</h3>
                <IconLink label="Manage students" icon={HiUserGroup} to="/students" />
              </div>
              {!selectedDetails && <p className="mt-3 text-sm muted">Loading roster...</p>}
              {selectedDetails && !selectedDetails.roster && <p className="mt-3 text-sm message error">Could not load the roster.</p>}
              {selectedDetails?.roster?.length === 0 && <p className="mt-3 text-sm muted">No students enrolled.</p>}
              <ul className="mt-2 max-h-72 divide-y  overflow-auto">
                {rosterPages.rows.map((student) => (
                  <li key={student.id} className="roster-item">
                    <span>{student.name}</span><span className="muted">#{student.id}</span>
                  </li>
                ))}
              </ul>
              <Pagination controls={rosterPages} label="roster" />
            </>
          )}
        </div>
      </div>
    </section>
  );
}
