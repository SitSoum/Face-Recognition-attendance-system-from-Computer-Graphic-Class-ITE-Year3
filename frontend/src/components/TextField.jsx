import { useId } from "react";

// These input types always draw their own content (for example --:--), so the label stays raised.
const RAISED_TYPES = new Set(["time", "date", "datetime-local", "month", "week"]);

/** Render an input whose label sits inside the box and floats onto the border on focus or when filled. */
export default function TextField({ label, className = "", id, type = "text", ...props }) {
  const generated = useId();
  const inputId = id || generated;
  const raised = RAISED_TYPES.has(type) ? " is-raised" : "";
  return (
    <div className={"float-field" + raised + (className ? " " + className : "")}>
      <input id={inputId} type={type} placeholder=" " {...props} />
      <label htmlFor={inputId}>{label}</label>
    </div>
  );
}
