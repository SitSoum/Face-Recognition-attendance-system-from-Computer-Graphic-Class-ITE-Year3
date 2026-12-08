import { useEffect, useState } from "react";
import { apiJSON } from "./api";

/** Where the cameras are when a class has no schedule saved yet (the schedule form's default too). */
export const DEFAULT_ZONE = "Asia/Phnom_Penh";

const zoneRequests = new Map();

/** Load a class's time zone once per page visit; classes without a schedule use the default. */
function loadZone(subjectId) {
  if (!zoneRequests.has(subjectId)) {
    zoneRequests.set(subjectId, apiJSON("/subjects/" + subjectId + "/schedule")
      .then((result) => result.schedule?.time_zone || DEFAULT_ZONE)
      .catch(() => { zoneRequests.delete(subjectId); return DEFAULT_ZONE; }));
  }
  return zoneRequests.get(subjectId);
}

/** Forget a class's cached zone after its schedule is saved. */
export function forgetZone(subjectId) {
  zoneRequests.delete(String(subjectId));
  zoneRequests.delete(Number(subjectId));
}

/** Return the time zone of the class's camera location. */
export function useClassZone(subjectId) {
  const [zone, setZone] = useState({ id: null, value: DEFAULT_ZONE });
  useEffect(() => {
    if (!subjectId) return;
    let live = true;
    loadZone(subjectId).then((value) => { if (live) setZone({ id: subjectId, value }); });
    return () => { live = false; };
  }, [subjectId]);
  return zone.id === subjectId ? zone.value : DEFAULT_ZONE;
}

const formatters = new Map();
/** Reuse one formatter per zone and style; building them is slow. */
export function formatter(zone, options) {
  const key = zone + JSON.stringify(options);
  if (!formatters.has(key)) {
    try {
      formatters.set(key, new Intl.DateTimeFormat("en-GB", { ...options, timeZone: zone }));
    } catch {
      formatters.set(key, new Intl.DateTimeFormat("en-GB", { ...options, timeZone: DEFAULT_ZONE }));
    }
  }
  return formatters.get(key);
}

/** "UTC+7", "UTC+5:30" or "UTC" for the zone at the given moment (daylight saving included). */
export function offsetLabel(zone, at = new Date()) {
  const part = formatter(zone, { timeZoneName: "shortOffset" }).formatToParts(at).find((item) => item.type === "timeZoneName");
  const offset = part?.value.replace("GMT", "") || "";
  return "UTC" + offset;
}

/** "Asia/Phnom_Penh" → "Phnom Penh". */
export const placeName = (zone) => zone.split("/").pop().replaceAll("_", " ");

