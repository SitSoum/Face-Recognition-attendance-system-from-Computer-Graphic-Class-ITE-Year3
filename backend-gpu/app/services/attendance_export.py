from collections import defaultdict
from datetime import date, datetime, timezone
from io import BytesIO

from openpyxl import Workbook
from openpyxl.formatting.rule import CellIsRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

STATUSES = {
    "present": ("P", "DCFCE7"),
    "late": ("L", "FEF3C7"),
    "absent": ("A", "FEE2E2"),
    "excused": ("E", "DBEAFE"),
    "other": ("O", "F2F2F2"),
}
FONT = "Helvetica Neue"
HEADER = 8


def add_row(sheet, row, values, header=False):
    """Write a formatted row from typed values and keep source text literal."""
    for column, value in enumerate(values, 2):
        cell = sheet.cell(row, column, value)
        if isinstance(value, str):
            cell.data_type = "s"
        cell.font = Font(name=FONT, size=10, color="233B50", bold=header)
        cell.alignment = Alignment(vertical="center", horizontal="center" if header else None)
        if header:
            cell.fill = PatternFill("solid", fgColor="F2F2F2")
        if isinstance(value, date):
            cell.number_format = "dd mmm yy"
    sheet.row_dimensions[row].height = 16 if header else 14


def setup_sheet(sheet, title, subject, start_date, end_date, widths, freeze):
    """Set common layout, period labels and print settings on a worksheet."""
    sheet.sheet_view.showGridLines = False
    sheet.freeze_panes = freeze
    sheet.column_dimensions["A"].width = 2
    for index, width in enumerate(widths, 2):
        sheet.column_dimensions[get_column_letter(index)].width = width
    add_row(sheet, 2, [title] + [None] * (len(widths) - 1))
    sheet["B2"].font = Font(name=FONT, size=14, bold=True, color="233B50")
    sheet.row_dimensions[2].height = 22
    for cell in sheet[2][1:]:
        cell.border = Border(bottom=Side(style="thin", color="A8BFCE"))
    add_row(sheet, 3, [sheet.title])
    add_row(sheet, 5, [f"{subject}  ({start_date:%d %b %Y} to {end_date:%d %b %Y})"])
    sheet.row_dimensions[5].height = 17
    sheet.page_setup.orientation = "landscape"
    sheet.page_setup.paperSize = sheet.PAPERSIZE_A4
    sheet.page_setup.fitToHeight = 0
    sheet.page_setup.fitToWidth = 1 if len(widths) <= 21 else 0
    sheet.sheet_properties.pageSetUpPr.fitToPage = True
    for edge in ("left", "right", "top", "bottom"):
        setattr(sheet.page_margins, edge, 0.25)
    sheet.print_title_rows = f"1:{HEADER}"


def build_attendance_workbook(subject, start_date, end_date, roster, records):
    """Return XLSX bytes for the class label, period, roster and ordered records."""
    workbook = Workbook()
    register = workbook.active
    register.title = "Register"
    details = workbook.create_sheet("Check-in log")

    roster_by_id = {str(student["id"]): student["name"] for student in roster}
    names = roster_by_id.copy()
    marks = defaultdict(dict)
    days = sorted({date.fromisoformat(record["date"]) for record in records})
    for record in records:
        student_id = str(record["student_id"])
        names[student_id] = record["student_name"] or names.get(student_id) or "Unknown"
        marks[student_id][record["date"]] = STATUSES.get(
            (record["status"] or "").strip().casefold(), STATUSES["other"]
        )[0]

    name_width = min(48, max(28, max(map(len, names.values()), default=0) + 3))
    setup_sheet(
        register, "Class attendance register", subject, start_date, end_date,
        [15, name_width, 20] + [12] * len(days) + [11] * len(STATUSES), "E9",
    )
    register.print_title_cols = "A:D"
    add_row(register, 6, ["P Present    L Late    A Absent    E Excused    O Other    Blank = no record"])
    add_row(register, 7, ["Recorded dates only. The latest mark per student and date appears here."])
    add_row(
        register, HEADER,
        ["Student ID", "Student", "Roster"] + days + [status.title() for status in STATUSES],
        header=True,
    )

    for row, student_id in enumerate(sorted(names, key=lambda key: (names[key].casefold(), key)), HEADER + 1):
        daily_marks = [marks[student_id].get(day.isoformat()) for day in days]
        add_row(
            register, row,
            [student_id, names[student_id], "Current" if student_id in roster_by_id else "Historical"]
            + daily_marks + [0] * len(STATUSES),
        )
        if days:
            last_date = get_column_letter(4 + len(days))
            for offset, (code, _) in enumerate(STATUSES.values(), 5 + len(days)):
                register.cell(row, offset).value = f'=COUNTIFS(E{row}:{last_date}{row},"{code}")'

    if days and names:
        code_range = f"E{HEADER + 1}:{get_column_letter(4 + len(days))}{register.max_row}"
        for code, color in STATUSES.values():
            register.conditional_formatting.add(
                code_range, CellIsRule(operator="equal", formula=[f'"{code}"'],
                                       fill=PatternFill("solid", fgColor=color)),
            )
        allowed = ",".join(code for code, _ in STATUSES.values())
        validation = DataValidation(type="list", formula1=f'"{allowed}"', allow_blank=True, showErrorMessage=True)
        register.add_data_validation(validation)
        validation.add(code_range)

    setup_sheet(details, "Recorded attendance entries", subject, start_date, end_date,
                [15, name_width, 15, 16, 22], "D9")
    add_row(details, 6, ["The log includes every saved record in the selected date range."])
    add_row(details, HEADER, ["Student ID", "Student", "Date", "Time (UTC)", "Status"], header=True)
    for row, record in enumerate(records, HEADER + 1):
        timestamp = record["timestamp"]
        time_utc = None
        if timestamp:
            dt = datetime.fromisoformat(timestamp)
            time_utc = (dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None
                        else dt.astimezone(timezone.utc)).time()
        add_row(details, row, [
            str(record["student_id"]), record["student_name"] or "Unknown",
            date.fromisoformat(record["date"]), time_utc, record["status"],
        ])
        details.cell(row, 5).number_format = "hh:mm:ss"

    for sheet in workbook:
        end = f"{get_column_letter(sheet.max_column)}{sheet.max_row}"
        sheet.auto_filter.ref = f"B{HEADER}:{end}"
        sheet.print_area = f"A1:{end}"
    output = BytesIO()
    workbook.save(output)
    return output.getvalue()
