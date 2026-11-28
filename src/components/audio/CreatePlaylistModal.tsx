import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MusicNotesPlus, X } from '@phosphor-icons/react';
import { usePlayerStore } from '../../store/usePlayerStore';

export const CreatePlaylistModal: React.FC = () => {
  const isOpen = usePlayerStore((s) => s.isCreatePlaylistModalOpen);
  const editingPlaylist = usePlayerStore((s) => s.editingPlaylist);
  const close = usePlayerStore((s) => s.closeCreatePlaylistModal);
  const createPlaylist = usePlayerStore((s) => s.createPlaylist);
  const updatePlaylist = usePlayerStore((s) => s.updatePlaylist);
  const openPlaylist = usePlayerStore((s) => s.openPlaylist);
  const t = usePlayerStore((s) => s.t());

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (isOpen) {
      setName(editingPlaylist?.name ?? '');
      setDescription(editingPlaylist?.description ?? '');
    }
  }, [isOpen, editingPlaylist]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    if (editingPlaylist) {
      await updatePlaylist(editingPlaylist.id, {
        name: name.trim(),
        description: description.trim(),
      });
    } else {
      const created = await createPlaylist(name.trim(), description.trim());
      if (created) openPlaylist(created.id);
    }
    close();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={close}
          style={{ backgroundColor: 'var(--lg-modal-scrim)' }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.25, ease: [0.22, 1.15, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="liquid-dock glass-sheen w-full max-w-md rounded-[26px] p-6"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div
                  className="flex h-9 w-9 items-center justify-center rounded-xl"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <MusicNotesPlus size={19} weight="bold" />
                </div>
                <h3 className="text-[16px] font-bold text-[var(--lg-text)]">
                  {editingPlaylist ? t.playlist.editTitle : t.playlist.createTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={close}
                className="liquid-capsule flex h-8 w-8 items-center justify-center rounded-full text-[var(--lg-text)]"
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-3.5">
              <div>
                <input
                  type="text"
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t.playlist.namePlaceholder}
                  className="liquid-input w-full rounded-xl px-4 py-2.5 text-[14px] outline-none"
                />
              </div>

              <div>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t.playlist.descPlaceholder}
                  className="liquid-input w-full resize-none rounded-xl px-4 py-2.5 text-[13px] outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={close}
                  className="liquid-capsule rounded-full px-4 py-2 text-[13px] font-medium text-[var(--lg-text-2)]"
                >
                  {t.playlist.cancelBtn}
                </button>
                <button
                  type="submit"
                  disabled={!name.trim()}
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-contrast)',
                  }}
                  className="rounded-full px-5 py-2 text-[13px] font-bold transition-transform active:scale-95 disabled:opacity-40"
                >
                  {editingPlaylist ? t.playlist.saveBtn : t.playlist.createBtn}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
