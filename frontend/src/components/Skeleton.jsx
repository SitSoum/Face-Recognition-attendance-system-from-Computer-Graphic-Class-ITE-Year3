/** Draw one shimmering placeholder block. Screen readers skip it; pair it with a status label. */
export function Skeleton({ width = "100%", height = 14, radius, className = "" }) {
  return <span aria-hidden="true" className={"skeleton " + className} style={{ width, height, borderRadius: radius }} />;
}

/** Announce a loading region once while its placeholder shapes are on screen. */
export function SkeletonGroup({ label, className = "", children }) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** Stand in for a picker or text field while its options or value load. */
export function FieldSkeleton({ label, width = 170 }) {
  return (
    <SkeletonGroup label={"Loading " + label.toLowerCase()} className="field-skeleton">
      <Skeleton width={width} height={44} radius={8} />
    </SkeletonGroup>
  );
}

/** Fill a table body with placeholder rows; each entry of `cells` sets one column's look. */
export function SkeletonTableRows({ label, rows = 5, cells }) {
  return Array.from({ length: rows }, (_, row) => (
    <tr key={row} className="skeleton-row" aria-hidden={row > 0 ? "true" : undefined}>
      {cells.map((cell, column) => (
        <td key={column} className={cell.className}>
          {row === 0 && column === 0 && <span className="sr-only" role="status">{label}</span>}
          {cell.render ? cell.render(row) : <Skeleton width={cell.width?.[row % cell.width.length] ?? cell.width ?? "70%"} />}
        </td>
      ))}
    </tr>
  ));
}

/** Show a column of placeholder list lines with slightly varied widths. */
export function SkeletonList({ label, rows = 4, height = 14, gap = 14, widths = ["72%", "55%", "64%", "48%"], trailing }) {
  return (
    <SkeletonGroup label={label} className="skeleton-list">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="skeleton-line" style={{ paddingBlock: gap / 2 }}>
          <Skeleton width={widths[index % widths.length]} height={height} />
          {trailing && <Skeleton width={trailing} height={height} />}
        </div>
      ))}
    </SkeletonGroup>
  );
}
