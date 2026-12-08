import { HiPencil, HiTrash } from "react-icons/hi";
import IconAction from "../IconAction";
import RowDetails from "../RowDetails";

/** Show the students' roster links and photos. Secondary fields collapse on tablets. */
export function StudentTable({ students, loading, openEditForm, onDelete }) {
  return (
    <div className="table-frame">
      <table className="data-table student-table">
        <thead>
          <tr><th scope="col">Name</th><th scope="col" className="wide-cell">Classes</th><th scope="col" className="wide-cell">Images</th><th scope="col">Actions</th></tr>
        </thead>
        <tbody>
          {students.map((student) => {
            const classes = student.subjects?.map((subject) => subject.name).join(", ") || "—";
            const images = student.images || [];
            return (
              <tr key={student.id}>
                <td>
                  <strong>{student.name}</strong>
                  <RowDetails label={student.name}>
                    <div>Classes: {classes}</div>
                    <StudentImages images={images} />
                  </RowDetails>
                </td>
                <td className="wide-cell">{classes}</td>
                <td className="wide-cell"><StudentImages images={images} /></td>
                <td>
                  <div className="table-actions">
                    <IconAction label={"Edit " + student.name} icon={HiPencil} onPress={() => openEditForm(student)} />
                    <IconAction label={"Archive " + student.name} icon={HiTrash} variant="danger" onPress={() => onDelete(student)} />
                  </div>
                </td>
              </tr>
            );
          })}
          {(loading || students.length === 0) && <tr><td colSpan={4}>{loading ? "Loading students…" : "No students found."}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/** Render up to three roster photo thumbnails from the supplied image records. */
function StudentImages({ images }) {
  if (!images.length) return <span className="muted">No images</span>;
  return (
    <div className="student-images">
      {images.slice(0, 3).map((image, index) => (
        <img key={image.id || index} src={image.image_url || image} loading="lazy" alt={"Student photo " + (index + 1)} />
      ))}
      {images.length > 3 && <span>+{images.length - 3}</span>}
    </div>
  );
}
