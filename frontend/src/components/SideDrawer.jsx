import { Dialog, Modal, ModalOverlay } from "react-aria-components";

/**
 * Slide a details panel in from the right over a dark see-through cover.
 * Esc, the cover and the panel's own close button all call `onClose`; `locked` keeps it open while work is saving.
 */
export default function SideDrawer({ isOpen, onClose, locked = false, children }) {
  return (
    <ModalOverlay className="drawer-overlay" isDismissable={!locked} isKeyboardDismissDisabled={locked} isOpen={isOpen}
      onOpenChange={(open) => { if (!open) onClose(); }}>
      <Modal className="drawer">
        <Dialog className="drawer-dialog">{children}</Dialog>
      </Modal>
    </ModalOverlay>
  );
}
