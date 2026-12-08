/** Load SweetAlert only when an action first needs a dialog. */
async function alertLibrary() { return (await import("sweetalert2")).default; }

/** Match SweetAlert's popup theme to the attendance shell. */
function themeOptions() {
  const dark = document.querySelector(".app-shell")?.dataset.theme === "dark";
  return {
    customClass: { popup: dark ? "attendance-alert dark" : "attendance-alert" },
    confirmButtonColor: "#c4f32a",
    cancelButtonColor: dark ? "#343834" : "#535850",
  };
}

/** Ask the user to confirm a named action and return whether they accepted. */
export async function confirmAction(title, text, label) {
  const result = await (await alertLibrary()).fire({
    ...themeOptions(), title, text, confirmButtonText: label,
    showCancelButton: true, focusCancel: true,
  });
  return result.isConfirmed;
}

/** Show a completed action result and resolve when the user dismisses it. */
export async function showSuccess(title) {
  return (await alertLibrary()).fire({ ...themeOptions(), icon: "success", title, confirmButtonText: "Done" });
}

/** Explain an action failure and resolve when the user dismisses it. */
export async function showFailure(title, error) {
  return (await alertLibrary()).fire({
    ...themeOptions(), icon: "error", title,
    text: error instanceof Error ? error.message : String(error),
    confirmButtonText: "Close",
  });
}
