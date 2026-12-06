import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "./Button";
import "./b2b-ui.css";

export function Modal({
                        title,
                        description,
                        onClose,
                        children,
                        side = false,
                        bottom = false,
                      }: {
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  side?: boolean;
  bottom?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId(),
      descriptionId = useId();

  useLayoutEffect(() => {
    const element = dialog.current!;
    const trigger = document.activeElement;
    element.showModal();
    return () => {
      if (element.open) element.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  return (
      <dialog
          ref={dialog}
          className={side ? "side-panel" : bottom ? "bottom-sheet" : ""}
          aria-labelledby={titleId}
          aria-describedby={description ? descriptionId : undefined}
          onCancel={(event) => {
            event.preventDefault();
            onClose();
          }}
      >
        <div className="modal-heading">
          <div>
            <h2 id={titleId}>{title}</h2>
            {description && <p id={descriptionId}>{description}</p>}
          </div>
          <Button className="icon-button" variant="quiet" aria-label="Đóng" onClick={onClose}>
            <X size={18} />
          </Button>
        </div>
        {children}
      </dialog>
  );
}

export function SidePanel(props: Omit<Parameters<typeof Modal>[0], "side" | "bottom">) {
  return <Modal {...props} side />;
}

export function BottomSheet(props: Omit<Parameters<typeof Modal>[0], "side" | "bottom">) {
  return <Modal {...props} bottom />;
}

export function ConfirmDialog({
                                title,
                                description,
                                onClose,
                                onConfirm,
                                confirmLabel,
                                cancelLabel = "Hủy",
                                danger,
                                busy,
                                children,
                              }: {
  title: string;
  description?: string;
  onClose: () => void;
  onConfirm: () => void;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  children?: ReactNode;
}) {
  return (
      <Modal
          title={title}
          description={description}
          onClose={() => {
            if (!busy) onClose();
          }}
      >
        {children}
        <div className="modal-actions">
          <Button onClick={onClose} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button variant={danger ? "danger" : "primary"} onClick={onConfirm} disabled={busy}>
            {confirmLabel}
          </Button>
        </div>
      </Modal>
  );
}