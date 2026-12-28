import {
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from "@heroui/react";
import type { ReactNode } from "react";

export function ConfirmDialog({
  isOpen,
  title,
  description,
  confirmLabel = "确认",
  cancelLabel = "取消",
  tone = "primary",
  loading = false,
  onConfirm,
  onClose,
  children,
}: {
  isOpen: boolean;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "primary" | "danger" | "warning" | "success";
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open && !loading) onClose();
      }}
      isDismissable={!loading}
      hideCloseButton={loading}
      size="md"
      placement="center"
      backdrop="blur"
      classNames={{
        base: "glass-card border",
        header: "px-6 pb-1 pt-5",
        body: "px-6 py-3",
        footer: "px-6 pb-5 pt-2",
      }}
    >
      <ModalContent>
        {(close) => (
          <>
            <ModalHeader className="text-base font-semibold tracking-tight">{title}</ModalHeader>
            <ModalBody>
              {description ? (
                <div className="text-sm leading-6 text-default-600 dark:text-default-300">{description}</div>
              ) : null}
              {children ? <div className="mt-4">{children}</div> : null}
            </ModalBody>
            <ModalFooter>
              <Button variant="flat" color="default" isDisabled={loading} onPress={close}>
                {cancelLabel}
              </Button>
              <Button color={tone} variant="solid" isLoading={loading} onPress={onConfirm}>
                {loading ? "处理中…" : confirmLabel}
              </Button>
            </ModalFooter>
          </>
        )}
      </ModalContent>
    </Modal>
  );
}
