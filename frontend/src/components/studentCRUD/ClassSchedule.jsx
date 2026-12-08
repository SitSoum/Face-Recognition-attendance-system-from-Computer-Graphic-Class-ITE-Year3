import { useEffect, useRef, useState } from "react";
import { HiCheck, HiRefresh } from "react-icons/hi";
import IconAction from "../IconAction";
import { CalendarPicker } from "../Pickers";
import { apiJSON } from "../../lib/api";
import { confirmAction, showFailure, showSuccess } from "../../lib/alerts";

const initial = { start_time: "", end_time: "", time_zone: "Asia/Phnom_Penh", grace_minutes: 0 };

/** Edit scheduled class start, end and grace period and preview both clocks in UTC. */
export default function ClassSchedule({ subject }) {
  const path = "/subjects/" + subject.id + "/schedule";
  const [clock, setClock] = useState(initial);
  const [on, setOn] = useState("");
  const [window, setWindow] = useState(null);
  const [warning, setWarning] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const actionRequest = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    apiJSON(path, { signal: controller.signal }).then((result) => {
      if (result.schedule) setClock(result.schedule);
      setWindow(result.window);
      setOn(result.window?.date || "");
      setWarning(result.preview_warning || "");
    }).catch((failure) => {
      if (!controller.signal.aborted) setWarning(failure.message);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => {
      controller.abort();
      actionRequest.current?.abort();
    };
  }, [path]);

  /** Change one draft clock field and discard the previous UTC preview. */
  function edit(field, value) {
    setClock((current) => ({ ...current, [field]: value }));
    setWindow(null);
  }

  /** Save the local clock settings after confirmation, then reload their selected-date preview. */
  async function save(event) {
    event.preventDefault();
    if (busy || subject.deleted) return;
    setBusy(true);
    try {
      if (!await confirmAction("Save class schedule?", "Apply the planned class times and time zone.", "Save schedule")) return;
      const controller = new AbortController();
      actionRequest.current = controller;
      await apiJSON(path, {
        signal: controller.signal, method: "PUT",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...clock, grace_minutes: Number(clock.grace_minutes) }),
      });
      await showSuccess("Class schedule saved");
      await readPreview(controller);
    } catch (failure) {
      if (failure.name !== "AbortError") await showFailure("Could not save class schedule", failure);
    } finally {
      actionRequest.current = null;
      setBusy(false);
    }
  }

  /** Fetch the saved class window for the selected calendar date. */
  async function readPreview(controller) {
    const query = on ? "?on=" + encodeURIComponent(on) : "";
    const result = await apiJSON(path + query, { signal: controller.signal });
    setWindow(result.window);
    setWarning(result.preview_warning || (result.schedule ? "" : "Save a class schedule to preview it."));
    if (result.window) setOn(result.window.date);
  }

  /** Refresh the UTC preview without changing saved settings. */
  async function preview() {
    if (busy) return;
    const controller = new AbortController();
    actionRequest.current = controller;
    setBusy(true);
    try {
      await readPreview(controller);
    } catch (failure) {
      if (failure.name !== "AbortError") await showFailure("Could not load UTC preview", failure);
    } finally {
      actionRequest.current = null;
      setBusy(false);
    }
  }

  if (loading) return <p className="muted mt-5">Loading schedule…</p>;
  return (
    <section className="schedule-section" aria-label="Class schedule">
      <h3 className="font-semibold mb-3">Class schedule</h3>
      <form className="filters schedule-fields" onSubmit={save}>
        <label>Start time<input type="time" required value={clock.start_time} disabled={busy || subject.deleted} onChange={(event) => edit("start_time", event.target.value)} /></label>
        <label>End time<input type="time" required value={clock.end_time} disabled={busy || subject.deleted} onChange={(event) => edit("end_time", event.target.value)} /></label>
        <label>Grace minutes<input type="number" min="0" max="1439" step="1" required value={clock.grace_minutes} disabled={busy || subject.deleted} onChange={(event) => edit("grace_minutes", event.target.value)} /></label>
        <label>Time zone<input type="text" required maxLength={80} value={clock.time_zone} disabled={busy || subject.deleted} onChange={(event) => edit("time_zone", event.target.value)} /></label>
        {!subject.deleted && <IconAction type="submit" variant="primary" label="Save class schedule" icon={HiCheck} isDisabled={busy} />}
      </form>
      <div className="filters schedule-fields">
        <CalendarPicker label="Preview date" value={on} disabled={busy} onChange={(date) => { setOn(date); setWindow(null); }} />
        <IconAction label="Preview UTC schedule" icon={HiRefresh} onPress={preview} isDisabled={busy} />
      </div>
      {warning && <p className="muted" role="status">{warning}</p>}
      {window && (
        <dl className="schedule-preview" aria-live="polite">
          <dt>Start (UTC)</dt><dd><time dateTime={window.start.utc}>{window.start.utc.slice(0, 16).replace("T", " ")}</time></dd>
          <dt>Late after (UTC)</dt><dd><time dateTime={window.late_after.utc}>{window.late_after.utc.slice(0, 16).replace("T", " ")}</time></dd>
          <dt>End (UTC)</dt><dd><time dateTime={window.end.utc}>{window.end.utc.slice(0, 16).replace("T", " ")}</time>{window.overnight ? " (next day locally)" : ""}</dd>
        </dl>
      )}
    </section>
  );
}
