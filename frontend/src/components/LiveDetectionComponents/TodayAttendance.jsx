import { useEffect, useState } from "react";
import { HiRefresh, HiTrash, HiXCircle } from "react-icons/hi";
import AttendanceTags from "../AttendanceTags";
import IconAction from "../IconAction";
import { Pagination } from "../Pagination";
import { StudentAvatar } from "../studentCRUD/StudentList";
import { SkeletonList } from "../Skeleton";
import { usePagination } from "../../lib/pagination";
import { confirmAction, showFailure, showSuccess } from "../../lib/alerts";
import { apiJSON, apiRequest } from "../../lib/api";
import { LocalTime, ZoneLabel } from "../LocalTime";
import { useClassZone } from "../../lib/time";

/** Display today's check-ins for the given class and expose the existing reset controls. */
export default function TodayAttendance({ subjectId, waiting = false }) {
  const [records, setRecords] = useState([]);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadedKey, setLoadedKey] = useState(null);
  const requestKey = subjectId + ":" + refresh;
  // Show placeholders until the request for this class and refresh has finished, either way.
  const loading = waiting || (Boolean(subjectId) && loadedKey !== requestKey);
  const pages = usePagination(records, subjectId, 10);
  const zone = useClassZone(subjectId);
  // Faces for the check-in list; a check-in still shows with initials if this fails.
  const [faces, setFaces] = useState({});

  useEffect(() => {
    const controller = new AbortController();
    apiJSON("/students", { signal: controller.signal })
      .then((rows) => setFaces(Object.fromEntries(rows.map((student) => [student.id, student]))))
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!subjectId) return;
    const controller = new AbortController();
    apiJSON("/attendance/today?subject_id=" + subjectId, { signal: controller.signal })
      .then(setRecords)
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setLoadedKey(subjectId + ":" + refresh); });
    return () => controller.abort();
  }, [subjectId, refresh]);

  /** Delete the supplied check-in IDs, then refresh even if one request failed. */
  async function reset(ids) {
    if (busy || !ids.length) return;

    setBusy(true);
    setError("");
    try {
      if (!await confirmAction("Remove saved check-ins?", "Selected entries: " + ids.length, "Remove check-ins")) return;
      const results = await Promise.allSettled(ids.map((id) => apiRequest("/attendance/" + id, { method: "DELETE" })));
      const failed = results.filter((result) => result.status === "rejected").length;
      if (failed) await showFailure("Some check-ins could not be removed", failed + " of " + ids.length + " failed.");
      else await showSuccess("Check-ins removed");
    } finally {
      setBusy(false);
      setRefresh((value) => value + 1);
    }
  }

  const people = new Set(records.map((item) => item.student_id)).size;
  return (
    <section className="card today-card">
      <div className="today-head">
        <div>
          <h2>Today’s attendance</h2>
          <p className="today-sub">
            <span><strong>{loading ? "–" : people}</strong> {people === 1 ? "student" : "students"} checked in</span>
            <ZoneLabel zone={zone} />
          </p>
        </div>
        <div className="table-actions">
          <IconAction label="Refresh check-ins" icon={HiRefresh} isDisabled={!subjectId || busy} onPress={() => { setError(""); setRefresh((value) => value + 1); }} />
          <IconAction label="Remove all check-ins" icon={HiXCircle} variant="danger" isDisabled={!records.length || busy} onPress={() => reset(records.map((item) => item.id))} />
        </div>
      </div>
      {error && <p role="alert" className="message error">{error}</p>}
      {loading && <SkeletonList label="Loading today's check-ins" rows={3} height={16} gap={22} widths={["46%", "38%", "52%"]} trailing={44} />}
      {!loading && !records.length && <p className="today-empty muted">No check-ins yet. Faces the camera recognizes appear here.</p>}
      <ol className="check-in-timeline" hidden={loading}>
        {pages.rows.map((item) => {
          const name = item.student_name || "Unknown";
          return (
            <li className="check-in" key={item.id}>
              <span className="check-in-time"><LocalTime value={item.timestamp} zone={zone} /></span>
              <span className="check-in-dot" aria-hidden="true" />
              <span className="check-in-person">
                <StudentAvatar student={faces[item.student_id] || { name }} />
                <span className="check-in-who">
                  <span className="check-in-name">{name}</span>
                  <span className="check-in-meta">
                    {item.student_code && <span className="id-tag">{item.student_code}</span>}
                    <span>{item.check_out ? <>Last seen <LocalTime value={item.check_out} zone={zone} /></> : "Not seen again yet"}</span>
                  </span>
                </span>
                <AttendanceTags record={item} />
              </span>
              <IconAction label={"Remove check-in for " + name} icon={HiTrash} variant="danger" isDisabled={busy} onPress={() => reset([item.id])} />
            </li>
          );
        })}
      </ol>
      <Pagination controls={pages} label="check-in" />
    </section>
  );
}
