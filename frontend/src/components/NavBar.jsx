import { NavLink } from "react-router-dom";
import { createElement, useRef } from "react";
import { Switch } from "react-aria-components";
import { HiCalendar, HiMoon, HiSun, HiUserGroup, HiVideoCamera, HiViewGrid } from "react-icons/hi";

const links = [
  ["/classes", "Classes", HiViewGrid],
  ["/students", "Students", HiUserGroup],
  ["/live", "Live detection", HiVideoCamera],
  ["/attendance", "Attendance", HiCalendar],
];

/** Render the app navigation with the supplied theme and theme-toggle callback. */
export default function Navbar({ dark, onToggleTheme }) {
  const themeSwitch = useRef(null);
  return (
    <aside className="app-nav">
      <NavLink to="/" className="app-brand">
        <img className="brand-mark" src="/attendance-icon.svg" alt="" width="36" height="36" />
        Attendance
      </NavLink>
      <nav aria-label="Main navigation">
        {links.map(([path, label, Icon]) => (
          <NavLink key={path} to={path} end>
            {createElement(Icon, { "aria-hidden": true })}<span>{label}</span>
          </NavLink>
        ))}
      </nav>
      <Switch className="theme-switch" isSelected={dark} ref={themeSwitch} onChange={(selected) => onToggleTheme(selected, themeSwitch.current)} aria-label="Dark mode">
        <span className="theme-icon" key={dark ? "moon" : "sun"} aria-hidden="true">{dark ? <HiMoon /> : <HiSun />}</span>
        <span className="switch-track" aria-hidden="true"><span /></span>
      </Switch>
    </aside>
  );
}
