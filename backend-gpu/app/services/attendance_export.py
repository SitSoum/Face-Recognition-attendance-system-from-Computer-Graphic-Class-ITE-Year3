"""Build the attendance workbook: a daily log laid out like a paper attendance sheet, plus a register."""

from collections import defaultdict
from datetime import date, datetime, timezone
from io import BytesIO
from zoneinfo import ZoneInfo

from openpyxl import Workbook
from openpyxl.formatting.rule import CellIsRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from app.services.class_schedule import DEFAULT_ZONE

FONT = "Calibri"
INK = "1B2333"
MUTED = "5B6472"
LABEL_FILL = "ECEAD0"   # soft olive for the info and key labels
HEAD_FILL = "F2F2F2"
LINE = Side(style="thin", color="BFC5CC")
RULE = Side(style="medium", color="9AA1AA")

# Attendance key: code, meaning, fill. The code is what the Status and Register cells show.
KEY = [
    ("A", "Attended", "D9EAD3"),
    ("L", "Late", "EAD1E6"),
    ("E", "Left early", "DCE6F2"),
    ("LE", "Late and left early", "E4DAF0"),
    ("X", "Absent", "FBE2D5"),
]
FILLS = {code: fill for code, _, fill in KEY}


def offset_label(moment):
    """Return "UTC+7", "UTC+5:30", "UTC-3" or "UTC" for an aware datetime's offset."""
    minutes = int(moment.utcoffset().total_seconds() // 60)
    if not minutes:
        return "UTC"
    hours, rest = divmod(abs(minutes), 60)
    return f"UTC{'+' if minutes > 0 else '-'}{hours}" + (f":{rest:02d}" if rest else "")


def place_name(zone_name):
    """Turn "Asia/Phnom_Penh" into "Phnom Penh"."""
    return zone_name.rsplit("/", 1)[-1].replace("_", " ")


def status_code(record):
    """Return the key code for a saved record: late arrival and early leaving combine into LE."""
    late = (record.get("status") or "").strip().casefold() == "late"
    early = bool(record.get("left_early"))
    return "LE" if late and early else "L" if late else "E" if early else "A"


def local_clock(value, zone):
    """Return the camera-location wall time (no fractions) and its UTC offset label."""
    if not value:
        return None, None
    moment = datetime.fromisoformat(value)
    moment = (moment.replace(tzinfo=timezone.utc) if moment.tzinfo is None else moment).astimezone(zone)
    return moment.time().replace(tzinfo=None, microsecond=0), offset_label(moment)


def style(cell, *, bold=False, size=10, color=INK, fill=None, align="left", border=True, italic=False):
    """Apply the sheet's font, fill, alignment and thin grid border to one cell."""
    cell.font = Font(name=FONT, size=size, bold=bold, color=color, italic=italic)
    cell.alignment = Alignment(horizontal=align, vertical="center")
    if fill:
        cell.fill = PatternFill("solid", fgColor=fill)
    if border:
        cell.border = Border(left=LINE, right=LINE, top=LINE, bottom=LINE)


def put(sheet, row, column, value, last_column=None, **options):
    """Write a value, optionally merged across columns, and style every covered cell."""
    cell = sheet.cell(row, column, value)
    if isinstance(value, str) and not value.startswith("="):
        cell.data_type = "s"
    for index in range(column, (last_column or column) + 1):
        style(sheet.cell(row, index), **options)
    if last_column and last_column > column:
        sheet.merge_cells(start_row=row, start_column=column, end_row=row, end_column=last_column)
    return cell


def header_block(sheet, title, info, key_column):
    """Draw the title, the label/value info block on the left and the attendance key on the right."""
    sheet.sheet_view.showGridLines = False
    sheet.column_dimensions["A"].width = 2
    put(sheet, 2, 2, title, border=False, bold=True, size=20)
    sheet.row_dimensions[2].height = 32
    for offset, (label, value) in enumerate(info):
        row = 4 + offset
        put(sheet, row, 2, label, 3, fill=LABEL_FILL, align="right", color=MUTED)
        put(sheet, row, 4, value, max(4, key_column - 2))
        sheet.row_dimensions[row].height = 18
    put(sheet, 4, key_column, "Attendance key", key_column + 2, fill=LABEL_FILL, align="center", bold=True)
    for offset, (code, meaning, fill) in enumerate(KEY, 1):
        put(sheet, 4 + offset, key_column, code, fill=fill, align="center", bold=True)
        put(sheet, 4 + offset, key_column + 1, meaning, key_column + 2, fill=fill, color=MUTED)


def table_header(sheet, row, labels):
    """Write a grey table header with a heavier rule under it."""
    for column, label in enumerate(labels, 2):
        put(sheet, row, column, label, fill=HEAD_FILL, align="center", color=MUTED, bold=True)
        sheet.cell(row, column).border = Border(left=LINE, right=LINE, top=LINE, bottom=RULE)
        sheet.cell(row, column).alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    sheet.row_dimensions[row].height = 30


def color_codes(sheet, cell_range):
    """Fill status cells by their code so the sheet reads at a glance, even after hand edits."""
    for code, fill in FILLS.items():
        sheet.conditional_formatting.add(
            cell_range, CellIsRule(operator="equal", formula=[f'"{code}"'], fill=PatternFill("solid", fgColor=fill)),
        )


def print_setup(sheet, header_row, last_column):
    """Landscape A4, one page wide, with the table header repeated on every page."""
    sheet.page_setup.orientation = "landscape"
    sheet.page_setup.paperSize = sheet.PAPERSIZE_A4
    sheet.page_setup.fitToHeight = 0
    sheet.page_setup.fitToWidth = 1
    sheet.sheet_properties.pageSetUpPr.fitToPage = True
    for edge in ("left", "right", "top", "bottom"):
        setattr(sheet.page_margins, edge, 0.3)
    sheet.print_title_rows = f"{header_row}:{header_row}"
    sheet.print_area = f"A1:{get_column_letter(last_column)}{sheet.max_row}"


def build_attendance_workbook(subject, start_date, end_date, roster, records, time_zone=DEFAULT_ZONE, schedule=None):
    """Return XLSX bytes for the class, period, roster and ordered records.

    Times are the clock at the class's camera location (`time_zone`), each with its UTC offset.
    Students on the roster with no record on a recorded day appear as absent (X).
    """
    zone = ZoneInfo(time_zone)
    place = place_name(time_zone)
    hours = late_rule = early_rule = "Not set"
    if schedule:
        hours = f"{schedule.start_time:%H:%M}–{schedule.end_time:%H:%M}"
        late_rule = f"Arriving more than {schedule.grace_minutes} min after the start"
        early_rule = f"Leaving more than {schedule.early_leave_minutes} min before the end"
    info = [
        ("Class", subject),
        ("Dates", f"{start_date:%d %b %Y} to {end_date:%d %b %Y}"),
        ("Location / time zone", f"{place} time ({time_zone})"),
        ("Class hours", hours),
        ("Late", late_rule),
        ("Left early", early_rule),
    ]
    header_row = 4 + max(len(info), len(KEY) + 1) + 1

    roster_by_id = {student["id"]: student for student in roster}
    days = sorted({record["date"] for record in records})
    present = defaultdict(set)
    for record in records:
        present[record["date"]].add(record["student_id"])

    workbook = Workbook()
    log = workbook.active
    log.title = "Daily log"
    labels = ["ID", "Name", "Date", "Check-in", "Check-out", "UTC offset", "Status",
              "Minutes late", "Left early by (min)", "Hours logged", "Notes"]
    for column, width in enumerate([14, 28, 12, 11, 11, 11, 9, 10, 12, 10, 30], 2):
        log.column_dimensions[get_column_letter(column)].width = width
    header_block(log, "Daily attendance", info, key_column=10)
    table_header(log, header_row, labels)
    log.freeze_panes = log.cell(header_row + 1, 4)

    entries = [("record", record) for record in records]
    for day in days:
        for student in roster:
            if student["id"] not in present[day]:
                entries.append(("absent", {"date": day, "student_id": student["id"],
                                           "student_name": student["name"], "student_code": student.get("student_code")}))
    entries.sort(key=lambda entry: (entry[1]["date"], (entry[1].get("student_name") or "").casefold(), entry[0]))

    row = header_row
    for kind, record in entries:
        row += 1
        check_in, offset = local_clock(record.get("timestamp"), zone)
        check_out, out_offset = local_clock(record.get("check_out"), zone)
        values = [
            record.get("student_code") or str(record["student_id"]),
            record.get("student_name") or "Unknown",
            date.fromisoformat(record["date"]),
            check_in, check_out, offset or out_offset,
            "X" if kind == "absent" else status_code(record),
            record.get("minutes_late"), record.get("minutes_early"), record.get("hours"),
            None if record.get("student_code") else "No school ID yet; app ID shown",
        ]
        for column, value in enumerate(values, 2):
            put(log, row, column, value, align="center" if 4 <= column <= 11 else "left")
        log.cell(row, 4).number_format = "dd mmm yy"
        log.cell(row, 5).number_format = log.cell(row, 6).number_format = "hh:mm:ss"
        log.cell(row, 11).number_format = "0.0"
        log.cell(row, 8).font = Font(name=FONT, size=10, bold=True, color=INK)
        log.row_dimensions[row].height = 18
    if row > header_row:
        color_codes(log, f"H{header_row + 1}:H{row}")
        log.auto_filter.ref = f"B{header_row}:L{row}"
    else:
        row += 1
        put(log, row, 2, "No attendance recorded in this date range.", 12, color=MUTED, italic=True)
    put(log, row + 2, 2,
        f"Times are {place} time ({time_zone}), where the class camera is. Subtract the UTC offset to get UTC. "
        "Check-out is the last time the camera saw the student during class.", 12, border=False, color=MUTED, italic=True)
    print_setup(log, header_row, 12)

    register = workbook.create_sheet("Register")
    marks = defaultdict(dict)
    names = {student["id"]: (student.get("student_code"), student["name"]) for student in roster}
    for record in records:
        names.setdefault(record["student_id"], (record.get("student_code"), record.get("student_name") or "Unknown"))
        marks[record["student_id"]][record["date"]] = status_code(record)
    for day in days:
        for student_id in roster_by_id:
            marks[student_id].setdefault(day, "X")
    first_day = 5
    totals = first_day + len(days)
    for column, width in enumerate([14, 28, 11] + [9] * len(days) + [8] * len(KEY), 2):
        register.column_dimensions[get_column_letter(column)].width = width
    header_block(register, "Attendance register", info, key_column=max(totals, 8))
    table_header(register, header_row,
                 ["ID", "Name", "Roster"] + [f"{date.fromisoformat(day):%d %b}" for day in days] + [code for code, _, _ in KEY])
    register.freeze_panes = register.cell(header_row + 1, first_day)
    ordered = sorted(names, key=lambda key: (names[key][1].casefold(), key))
    for row, student_id in enumerate(ordered, header_row + 1):
        code, name = names[student_id]
        put(register, row, 2, code or str(student_id))
        put(register, row, 3, name)
        put(register, row, 4, "Current" if student_id in roster_by_id else "Past", align="center", color=MUTED)
        for offset, day in enumerate(days):
            put(register, row, first_day + offset, marks[student_id].get(day), align="center", bold=True)
        if days:
            first, last = get_column_letter(first_day), get_column_letter(totals - 1)
            for offset, (key_code, _, _) in enumerate(KEY):
                put(register, row, totals + offset, f'=COUNTIF({first}{row}:{last}{row},"{key_code}")', align="center")
        register.row_dimensions[row].height = 18
    last_row = header_row + len(ordered)
    if days and ordered:
        color_codes(register, f"{get_column_letter(first_day)}{header_row + 1}:{get_column_letter(totals - 1)}{last_row}")
        register.auto_filter.ref = f"B{header_row}:{get_column_letter(totals + len(KEY) - 1)}{last_row}"
    print_setup(register, header_row, max(totals + len(KEY) - 1, max(totals, 8) + 2))

    output = BytesIO()
    workbook.save(output)
    return output.getvalue()
