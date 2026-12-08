import { HiChevronLeft, HiChevronRight } from "react-icons/hi";
import IconAction from "./IconAction";

/** Render the current page and accessible previous and next controls for a list. */
export function Pagination({ controls, label }) {
  const { page, pages, setPage } = controls;
  if (pages < 2) return null;
  return (
    <nav className="pagination" aria-label={label + " pages"}>
      <span aria-live="polite">Page {page} of {pages}</span>
      <IconAction label={"Previous " + label + " page"} icon={HiChevronLeft} isDisabled={page === 1} onPress={() => setPage(page - 1)} />
      <IconAction label={"Next " + label + " page"} icon={HiChevronRight} isDisabled={page === pages} onPress={() => setPage(page + 1)} />
    </nav>
  );
}
