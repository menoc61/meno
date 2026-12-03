import { useLayoutEffect, useRef, ViewTransition, type ReactNode } from 'react';

type Props = {
  children: ReactNode;
  close: () => void;
  label?: string;
  labelledBy?: string;
  className?: string;
  busy?: boolean;
};

export default function StudioDialog({ children, close, label, labelledBy, className, busy }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return (
    <ViewTransition exit="studio-dialog-exit" default="none">
      <dialog ref={ref} className="modal-backdrop studio-dialog" aria-label={label}
        aria-labelledby={labelledBy} onCancel={event => {
          event.preventDefault();
          if (!busy) close();
        }} onClick={event => {
          if (event.target === event.currentTarget && !busy) close();
        }}>
        <div className={className ? `modal ${className}` : 'modal'}>{children}</div>
      </dialog>
    </ViewTransition>
  );
}
