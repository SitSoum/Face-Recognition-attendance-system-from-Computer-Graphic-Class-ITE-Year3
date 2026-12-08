import { Button, Tooltip, TooltipTrigger } from "react-aria-components";
import { createElement } from "react";
import { Link } from "react-router-dom";

/** Render a keyboard-accessible icon button and show its label on hover or focus. */
export default function IconAction({ label, icon, onPress, isDisabled = false, type = "button", variant = "" }) {
  return (
    <TooltipTrigger delay={300}>
      <Button type={type} className={"control icon-action " + variant} aria-label={label} onPress={onPress} isDisabled={isDisabled}>
        {createElement(icon, { "aria-hidden": true })}
      </Button>
      <Tooltip className="action-tooltip">{label}</Tooltip>
    </TooltipTrigger>
  );
}

/** Render an internal navigation icon with an accessible name and a browser tooltip. */
export function IconLink({ label, icon, to }) {
  return (
    <Link className="control icon-action" to={to} aria-label={label} title={label}>
      {createElement(icon, { "aria-hidden": true })}
    </Link>
  );
}
