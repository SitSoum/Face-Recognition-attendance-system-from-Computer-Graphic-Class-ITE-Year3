import { useState } from "react";

/** Return a bounded page of items and controls that reset when the list key changes. */
export function usePagination(items, key, pageSize = 10) {
  const [state, setState] = useState({ key, page: 1 });
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const page = state.key === key ? Math.min(state.page, pages) : 1;
  const start = (page - 1) * pageSize;
  return {
    rows: items.slice(start, start + pageSize),
    page,
    pages,
    setPage: (page) => setState({ key, page }),
  };
}
