"""Store recurring class times and convert wall-clock values to attendance instants."""

from contextlib import contextmanager
from datetime import date, datetime, time, timedelta, timezone
import os
from pathlib import Path
import sqlite3
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, Field, field_validator, model_validator

DEFAULT_ZONE = "Asia/Phnom_Penh"


class ClassSchedule(BaseModel):
    start_time: time
    end_time: time
    time_zone: str = Field(default=DEFAULT_ZONE, max_length=80)
    # Arriving more than this many minutes after the start counts as late.
    grace_minutes: int = Field(default=0, ge=0, le=1439)
    # Leaving more than this many minutes before the end counts as leaving early.
    early_leave_minutes: int = Field(default=0, ge=0, le=1439)

    @field_validator("time_zone")
    @classmethod
    def validate_zone(cls, value):
        """Return a trimmed IANA zone name or report an invalid setting."""
        value = value.strip()
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError):
            raise ValueError("Enter a valid IANA time zone, such as Asia/Phnom_Penh.") from None
        return value

    @model_validator(mode="after")
    def validate_clocks(self):
        """Require two different local wall-clock times without offsets."""
        if self.start_time.tzinfo is not None or self.end_time.tzinfo is not None:
            raise ValueError("Class times must be local clock times without offsets.")
        if self.start_time == self.end_time:
            raise ValueError("Start time and end time must be different.")
        start = datetime.combine(date.min, self.start_time)
        end = datetime.combine(date.min, self.end_time)
        if end < start:
            end += timedelta(days=1)
        if timedelta(minutes=self.grace_minutes + self.early_leave_minutes) >= end - start:
            raise ValueError("Late minutes plus early-leave minutes must be shorter than the class.")
        return self


class ConversionRequest(BaseModel):
    local: datetime | None = None
    utc: datetime | None = None
    fold: Literal[0, 1] | None = None

    @model_validator(mode="after")
    def validate_direction(self):
        """Require either a local wall time or an explicit UTC instant."""
        if (self.local is None) == (self.utc is None):
            raise ValueError("Send either local or utc.")
        if self.local is not None and self.local.tzinfo is not None:
            raise ValueError("The local datetime must omit its offset.")
        if self.utc is not None and (
            self.utc.utcoffset() != timedelta(0) or self.fold is not None
        ):
            raise ValueError("Send a UTC datetime with Z or +00:00 and omit fold.")
        return self


@contextmanager
def schedule_store():
    """Open the configured local store with an atomic transaction per request."""
    default_db = Path(__file__).resolve().parents[2] / ".local" / "class-schedules.sqlite3"
    path = Path(os.environ.get("ATTENDANCE_SCHEDULE_DB") or default_db)
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path)
    try:
        with connection:
            connection.execute("""
                CREATE TABLE IF NOT EXISTS class_schedules (
                    subject_id INTEGER PRIMARY KEY,
                    start_time TEXT NOT NULL,
                    end_time TEXT NOT NULL,
                    time_zone TEXT NOT NULL,
                    grace_minutes INTEGER NOT NULL
                )
            """)
            columns = {row[1] for row in connection.execute("PRAGMA table_info(class_schedules)")}
            if "early_leave_minutes" not in columns:
                connection.execute("ALTER TABLE class_schedules ADD COLUMN early_leave_minutes INTEGER NOT NULL DEFAULT 0")
            yield connection
    finally:
        connection.close()


def load_schedule(subject_id: int) -> ClassSchedule | None:
    """Return the saved settings for a class ID, if that class has a schedule."""
    with schedule_store() as connection:
        row = connection.execute(
            "SELECT start_time, end_time, time_zone, grace_minutes, early_leave_minutes FROM class_schedules WHERE subject_id = ?",
            (subject_id,),
        ).fetchone()
    if not row:
        return None
    return ClassSchedule(start_time=row[0], end_time=row[1], time_zone=row[2], grace_minutes=row[3], early_leave_minutes=row[4])


def save_schedule(subject_id: int, schedule: ClassSchedule) -> None:
    """Insert or replace the recurring clock settings for the identified class."""
    with schedule_store() as connection:
        connection.execute("""
            INSERT INTO class_schedules (subject_id, start_time, end_time, time_zone, grace_minutes, early_leave_minutes)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(subject_id) DO UPDATE SET
                start_time = excluded.start_time, end_time = excluded.end_time,
                time_zone = excluded.time_zone, grace_minutes = excluded.grace_minutes,
                early_leave_minutes = excluded.early_leave_minutes
        """, (subject_id, schedule.start_time.isoformat(), schedule.end_time.isoformat(), schedule.time_zone,
              schedule.grace_minutes, schedule.early_leave_minutes))


def local_to_utc(local: datetime, zone: ZoneInfo, fold: int | None = None) -> datetime:
    """Resolve a naive wall time to UTC, rejecting skipped and ambiguous clock times."""
    if local.tzinfo is not None:
        raise ValueError("The local datetime must omit its offset.")
    candidates = {}
    for option in (0, 1):
        utc = local.replace(tzinfo=zone, fold=option).astimezone(timezone.utc)
        if utc.astimezone(zone).replace(tzinfo=None) == local:
            candidates[option] = utc
    if not candidates:
        raise ValueError("This local time does not exist in the selected time zone.")
    if len(set(candidates.values())) > 1 and fold is None:
        raise ValueError("This local time occurs twice. Specify fold 0 or 1.")
    return candidates[0 if fold is None else fold]


def describe_instant(utc: datetime, zone: ZoneInfo) -> dict:
    """Return both ISO timestamps and the fold of the local wall-clock value."""
    if utc.utcoffset() != timedelta(0):
        raise ValueError("Send a UTC datetime with Z or +00:00.")
    local = utc.astimezone(zone)
    return {"utc": utc.isoformat(), "local": local.isoformat(), "fold": local.fold}


def session_date(schedule: ClassSchedule, instant: datetime) -> date:
    """Return the local class date for an instant, including the overnight tail."""
    local = instant.astimezone(ZoneInfo(schedule.time_zone))
    if schedule.end_time < schedule.start_time and local.time() < schedule.end_time:
        return local.date() - timedelta(days=1)
    return local.date()


def session_times(schedule: ClassSchedule, on: date) -> tuple[datetime, datetime, datetime]:
    """Resolve local class clocks to the UTC start, grace cutoff and end instants."""
    zone = ZoneInfo(schedule.time_zone)
    overnight = schedule.end_time < schedule.start_time
    out_date = on + timedelta(days=1) if overnight else on
    start = local_to_utc(datetime.combine(on, schedule.start_time), zone)
    end = local_to_utc(datetime.combine(out_date, schedule.end_time), zone)
    cutoff = start + timedelta(minutes=schedule.grace_minutes)
    if cutoff >= end - timedelta(minutes=schedule.early_leave_minutes):
        raise ValueError("This date leaves no class time between the late and early-leave limits.")
    return start, cutoff, end


def early_before(schedule: ClassSchedule, end: datetime) -> datetime:
    """Return the instant before which leaving counts as leaving early."""
    return end - timedelta(minutes=schedule.early_leave_minutes)


def describe_attendance(schedule: ClassSchedule | None, on: date, check_in: datetime | None,
                        check_out: datetime | None, now: datetime) -> dict:
    """Work out minutes late, the departure, minutes early and hours in class for one record.

    The check-out is the last time the camera saw the student; with no later sighting it is the check-in.
    Leaving early is only decided once the class has ended, since the student may still be seen.
    """
    left = check_out or check_in
    result = {"minutes_late": None, "left_early": False, "minutes_early": None, "hours": None}
    if check_in and check_out and check_out > check_in:
        result["hours"] = round((check_out - check_in).total_seconds() / 3600, 2)
    if not schedule or not check_in:
        return result
    try:
        start, cutoff, end = session_times(schedule, on)
    except (ValueError, OverflowError):
        return result
    if check_in > cutoff:
        result["minutes_late"] = int((check_in - start).total_seconds() // 60)
    if now >= end and left < early_before(schedule, end):
        result["left_early"] = True
        result["minutes_early"] = int((end - left).total_seconds() // 60)
    return result


def schedule_window(schedule: ClassSchedule, on: date | None = None) -> dict:
    """Return the date and corresponding local and UTC timestamps for the class."""
    zone = ZoneInfo(schedule.time_zone)
    on = on or session_date(schedule, datetime.now(timezone.utc))
    start, cutoff, end = session_times(schedule, on)
    return {
        "date": on.isoformat(),
        "overnight": schedule.end_time < schedule.start_time,
        "start": describe_instant(start, zone),
        "late_after": describe_instant(cutoff, zone),
        "early_before": describe_instant(early_before(schedule, end), zone),
        "end": describe_instant(end, zone),
    }
