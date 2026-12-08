import { Button, Tooltip, TooltipTrigger } from "react-aria-components";

/** A small "!" button that explains a setting on hover, focus or tap. */
export default function InfoTip({ label, children }) {
  return (
    <TooltipTrigger delay={150} closeDelay={100}>
      <Button className="info-tip" aria-label={label}>!</Button>
      <Tooltip className="action-tooltip info-tooltip" placement="top">{children}</Tooltip>
    </TooltipTrigger>
  );
}
