import { useEffect, useState } from "react";
import { HiPlay, HiStop } from "react-icons/hi";
import IconAction from "../components/IconAction";
import { ChoicePicker } from "../components/Pickers";
import { FieldSkeleton } from "../components/Skeleton";
import TextField from "../components/TextField";
import { showFailure } from "../lib/alerts";
import TodayAttendance from "../components/LiveDetectionComponents/TodayAttendance";
import { API_URL, apiJSON } from "../lib/api";

/** Select an active class and camera and display its live feed and check-ins. */
export default function LiveDetection() {
  const [source, setSource] = useState("webcam");
  const [ip, setIP] = useState("");
  const [classes, setClasses] = useState([]);
  const [loadingClasses, setLoadingClasses] = useState(true);
  const [classId, setClassId] = useState("");
  const [stream, setStream] = useState(null);
  const [status, setStatus] = useState("Camera off");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    apiJSON("/subjects", { signal: controller.signal }).then((rows) => {
      setClasses(rows);
      setClassId(String(rows[0]?.id ?? ""));
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure.message);
    }).finally(() => {
      if (!controller.signal.aborted) setLoadingClasses(false);
    });
    return () => controller.abort();
  }, []);

  /** Open the configured camera for the currently selected active class. */
  function start() {
    const path = source === "webcam"
      ? "/video_feed_webcam/" + classId
      : "/video_feed_ip/" + encodeURIComponent(ip.trim()) + "/" + classId;
    setStream(API_URL + path);
    setStatus("Connecting…");
  }

  /** Remove the image element to close the stream and reset the camera status. */
  function stop() {
    setStream(null);
    setStatus("Camera off");
  }

  return (
    <section className="app-page">
      <header className="page-heading">
        <h1>Live detection</h1>
        <span className="camera-status" role="status">{status}</span>
      </header>
      {error && <p role="alert" className="message error">{error}</p>}
      <form className="filters" onSubmit={(event) => { event.preventDefault(); start(); }}>
        {loadingClasses ? <FieldSkeleton label="Classes" /> : (
          <ChoicePicker label="Class" value={classId} disabled={Boolean(stream)} placeholder="No active classes"
            onChange={(id) => setClassId(String(id || ""))}
            options={classes.map((item) => ({ id: String(item.id), label: item.name }))} />
        )}
        <ChoicePicker label="Camera" value={source} disabled={Boolean(stream)} onChange={setSource}
          options={[{ id: "webcam", label: "Webcam" }, { id: "ip", label: "IP camera" }]} />
        {source === "ip" && <TextField label="IP address" value={ip} disabled={Boolean(stream)} onChange={(event) => setIP(event.target.value)} required />}
        {stream
          ? <IconAction label="Stop camera" icon={HiStop} onPress={stop} />
          : <IconAction label="Start camera" icon={HiPlay} variant="primary" type="submit" isDisabled={!classId || (source === "ip" && !ip.trim())} />}
      </form>
      <div className="camera-feed" data-live={status === "Connected"}>
        {stream && status !== "Connection failed"
          ? <img src={stream} alt="Live camera feed" onLoad={() => setStatus("Connected")} onError={() => { setStatus("Connection failed"); showFailure("Camera connection failed", "Check the camera and Python service."); }} />
          : <p>{status}</p>}
      </div>
      <TodayAttendance key={classId} subjectId={classId} waiting={loadingClasses} />
    </section>
  );
}
