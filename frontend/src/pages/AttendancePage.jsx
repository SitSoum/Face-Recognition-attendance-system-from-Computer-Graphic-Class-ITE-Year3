import { Fragment, useEffect, useRef, useState } from "react";
import { Button } from "react-aria-components";
import IconAction from "../components/IconAction";
import { HiChevronDown, HiDownload, HiSearch } from "react-icons/hi";
import { useSearchParams } from "react-router-dom";

import { CalendarPicker, ChoicePicker } from "../components/Pickers";
import { Pagination } from "../components/Pagination";
import { usePagination } from "../lib/pagination";
import { showFailure, showSuccess } from "../lib/alerts";
import { apiJSON, apiRequest } from "../lib/api";

const timeInUTC = new Intl.DateTimeFormat("en-GB", { timeStyle: "medium", timeZone: "UTC" });
const today = new Date().toISOString().slice(0, 10);

/** Format an ISO timestamp using the workbook's UTC time convention. */
function formatTime(timestamp) {
  return timestamp
    ? timeInUTC.format(new Date(timestamp))
    : "—";
}

/** Show the attendance list and export the currently loaded class and period. */
export default function AttendancePage() {
  const [searchParams] = useSearchParams();
  const requestedClass = searchParams.get("class") || "";
  const [classes, setClasses] = useState([]);
  const [loadingClasses, setLoadingClasses] = useState(true);
  const [selectedClass, setSelectedClass] = useState("");
  const [startDate, setStartDate] = useState(today.slice(0, 7) + "-01");
  const [endDate, setEndDate] = useState(today);
  const [result, setResult] = useState(null);
  const [pending, setPending] = useState("");
  const [expanded, setExpanded] = useState(null);
  const [error, setError] = useState("");
  const activeRequest = useRef(null);

  const query = new URLSearchParams({ subject_id: selectedClass, start_date: startDate, end_date: endDate }).toString();
  const validRange = Boolean(startDate && endDate && startDate <= endDate);
  const current = result?.query === query ? result : null;
  const pages = usePagination(current?.records || [], query, 15);

  useEffect(() => {
    const controller = new AbortController();
    apiJSON("/subjects?include_archived=true", { signal: controller.signal })
      .then((rows) => {
        setClasses(rows);
        setSelectedClass(String(
          rows.find((item) => String(item.id) === requestedClass)?.id ??
          rows.find((item) => !item.deleted)?.id ?? rows[0]?.id ?? ""
        ));
      })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setLoadingClasses(false); });
    return () => controller.abort();
  }, [requestedClass]);

  useEffect(() => () => activeRequest.current?.abort(), []);

  /** Read or export the selected data and discard results after cancellation. */
  async function run(action) {
    if (!selectedClass || !validRange || activeRequest.current) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setPending(action);
    setError("");
    try {
      const options = { signal: controller.signal };
      if (action === "load") {
        const records = await apiJSON("/attendance?" + query, options);
        setExpanded(null);
        setResult({ query, records });
      } else {
        const response = await apiRequest("/attendance/export?" + query, options);
        const url = URL.createObjectURL(await response.blob());
        const link = document.createElement("a");
        link.href = url;
        link.download = "Attendance_" + selectedClass + "_" + startDate + "_to_" + endDate + ".xlsx";
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        await showSuccess("Attendance workbook downloaded");
      }
    } catch (failure) {
      if (!controller.signal.aborted) await showFailure(action === "load" ? "Could not load attendance" : "Could not export attendance", failure);
    } finally {
      if (!controller.signal.aborted) setPending("");
      activeRequest.current = null;
    }
  }

  return (
    <section className="app-page">
      <header className="page-heading">
        <h1>Attendance</h1>
        <IconAction label={pending === "export" ? "Exporting attendance" : "Export Excel"} icon={HiDownload} variant="primary" isDisabled={!current || Boolean(pending)} onPress={() => run("export")} />
      </header>
      <form className="filters" onSubmit={(event) => { event.preventDefault(); run("load"); }}>
        <ChoicePicker label="Class" value={selectedClass} onChange={(id) => setSelectedClass(String(id || ""))}
          disabled={loadingClasses || Boolean(pending)} placeholder={loadingClasses ? "Loading classes…" : "No classes"}
          options={classes.map((item) => ({ id: String(item.id), label: item.name + (item.deleted ? " (Archived)" : "") }))} />
        <CalendarPicker label="Start date" value={startDate} disabled={Boolean(pending)} onChange={setStartDate} />
        <CalendarPicker label="End date" value={endDate} minimum={startDate} disabled={Boolean(pending)} onChange={setEndDate} />
        <IconAction label={pending === "load" ? "Loading attendance" : "Load records"} icon={HiSearch} type="submit" isDisabled={!selectedClass || !validRange || Boolean(pending)} />
      </form>
      {!validRange && startDate && endDate && <p role="alert" className="message error">Start date must be on or before end date.</p>}
      {error && <p role="alert" className="message error">{error}</p>}

      <div className="table-frame">
        <div className="register-heading">
          <h2>Check-ins</h2>
          <span className="register-count" aria-live="polite">{current ? current.records.length.toLocaleString() : "—"}</span>
        </div>
        <table className="data-table attendance-table">
          <thead>
            <tr>
              <th scope="col">Student</th><th scope="col">Date</th>
              <th scope="col" className="wide-cell">Time (UTC)</th><th scope="col">Status</th>
              <th scope="col" className="compact-cell"><span className="sr-only">Details</span></th>
            </tr>
          </thead>
          <tbody>
            {pages.rows.map((record) => {
              const open = expanded?.id === record.id && expanded.query === query;
              const name = record.student_name || "Unknown";
              return (
                <Fragment key={record.id}>
                  <tr className={open ? "check-in-open" : undefined}>
                    <td className="student-name">{name}</td>
                    <td className="attendance-date">{record.date}</td>
                    <td className="wide-cell">{formatTime(record.timestamp)}</td>
                    <td><span className="status-pill" data-status={record.status?.toLowerCase()}>{record.status || "Unspecified"}</span></td>
                    <td className="compact-cell">
                      <Button className="row-chevron" aria-expanded={open} aria-controls={"check-in-" + record.id}
                        aria-label={"Details for " + name + " on " + record.date}
                        onPress={() => setExpanded(open ? null : { id: record.id, query })}>
                        <HiChevronDown aria-hidden="true" />
                      </Button>
                    </td>
                  </tr>
                  <tr className="check-in-detail" hidden={!open} id={"check-in-" + record.id}>
                    <td colSpan={4}>
                      <dl>
                        <div><dt>Student ID</dt><dd>{record.student_id}</dd></div>
                        <div><dt>Time (UTC)</dt><dd>{formatTime(record.timestamp)}</dd></div>
                      </dl>
                    </td>
                  </tr>
                </Fragment>
              );
            })}
            {pages.rows.length === 0 && (
              <tr><td className="empty-table" colSpan={4}>{current ? "No attendance recorded for this range." : "Select a class and date range to load records."}</td></tr>
            )}
          </tbody>
        </table>
        <Pagination controls={pages} label="attendance" />
      </div>
    </section>
  );
}
