import { Button } from "react-aria-components";
import { HiX } from "react-icons/hi";

/** Show a compact label with an optional small remove button (its hit area is larger than it looks). */
export default function Chip({ children, removeLabel, onRemove, isDisabled = false }) {
  return (
    <span className="chip">
      <span className="chip-text">{children}</span>
      {onRemove && (
        <Button className="chip-remove" aria-label={removeLabel} isDisabled={isDisabled} onPress={onRemove}>
          <HiX aria-hidden="true" />
        </Button>
      )}
    </span>
  );
}
