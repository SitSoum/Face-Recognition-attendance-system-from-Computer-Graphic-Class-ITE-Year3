import { useEffect, useRef, useState } from "react";
import { Heading } from "react-aria-components";
import { HiArchive, HiCalendar, HiCheck, HiPencil, HiPlus, HiRefresh, HiReply, HiUserGroup, HiX } from "react-icons/hi";
import { ClassRow } from "../components/ClassRow";
import InfoTip from "../components/InfoTip";
import { StudentAvatar } from "../components/studentCRUD/StudentList";
import IconAction, { IconLink } from "../components/IconAction";
import ClassSchedule from "../components/studentCRUD/ClassSchedule";
import { Pagination } from "../components/Pagination";
import SideDrawer from "../components/SideDrawer";
import { Skeleton, SkeletonList } from "../components/Skeleton";
import TextField from "../components/TextField";
import { usePagination } from "../lib/pagination";
import { confirmAction, showFailure, showSuccess } from "../lib/alerts";
import { apiJSON } from "../lib/api";

const button = "control";
const input = "w-full";

/** Render the class directory, class settings, roster and model rebuild controls. */
export default function SubjectCRUD() {
  const [subjects, setSubjects] = useState([]);
  const [selected, setSelected] = useState(null);
  // The drawer closes before `selected` clears, so its content stays put while it slides out.
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState(null);
  const [name, setName] = useState("");
  const [search, setSearch] = useState("");
  const [view, setView] = useState("active");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);

  const [error, setError] = useState("");
  const [details, setDetails] = useState(null);
  // Row extras: every student (for counts and faces) plus each shown class's schedule and today's check-ins.
  const [students, setStudents] = useState([]);
  const [summaries, setSummaries] = useState({});
  const [summaryRefresh, setSummaryRefresh] = useState(0);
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
    const controller = new AbortController();
    apiJSON("/students", { signal: controller.signal }).then(setStudents).catch(() => { /* Rows fall back to zero students. */ });
    return () => controller.abort();
  }, [refresh, summaryRefresh]);

  const shownIds = classPages.rows.map((item) => item.id).join(",");
  useEffect(() => {
    if (!shownIds) return;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    shownIds.split(",").map(Number).forEach((id) => {
      Promise.allSettled([
        apiJSON("/subjects/" + id + "/schedule", options),
        apiJSON("/attendance/today?subject_id=" + id, options),
      ]).then(([schedule, today]) => {
        if (controller.signal.aborted) return;
        const present = today.status === "fulfilled" ? new Set(today.value.map((row) => row.student_id)).size : null;
        setSummaries((current) => ({ ...current, [id]: { schedule: schedule.status === "fulfilled" ? schedule.value.schedule : null, present } }));
      });
    });
    return () => controller.abort();
  }, [shownIds, summaryRefresh]);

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

  /** Show the given class in the side drawer. */
  function openDrawer(id) {
    setSelected(id);
    setForm(null);
    setError("");
    setDrawerOpen(true);
  }

  /** Slide the drawer out; a rename in progress is dropped with it. */
  function closeDrawer() {
    setDrawerOpen(false);
    setSummaryRefresh((value) => value + 1);
    if (form === "rename") setForm(null);
  }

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

  const nameForm = (
    <form onSubmit={save} className={form === "rename" ? "drawer-section" : "card mb-5"}>
      <div className="flex flex-wrap items-end gap-2">
        <TextField autoFocus id="class-name" label={form === "add" ? "New class name" : "Rename class"} className="flex-1 min-w-[176px]"
          value={name} maxLength={120} required onChange={(event) => setName(event.target.value)} />
        <IconAction label="Save class" icon={HiCheck} variant="primary" type="submit" isDisabled={busy || !name.trim()} />
        <IconAction label="Cancel class edit" icon={HiX} isDisabled={busy} onPress={() => setForm(null)} />
      </div>
    </form>
  );

  return (
    <section className="app-page">
      <header className="page-heading">
        <h1>Class management</h1>
        <IconAction label="Add class" icon={HiPlus} variant="primary" isDisabled={busy} onPress={() => openForm()} />
      </header>

      {error && <p role="alert" className="message error">{error}</p>}
      {form === "add" && nameForm}

      <div className="card directory">
        <div className="directory-tools">
          <div className="segmented" aria-label="Class status">
            {["active", "archived"].map((status) => (
              <button key={status} className="segment" aria-pressed={view === status} disabled={busy} onClick={() => { setView(status); setDrawerOpen(false); setSelected(null); setForm(null); }}>
                {status === "active" ? "Active" : "Archived"}
              </button>
            ))}
          </div>
          <TextField type="search" label="Search classes" className={input} value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        {!loading && visible.length > 0 && (
          <div className="class-columns" aria-hidden="true">
            <span>Class</span><span>Schedule</span><span>Today</span><span>Students</span>
          </div>
        )}
        <ul className="directory-list class-list" hidden={loading}>
          {classPages.rows.map((item) => (
            <li key={item.id}>
              <ClassRow subject={item} summary={summaries[item.id]} isOpen={drawerOpen && selected === item.id} disabled={busy}
                roster={students.filter((student) => student.subjects?.some((entry) => entry.id === item.id))}
                onOpen={() => openDrawer(item.id)} />
            </li>
          ))}
        </ul>
        <Pagination controls={classPages} label="class" />
        {loading && <div className="mt-3 px-3"><SkeletonList label="Loading classes" rows={4} height={15} gap={22} widths={["62%", "40%", "54%", "46%"]} trailing={28} /></div>}
        {!loading && visible.length === 0 && <p className="mt-3 text-sm muted">No matching classes.</p>}
        {!loading && error && <button className={button + " mt-3"} onClick={() => { setError(""); setLoading(true); setRefresh((value) => value + 1); }}>Reload classes</button>}
      </div>

      <SideDrawer isOpen={drawerOpen && Boolean(subject)} onClose={closeDrawer}>
            {subject && (() => {
              const roster = selectedDetails?.roster;
              const present = summaries[subject.id]?.present;
              const faces = Object.fromEntries(students.map((student) => [student.id, student]));
              const initials = subject.name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
              return (
                <>
                  <div className="class-profile-header">
                    <div className="class-profile">
                      <span className="class-monogram large" data-archived={subject.deleted ? "" : undefined} aria-hidden="true">{initials || "?"}</span>
                      <div>
                        <Heading slot="title" className="break-words">{subject.name}</Heading>
                        <span className="state-pill" data-state={subject.deleted ? "archived" : "active"}>{subject.deleted ? "Archived" : "Active"}</span>
                      </div>
                    </div>
                    <div className="table-actions">
                      {!subject.deleted && <IconAction label="Rename class" icon={HiPencil} isDisabled={busy} onPress={() => openForm(subject)} />}
                      <IconAction label={subject.deleted ? "Restore class" : "Archive class"} icon={subject.deleted ? HiReply : HiArchive} isDisabled={busy} onPress={() => setArchived(!subject.deleted)} />
                      <IconLink label="View class attendance" icon={HiCalendar} to={"/attendance?class=" + subject.id} />
                      <IconAction label="Close class details" icon={HiX} onPress={closeDrawer} />
                    </div>
                  </div>
                  {form === "rename" && nameForm}

                  <div className="class-facts">
                    <dl>
                      <div><dt>Enrolled</dt><dd>{roster ? roster.length : <Skeleton width={24} height={16} />}</dd></div>
                      <div><dt>Here today</dt><dd>{present ?? "–"}{roster ? " of " + roster.length : ""}</dd></div>
                      <div>
                        <dt>Face model <InfoTip label="About the face model">How many enrolled students the camera can recognize. Rebuild after adding students or photos.</InfoTip></dt>
                        <dd>{!selectedDetails ? <Skeleton width={24} height={16} /> : selectedDetails.count ?? "–"}</dd>
                      </div>
                    </dl>
                    {!subject.deleted && <IconAction label="Rebuild face model" icon={HiRefresh} onPress={rebuild} isDisabled={busy || !roster?.length} />}
                  </div>
                  {progress && <p role="status" className="schedule-note">{progress}</p>}

                  <ClassSchedule key={subject.id} subject={subject} />

                  <section className="drawer-card" aria-label="Roster">
                    <div className="drawer-card-head">
                      <h3 className="drawer-card-title">Roster {roster && <span className="count-badge">{roster.length}</span>}</h3>
                      <IconLink label="Manage students" icon={HiUserGroup} to="/students" />
                    </div>
                    {!selectedDetails && <SkeletonList label="Loading roster" rows={5} height={14} gap={22} widths={["58%", "44%", "52%", "40%", "48%"]} />}
                    {selectedDetails && !roster && <p className="message error">Could not load the roster.</p>}
                    {roster?.length === 0 && <p className="schedule-note">No students enrolled yet.</p>}
                    <ul className="roster-list">
                      {rosterPages.rows.map((student) => (
                        <li key={student.id} className="roster-item">
                          <StudentAvatar student={faces[student.id] || student} />
                          <span className="roster-name">{student.name}</span>
                          <span className="id-tag" data-missing={student.student_code ? undefined : ""}>{student.student_code || "No ID"}</span>
                        </li>
                      ))}
                    </ul>
                    <Pagination controls={rosterPages} label="roster" />
                  </section>
                </>
              );
            })()}
      </SideDrawer>
    </section>
  );
}
