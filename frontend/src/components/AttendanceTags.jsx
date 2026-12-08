/** Status tags for one check-in: on time or late (with minutes), plus left early when that applies. */
export default function AttendanceTags({ record }) {
  const late = (record.status || "").toLowerCase() === "late";
  return (
    <span className="attendance-tags">
      <span className="status-pill" data-status={late ? "late" : "present"}>
        {late ? "Late" + (record.minutes_late != null ? " · " + record.minutes_late + " min" : "") : "On time"}
      </span>
      {record.left_early && (
        <span className="status-pill" data-status="early">
          Left early{record.minutes_early != null ? " · " + record.minutes_early + " min" : ""}
        </span>
      )}
    </span>
  );
}
