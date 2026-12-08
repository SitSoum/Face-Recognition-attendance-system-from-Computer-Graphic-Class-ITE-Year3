import { HiChevronRight } from "react-icons/hi";
import { SkeletonList } from "../Skeleton";

/** List students as full-width rows; each row opens the student's details in the side drawer. */
export function StudentList({ students, loading, openId, onOpen }) {
  if (loading) {
    return <SkeletonList label="Loading students" rows={5} height={15} gap={26} widths={["46%", "38%", "52%", "34%", "42%"]} trailing={28} />;
  }
  if (!students.length) return <p className="mt-3 text-sm muted">No students found.</p>;
  return (
    <ul className="directory-list">
      {students.map((student) => {
        const classes = student.subjects?.map((subject) => subject.name).join(", ");
        const photos = student.images?.length || 0;
        return (
          <li key={student.id}>
            <button className="directory-item student-row" aria-haspopup="dialog" aria-label={"Open " + student.name}
              data-open={openId === student.id ? "" : undefined} onClick={() => onOpen(student.id)}>
              <StudentAvatar student={student} />
              <span className="student-row-text">
                <span className="student-row-name">{student.name}{student.student_code && <span className="id-tag">{student.student_code}</span>}</span>
                <span className="student-row-meta">{classes || "No classes"}</span>
              </span>
              <span className="student-row-count">{photos === 1 ? "1 photo" : photos + " photos"}</span>
              <span className="directory-open" aria-hidden="true"><HiChevronRight /></span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Show the student's first photo, or their initials when they have none. */
export function StudentAvatar({ student, size = "" }) {
  const photo = student.images?.[0];
  const initials = student.name.split(/[\s_]+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  return (
    <span className={"student-avatar " + size} aria-hidden="true">
      {photo ? <img src={photo.image_url || photo} alt="" loading="lazy" /> : initials}
    </span>
  );
}
