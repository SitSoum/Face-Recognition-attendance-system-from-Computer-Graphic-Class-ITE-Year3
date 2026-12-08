import { formatter, offsetLabel, placeName } from "../lib/time";

/** Show an instant as the camera location's clock, with its UTC offset beside it and the UTC time on hover. */
export function LocalTime({ value, zone, withDate = false, seconds = true }) {
  if (!value) return <span className="muted">—</span>;
  const at = new Date(value);
  const style = { hour: "2-digit", minute: "2-digit", ...(seconds ? { second: "2-digit" } : {}), hourCycle: "h23" };
  const local = formatter(zone, withDate ? { ...style, day: "numeric", month: "short" } : style).format(at);
  const utc = formatter("UTC", { ...style, day: "numeric", month: "short" }).format(at);
  return (
    <time className="local-time" dateTime={at.toISOString()} title={utc + " UTC · " + placeName(zone) + " time"}>
      <span className="local-clock">{local}</span>
      <span className="tz-badge">{offsetLabel(zone, at)}</span>
    </time>
  );
}

/** A small "Phnom Penh · UTC+7" label for headings. */
export function ZoneLabel({ zone }) {
  return (
    <span className="zone-label" title={zone}>
      <span>{placeName(zone)} time</span>
      <span className="tz-badge">{offsetLabel(zone)}</span>
    </span>
  );
}
