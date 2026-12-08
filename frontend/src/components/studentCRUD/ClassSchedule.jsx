import { useEffect, useRef, useState } from "react";
import { HiCheck, HiRefresh } from "react-icons/hi";
import { Button } from "react-aria-components";
import InfoTip from "../InfoTip";
import IconAction from "../IconAction";
import { CalendarPicker } from "../Pickers";
import { Skeleton, SkeletonGroup } from "../Skeleton";
import TextField from "../TextField";
import { apiJSON } from "../../lib/api";
import { confirmAction, showFailure, showSuccess } from "../../lib/alerts";
import { LocalTime, ZoneLabel } from "../LocalTime";
import { forgetZone } from "../../lib/time";

const initial = { start_time: "", end_time: "", time_zone: "Asia/Phnom_Penh", grace_minutes: 0, early_leave_minutes: 0 };

/** "08:30" → 510; blank or malformed → null. */
function toMinutes(clock) {
  const match = /^(\d{2}):(\d{2})/.exec(clock || "");
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** 510 → "08:30", wrapping past midnight. */
function toClock(minutes) {
  const day = ((minutes % 1440) + 1440) % 1440;
  return String(Math.floor(day / 60)).padStart(2, "0") + ":" + String(day % 60).padStart(2, "0");
}

/** Work out the late and early-leave cutoffs from the draft, as clock times, or why they can't be shown. */
function cutoffs(clock) {
  const start = toMinutes(clock.start_time);
  const end = toMinutes(clock.end_time);
  if (start === null || end === null) return { problem: "Set the start and end time to see the cutoffs." };
  const length = ((end - start + 1440) % 1440) || 0;
  if (!length) return { problem: "Start and end must be different." };
  const grace = Math.max(0, Number(clock.grace_minutes) || 0);
  const early = Math.max(0, Number(clock.early_leave_minutes) || 0);
  if (grace + early >= length) return { problem: "Late and early-leave minutes together must be shorter than the class (" + length + " min)." };
  return { start, length, grace, early, lateAfter: toClock(start + grace), earlyBefore: toClock(start + length - early), end: toClock(start + length) };
}

/** Edit scheduled class start, end and grace period and preview the times at the camera location. */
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
      if (result.schedule) setClock({ ...initial, ...result.schedule, start_time: result.schedule.start_time.slice(0, 5), end_time: result.schedule.end_time.slice(0, 5) });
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
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...clock, grace_minutes: Number(clock.grace_minutes), early_leave_minutes: Number(clock.early_leave_minutes) }),
      });
      forgetZone(subject.id);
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

  if (loading) return (
    <section className="drawer-card" aria-label="Class schedule">
      <h3 className="drawer-card-title">Class schedule</h3>
      <SkeletonGroup label="Loading schedule" className="schedule-skeleton">
        <Skeleton height={44} radius={8} /><Skeleton height={44} radius={8} />
        <Skeleton height={96} radius={10} /><Skeleton height={96} radius={10} />
      </SkeletonGroup>
    </section>
  );
  const rule = cutoffs(clock);
  const locked = busy || subject.deleted;
  return (
    <section className="drawer-card" aria-label="Class schedule">
      <div className="drawer-card-head">
        <h3 className="drawer-card-title">Class schedule</h3>
        <ZoneLabel zone={clock.time_zone || "Asia/Phnom_Penh"} />
      </div>
      <form className="schedule-form" onSubmit={save}>
        <div className="schedule-grid">
          <TextField label="Start time" type="time" required value={clock.start_time} disabled={locked} onChange={(event) => edit("start_time", event.target.value)} />
          <TextField label="End time" type="time" required value={clock.end_time} disabled={locked} onChange={(event) => edit("end_time", event.target.value)} />
          <div className="schedule-wide with-tip">
            <TextField label="Time zone (camera location)" required maxLength={80} value={clock.time_zone} disabled={locked} onChange={(event) => edit("time_zone", event.target.value)} />
            <InfoTip label="About the time zone">Where the class camera is, as an IANA name such as Asia/Phnom_Penh. Class hours and every time in the app and the Excel export use this clock.</InfoTip>
          </div>
        </div>

        <div className="rule-grid">
          <div className="rule-card" data-kind="late">
            <div className="rule-head"><span>Late</span>
              <InfoTip label="How late is decided">A student whose first check-in is more than this many minutes after the start is marked Late. 0 means any check-in after the start is late.</InfoTip>
            </div>
            <TextField label="Minutes after start" type="number" min="0" max="1439" step="1" required value={clock.grace_minutes} disabled={locked} onChange={(event) => edit("grace_minutes", event.target.value)} />
            <p className="rule-result">{rule.problem ? "—" : <>Arriving after <strong>{rule.lateAfter}</strong> is late</>}</p>
          </div>
          <div className="rule-card" data-kind="early">
            <div className="rule-head"><span>Leaving early</span>
              <InfoTip label="How leaving early is decided">Check-out is the last time the camera sees the student during class. If that is more than this many minutes before the end, they left early. Keep the camera running until the class ends.</InfoTip>
            </div>
            <TextField label="Minutes before end" type="number" min="0" max="1439" step="1" required value={clock.early_leave_minutes} disabled={locked} onChange={(event) => edit("early_leave_minutes", event.target.value)} />
            <p className="rule-result">{rule.problem ? "—" : <>Leaving before <strong>{rule.earlyBefore}</strong> is early</>}</p>
          </div>
        </div>

        {rule.problem ? <p className="schedule-note">{rule.problem}</p> : (
          <div className="schedule-bar" aria-label={"On time until " + rule.lateAfter + ", early before " + rule.earlyBefore}>
            <div className="bar-track">
              <span className="bar-late" style={{ width: rule.grace / rule.length * 100 + "%" }} />
              <span className="bar-ok" />
              <span className="bar-early" style={{ width: rule.early / rule.length * 100 + "%" }} />
            </div>
            <div className="bar-ticks">
              <span>{clock.start_time.slice(0, 5)}</span>
              <span className="tick-late">late after {rule.lateAfter}</span>
              <span className="tick-early">early before {rule.earlyBefore}</span>
              <span>{rule.end}</span>
            </div>
          </div>
        )}

        {!subject.deleted && (
          <div className="schedule-actions">
            <Button type="submit" className="control primary" isDisabled={busy}><HiCheck aria-hidden="true" /> Save schedule</Button>
          </div>
        )}
      </form>

      <div className="schedule-check">
        <div className="with-tip">
          <CalendarPicker label="Check a date" value={on} disabled={busy} onChange={(date) => { setOn(date); setWindow(null); }} />
          <InfoTip label="About checking a date">See the saved class times for one date. Useful where clocks change for summer time.</InfoTip>
        </div>
        <IconAction label="Show the saved times for this date" icon={HiRefresh} onPress={preview} isDisabled={busy} />
      </div>
      {warning && <p className="schedule-note" role="status">{warning}</p>}
      {window && (
        <dl className="schedule-preview" aria-live="polite">
          <dt>Start</dt><dd><LocalTime value={window.start.utc} zone={clock.time_zone} withDate seconds={false} /></dd>
          <dt>Late after</dt><dd><LocalTime value={window.late_after.utc} zone={clock.time_zone} withDate seconds={false} /></dd>
          {window.early_before && <><dt>Early before</dt><dd><LocalTime value={window.early_before.utc} zone={clock.time_zone} withDate seconds={false} /></dd></>}
          <dt>End</dt><dd><LocalTime value={window.end.utc} zone={clock.time_zone} withDate seconds={false} />{window.overnight ? " (next day)" : ""}</dd>
        </dl>
      )}
    </section>
  );
}
