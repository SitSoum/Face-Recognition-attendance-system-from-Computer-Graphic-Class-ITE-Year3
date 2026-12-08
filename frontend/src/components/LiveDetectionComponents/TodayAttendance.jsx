import { useEffect, useState } from "react";
import { HiRefresh, HiTrash, HiXCircle } from "react-icons/hi";
import IconAction from "../IconAction";
import { Pagination } from "../Pagination";
import { usePagination } from "../../lib/pagination";
import { confirmAction, showFailure, showSuccess } from "../../lib/alerts";
import { apiJSON, apiRequest } from "../../lib/api";

/** Display today's check-ins for the given class and expose the existing reset controls. */
export default function TodayAttendance({ subjectId }) {
  const [records, setRecords] = useState([]);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pages = usePagination(records, subjectId, 10);

  useEffect(() => {
    if (!subjectId) return;
    const controller = new AbortController();
    apiJSON("/attendance/today?subject_id=" + subjectId, { signal: controller.signal })
      .then(setRecords)
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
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

  return (
    <section className="card">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h2>Today’s attendance</h2>
        <div className="table-actions">
          <IconAction label="Refresh check-ins" icon={HiRefresh} isDisabled={!subjectId || busy} onPress={() => { setError(""); setRefresh((value) => value + 1); }} />
          <IconAction label="Remove all check-ins" icon={HiXCircle} variant="danger" isDisabled={!records.length || busy} onPress={() => reset(records.map((item) => item.id))} />
        </div>
      </div>
      {error && <p role="alert" className="message error">{error}</p>}
      {!records.length && <p className="muted">No check-ins recorded today.</p>}
      <ul className="grid gap-2">
        {pages.rows.map((item) => (
          <li className="flex flex-wrap items-center justify-between gap-2 border-t rule pt-2" key={item.id}>
            <span><strong>{item.student_name || "Unknown"}</strong> <span className="muted">{item.time ? item.time + " UTC" : ""}</span></span>
            <IconAction label={"Remove check-in for " + (item.student_name || "student")} icon={HiTrash} variant="danger" isDisabled={busy} onPress={() => reset([item.id])} />
          </li>
        ))}
      </ul>
      <Pagination controls={pages} label="check-in" />
    </section>
  );
}
