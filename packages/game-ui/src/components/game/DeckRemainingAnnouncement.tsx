import { useEffect, useRef, useState } from "react";

// アナウンスを出す山札の残り枚数の上限
const ANNOUNCE_MAX_COUNT = 10;
// アナウンスを表示しておく時間（ms）
const ANNOUNCE_DURATION_MS = 1500;

interface DeckRemainingAnnouncementProps {
  deckCount: number;
  // ゲーム中（playingフェーズ）か。配札中に減った分はアナウンスしない
  isPlaying: boolean;
}

/**
 * 山札が引かれて残りが少なくなったとき（1〜10枚）に「残りX枚」を表示する
 * 表示するだけで操作は受け付けない（ゲームの進行には関わらない）
 */
export const DeckRemainingAnnouncement = ({
  deckCount,
  isPlaying,
}: DeckRemainingAnnouncementProps) => {
  // id はアナウンスごとに変える（古い表示のタイマーが新しい表示を消さないようにするため）
  const [announcement, setAnnouncement] = useState<{
    count: number;
    id: number;
  } | null>(null);
  const prevDeckCountRef = useRef(deckCount);
  const nextIdRef = useRef(0);

  useEffect(() => {
    const prev = prevDeckCountRef.current;
    prevDeckCountRef.current = deckCount;
    if (!isPlaying) return;
    if (deckCount >= prev) return;
    if (deckCount < 1 || deckCount > ANNOUNCE_MAX_COUNT) return;
    nextIdRef.current += 1;
    setAnnouncement({ count: deckCount, id: nextIdRef.current });
  }, [deckCount, isPlaying]);

  useEffect(() => {
    if (announcement === null) return;
    const { id } = announcement;
    const timer = setTimeout(
      () => setAnnouncement((current) => (current?.id === id ? null : current)),
      ANNOUNCE_DURATION_MS,
    );
    return () => clearTimeout(timer);
  }, [announcement]);

  // ゲームが終わったら残っている表示を消す
  useEffect(() => {
    if (!isPlaying) setAnnouncement(null);
  }, [isPlaying]);

  if (announcement === null) return null;

  return (
    <div className="pointer-events-none absolute left-[calc(50%-120px)] top-[calc(38%+60px)] z-20 -translate-x-1/2 -translate-y-1/2">
      <div
        className="animate-in fade-in zoom-in-95 whitespace-nowrap rounded-full border-2 border-amber-300 bg-slate-900/90 px-4 py-1 text-base font-bold text-amber-300 shadow-lg duration-200"
        key={announcement.id}
      >
        残り{announcement.count}枚
      </div>
    </div>
  );
};
