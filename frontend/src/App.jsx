import { Navigate, Route, Routes } from "react-router-dom";
import { lazy, Suspense, useState } from "react";
import { flushSync } from "react-dom";
import Navbar from "./components/NavBar.jsx";
const StudentCRUD = lazy(() => import("./pages/StudentCRUD.jsx"));
const LiveDetection = lazy(() => import("./pages/LiveDetection.jsx"));
const AttendancePage = lazy(() => import("./pages/AttendancePage.jsx"));
const SubjectCRUD = lazy(() => import("./pages/SubjectCRUD.jsx"));

/** Render the routed app and persist the selected light or dark mode locally. */
export default function App() {
  const [dark, setDark] = useState(() => {
    const stored = localStorage.getItem("attendance-theme");
    return stored ? stored === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  });

  /** Persist a theme choice and reveal it from the supplied switch position. */
  function toggleTheme(selected, anchor) {
    const apply = () => {
      localStorage.setItem("attendance-theme", selected ? "dark" : "light");
      setDark(selected);
    };
    if (!anchor || !document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      apply();
      return;
    }
    const bounds = anchor.getBoundingClientRect();
    const x = bounds.left + bounds.width / 2;
    const y = bounds.top + bounds.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const transition = document.startViewTransition(() => flushSync(apply));
    transition.ready.then(() => {
      document.documentElement.animate(
        { clipPath: ["circle(0px at " + x + "px " + y + "px)", "circle(" + radius + "px at " + x + "px " + y + "px)"] },
        { duration: 340, easing: "cubic-bezier(.2,.7,.2,1)", pseudoElement: "::view-transition-new(root)" },
      );
    }).catch(() => { /* A newer theme transition can replace this one. */ });
  }


  return (
    <div className="app-shell" data-theme={dark ? "dark" : "light"}>
      <Navbar dark={dark} onToggleTheme={toggleTheme} />
      <main className="app-main">
        <Suspense fallback={<p className="app-page muted" role="status">Loading page…</p>}>
        <Routes>
          <Route path="/classes" element={<SubjectCRUD />} />
          <Route path="/students" element={<StudentCRUD />} />
          <Route path="/live" element={<LiveDetection />} />
          <Route path="/attendance" element={<AttendancePage />} />
          <Route path="*" element={<Navigate to="/classes" replace />} />
        </Routes>
        </Suspense>
      </main>
    </div>
  );
}
