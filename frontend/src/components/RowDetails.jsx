import { Button, Disclosure, DisclosurePanel } from "react-aria-components";
import { HiChevronDown } from "react-icons/hi";

/** Present secondary row fields in an accessible disclosure at compact widths. */
export default function RowDetails({ label, children }) {
  return (
    <Disclosure className="row-details">
      <div>
        <Button slot="trigger" className="detail-trigger" aria-label={"Details for " + label}>
          Details <HiChevronDown aria-hidden="true" />
        </Button>
      </div>
      <DisclosurePanel className="detail-panel">{children}</DisclosurePanel>
    </Disclosure>
  );
}
