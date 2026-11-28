import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from '@phosphor-icons/react';
import { usePlayerStore } from '../../store/usePlayerStore';
import { QueueEditorList } from '../audio/QueueEditorList';

export const QueueDrawer: React.FC = () => {
  const isOpen = usePlayerStore((s) => s.isQueueOpen);
  const setQueueOpen = usePlayerStore((s) => s.setQueueOpen);
  const t = usePlayerStore((s) => s.t());

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setQueueOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, setQueueOpen]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.aside
          initial={{ opacity: 0, x: 320 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 320 }}
          transition={{ duration: 0.34, ease: [0.22, 1.15, 0.36, 1] }}
          className="liquid-dock glass-sheen fixed bottom-[106px] right-4 top-16 z-20 flex w-[354px] flex-col overflow-hidden rounded-[26px]"
        >
          <div
            className="flex items-center justify-between border-b px-5 py-4"
            style={{ borderColor: 'var(--lg-border-soft)' }}
          >
            <h3 className="text-[15px] font-bold text-[var(--lg-text)]">{t.queue.title}</h3>
            <button
              type="button"
              onClick={() => setQueueOpen(false)}
              className="liquid-capsule flex h-7 w-7 items-center justify-center rounded-full text-[var(--lg-text-2)]"
            >
              <X size={14} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            <QueueEditorList />
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
