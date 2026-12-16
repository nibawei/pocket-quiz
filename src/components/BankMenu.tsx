import { createPortal } from "react-dom";
import { PencilIcon, PlayIcon, TrashIcon } from "./Icons";

interface BankMenuProps {
  left: number;
  top: number;
  showResume: boolean;
  onRename: () => void;
  onDelete: () => void;
  onResume: () => void;
  onClose: () => void;
}

export function BankMenu({ left, top, showResume, onRename, onDelete, onResume, onClose }: BankMenuProps) {
  return createPortal(
    <div className="bank-menu" style={{ left, top }}>
      <div
        className="bm-item"
        data-act="rename"
        onClick={(event) => {
          event.stopPropagation();
          onClose();
          onRename();
        }}
      >
        <PencilIcon />
        <span>重命名题库</span>
      </div>
      {showResume && (
        <div
          className="bm-item"
          data-act="resume"
          onClick={(event) => {
            event.stopPropagation();
            onClose();
            onResume();
          }}
        >
          <PlayIcon />
          <span>继续上次练习</span>
        </div>
      )}
      <div
        className="bm-item danger"
        data-act="delete"
        onClick={(event) => {
          event.stopPropagation();
          onClose();
          onDelete();
        }}
      >
        <TrashIcon />
        <span>删除题库</span>
      </div>
    </div>,
    document.body
  );
}
