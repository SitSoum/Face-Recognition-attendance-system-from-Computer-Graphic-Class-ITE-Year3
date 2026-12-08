import { parseDate } from "@internationalized/date";
import {
  Button, Calendar, CalendarCell, CalendarGrid, DateInput, DatePicker,
  DateSegment, Dialog, Group, Heading, Label, ListBox, ListBoxItem,
  Popover, Select, SelectValue,
} from "react-aria-components";
import { HiCalendar, HiChevronDown, HiChevronLeft, HiChevronRight } from "react-icons/hi";

/** Select a string ID from labeled options with keyboard navigation and typeahead. */
export function ChoicePicker({ label, value, onChange, options, placeholder = "Select…", disabled = false }) {
  return (
    <Select className="picker" selectedKey={value || null} onSelectionChange={onChange} placeholder={placeholder} isDisabled={disabled}>
      <Label>{label}</Label>
      <Button className="picker-control"><SelectValue /><HiChevronDown aria-hidden="true" /></Button>
      <Popover className="picker-popover">
        <ListBox items={options} className="choice-list">
          {(item) => <ListBoxItem id={item.id} textValue={item.label} className="choice-item">{item.label}</ListBoxItem>}
        </ListBox>
      </Popover>
    </Select>
  );
}

/** Show an accessible segmented date input and calendar tied to an ISO date string. */
export function CalendarPicker({ label, value, onChange, minimum, disabled = false }) {
  return (
    <DatePicker
      className="picker" value={value ? parseDate(value) : null}
      onChange={(date) => onChange(date?.toString() || "")}
      minValue={minimum ? parseDate(minimum) : undefined} isDisabled={disabled}
    >
      <Label>{label}</Label>
      <Group className="picker-control date-control">
        <DateInput>{(segment) => <DateSegment segment={segment} />}</DateInput>
        <Button className="calendar-trigger" aria-label={"Open " + label.toLowerCase() + " calendar"}><HiCalendar aria-hidden="true" /></Button>
      </Group>
      <Popover className="picker-popover">
        <Dialog className="calendar-dialog">
          <Calendar aria-label={label}>
            <header>
              <Button slot="previous" className="calendar-trigger"><HiChevronLeft aria-hidden="true" /></Button>
              <Heading />
              <Button slot="next" className="calendar-trigger"><HiChevronRight aria-hidden="true" /></Button>
            </header>
            <CalendarGrid>{(date) => <CalendarCell date={date} />}</CalendarGrid>
          </Calendar>
        </Dialog>
      </Popover>
    </DatePicker>
  );
}
