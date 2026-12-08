import { HiChevronRight, HiClock } from "react-icons/hi";
import { Skeleton } from "./Skeleton";
import { StudentAvatar } from "./studentCRUD/StudentList";
import { offsetLabel, placeName } from "../lib/time.js";

const added = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });

/** Turn "08:00:00" into "08:00". */
const clock = (value) => String(value || "").slice(0, 5);

/** One class in the directory: name, schedule, today's check-ins and who is enrolled. */
export function ClassRow({ subject, roster, summary, isOpen, disabled, onOpen }) {
  const initials = subject.name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const schedule = summary?.schedule;
  const present = summary?.present;
  const share = roster.length ? Math.min(1, (present || 0) / roster.length) : 0;
  return (
    <button className="directory-item class-row" aria-haspopup="dialog" aria-label={"Open " + subject.name}
      data-open={isOpen ? "" : undefined} data-archived={subject.deleted ? "" : undefined} disabled={disabled} onClick={onOpen}>
      <span className="class-cell class-identity">
        <span className="class-monogram" aria-hidden="true">{initials || "?"}</span>
        <span className="class-text">
          <span className="class-name">{subject.name}</span>
          <span className="class-sub">{subject.created_at ? "Added " + added.format(new Date(subject.created_at)) : "Class"}</span>
        </span>
      </span>

      <span className="class-cell class-schedule">
        {!summary ? <Skeleton width={96} height={12} /> : schedule
          ? <><HiClock aria-hidden="true" /><span><span className="class-time"><span className="class-strong">{clock(schedule.start_time)}–{clock(schedule.end_time)}</span><span className="tz-badge">{offsetLabel(schedule.time_zone)}</span></span><span className="class-sub">{placeName(schedule.time_zone)} time</span></span></>
          : <span className="class-sub">No schedule set</span>}
      </span>

      <span className="class-cell class-today">
        {subject.deleted ? <span className="class-sub">Archived</span> : !summary ? <Skeleton width={80} height={12} /> : (
          <span className="today-meter">
            <span><span className="class-strong">{present ?? "–"}</span><span className="class-sub"> / {roster.length} today</span></span>
            <span className="meter" aria-hidden="true"><span style={{ width: share * 100 + "%" }} /></span>
          </span>
        )}
      </span>

      <span className="class-cell class-people">
        <span className="avatar-stack" aria-hidden="true">
          {roster.slice(0, 3).map((student) => <StudentAvatar key={student.id} student={student} />)}
          {roster.length > 3 && <span className="student-avatar more">+{roster.length - 3}</span>}
        </span>
        <span className="class-sub">{roster.length === 1 ? "1 student" : roster.length + " students"}</span>
      </span>

      <span className="directory-open" aria-hidden="true"><HiChevronRight /></span>
    </button>
  );
}
