import { FINISH_DISPLAY_DURATION, SCORE_PANEL_DELAY } from "@dobon-uno/shared";
import { useAtom, useAtomValue } from "jotai";
import { BookOpen, Eye, LogOut, Settings } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  currentAnimationAtom,
  currentDrawAnimationAtom,
  passEventAtom,
} from "../atoms/animationAtoms";
import { selectedCardIdsAtom } from "../atoms/selectedCardAtom";
import { ActionButtons } from "../components/game/ActionButtons";
import { CountdownOverlay } from "../components/game/CountdownOverlay";
import { DeckRemainingAnnouncement } from "../components/game/DeckRemainingAnnouncement";
import { FieldCard } from "../components/game/FieldCard";
import { MyHand } from "../components/game/MyHand";
import { EmptySeat, PlayerSeat } from "../components/game/PlayerSeat";
import { RuleBook } from "../components/game/RuleBook";
import { ScoreButton } from "../components/game/ScoreButton";
import { ScorePanel } from "../components/game/ScorePanel";
import { SettingsDialog } from "../components/game/SettingsDialog";
import { Table } from "../components/game/Table";
import { TableContainer } from "../components/game/TableContainer";
import { TurnDirectionIndicator } from "../components/game/TurnDirectionIndicator";
import { SinglePlayRecordDialog } from "../components/SinglePlayRecordDialog";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import { useGameRoom } from "../hooks/useGameRoom";
import type { ClientCard } from "../types/connection";

// 選択可能な色（wildは除く）
type SelectableColor = "red" | "blue" | "green" | "yellow";

// 色ボタンの背景色
const colorButtonClasses: Record<SelectableColor, string> = {
  red: "bg-red-500 hover:bg-red-600",
  blue: "bg-blue-500 hover:bg-blue-600",
  green: "bg-green-600 hover:bg-green-700",
  yellow: "bg-yellow-400 hover:bg-yellow-500 text-black",
};

// 色インジケーターの背景色
const colorIndicatorClasses: Record<SelectableColor, string> = {
  red: "bg-red-500 border-red-300",
  blue: "bg-blue-500 border-blue-300",
  green: "bg-green-600 border-green-400",
  yellow: "bg-yellow-400 border-yellow-200",
};

export const GameScreen = () => {
  const {
    players,
    mySeatIndex,
    phase,
    countdown,
    fieldCards,
    lastPlayedCount,
    deckCount,
    drawStackCount,
    currentTurnPlayerId,
    currentColor,
    myHand,
    turnDirection,
    rateMultiplier,
    playCard,
    leaveRoom,
    canChooseColor,
    chooseColor,
    gameHistory,
    latestGameResult,
    isHost,
    startGame,
    playerCount,
    dobonPlayerIds,
    addCpu,
    removeCpu,
    showTotalPoints,
    highlightPlayableCards,
    cpuThinkingTime,
    isSpectator,
    spectatorCount,
    viewpointPlayer,
    setViewpointSessionId,
    isSinglePlay,
  } = useGameRoom();

  // 待機中のホストは席をクリックしてCPUを追加・削除できる（シングルプレイはCPUの人数が固定）
  const canEditCpu = phase === "waiting" && isHost && !isSinglePlay;

  const [showLeaveDialog, setShowLeaveDialog] = useState(false);
  const [showViewpointDialog, setShowViewpointDialog] = useState(false);
  const [showSettingsDialog, setShowSettingsDialog] = useState(false);
  const [showRuleBook, setShowRuleBook] = useState(false);
  const [showScorePanel, setShowScorePanel] = useState(false);
  const [showWinnerLabel, setShowWinnerLabel] = useState(false);
  const [showScoreChanges, setShowScoreChanges] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 3000);
  }, []);

  // ゲーム全体設定の変更を検知してトースト表示
  const prevSettingsRef = useRef({
    showTotalPoints,
    highlightPlayableCards,
    cpuThinkingTime,
  });
  useEffect(() => {
    const prev = prevSettingsRef.current;
    if (prev.showTotalPoints !== showTotalPoints) {
      showToast(
        showTotalPoints
          ? "合計ポイントの表示がONになりました"
          : "合計ポイントの表示がOFFになりました",
      );
    }
    if (prev.highlightPlayableCards !== highlightPlayableCards) {
      showToast(
        highlightPlayableCards
          ? "出せるカードのハイライトがONになりました"
          : "出せるカードのハイライトがOFFになりました",
      );
    }
    if (prev.cpuThinkingTime !== cpuThinkingTime) {
      showToast(`CPUの思考時間が${cpuThinkingTime / 1000}秒になりました`);
    }
    prevSettingsRef.current = {
      showTotalPoints,
      highlightPlayableCards,
      cpuThinkingTime,
    };
  }, [showTotalPoints, highlightPlayableCards, cpuThinkingTime, showToast]);

  // 山札切れでレートが上がったらトースト表示
  const prevRateMultiplierRef = useRef(rateMultiplier);
  useEffect(() => {
    if (rateMultiplier > prevRateMultiplierRef.current) {
      showToast(`レート ${rateMultiplier} 倍に上昇！`);
    }
    prevRateMultiplierRef.current = rateMultiplier;
  }, [rateMultiplier, showToast]);

  // resultフェーズになったら、「上がり！」表示 → 手札公開と全員の得点変動 → スコアパネルの順に切り替える
  // （公開された手札はPlayerSeatがrevealedHandから表示する）
  useEffect(() => {
    if (phase === "result") {
      setShowWinnerLabel(true);
      setShowScoreChanges(false);
      setShowScorePanel(false);

      const labelTimer = setTimeout(() => {
        setShowWinnerLabel(false);
        setShowScoreChanges(true);
      }, FINISH_DISPLAY_DURATION);
      const scoreTimer = setTimeout(() => {
        setShowScoreChanges(false);
        setShowScorePanel(true);
      }, SCORE_PANEL_DELAY);

      return () => {
        clearTimeout(labelTimer);
        clearTimeout(scoreTimer);
      };
    }
  }, [phase]);

  // waitingフェーズになったら自動でスコアパネルを閉じる
  useEffect(() => {
    if (phase === "waiting") {
      setShowScorePanel(false);
      setShowWinnerLabel(false);
      setShowScoreChanges(false);
    }
  }, [phase]);
  const [selectedCardIds, setSelectedCardIds] = useAtom(selectedCardIdsAtom);
  const currentAnimation = useAtomValue(currentAnimationAtom);

  // アニメーション中は前の状態を保持するための参照
  const displayedFieldCardsRef = useRef<{
    cards: ClientCard[];
    lastPlayedCount: number;
  }>({ cards: [], lastPlayedCount: 1 });

  // 表示用の場札を計算（アニメーション中は更新しない）
  const displayedFieldCards = useMemo(() => {
    if (currentAnimation) {
      // アニメーション中は前の状態を維持
      return displayedFieldCardsRef.current;
    }
    // アニメーション完了後に更新
    return { cards: fieldCards, lastPlayedCount };
  }, [currentAnimation, fieldCards, lastPlayedCount]);

  // アニメーションが終わったら表示用の状態を更新
  useEffect(() => {
    if (!currentAnimation) {
      displayedFieldCardsRef.current = { cards: fieldCards, lastPlayedCount };
    }
  }, [currentAnimation, fieldCards, lastPlayedCount]);

  // 選択中の最初のカード情報
  const firstSelectedCard =
    selectedCardIds.length > 0
      ? myHand.find((c) => c.id === selectedCardIds[0])
      : null;

  // force-changeかどうか
  const isForceChange = firstSelectedCard?.value === "force-change";

  // 重ね出し可能なカードの枚数
  const stackableCardCount = firstSelectedCard
    ? isForceChange
      ? myHand.filter((c) => c.value === "force-change").length
      : myHand.filter(
          (c) =>
            c.color === firstSelectedCard.color &&
            c.value === firstSelectedCard.value,
        ).length
    : 0;

  // 決定ボタンで選択したカードを出す
  const handlePlaySelected = () => {
    if (selectedCardIds.length === 0) return;
    playCard(selectedCardIds);
    setSelectedCardIds([]);
  };

  // キャンセル
  const handleCancel = () => {
    setSelectedCardIds([]);
  };

  // UNO表示（残り1枚になったプレイヤー）
  const [unoPlayerIds, setUnoPlayerIds] = useState<Set<string>>(new Set());
  const prevCardCountsRef = useRef<Record<string, number>>({});
  const unoTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );
  useEffect(() => {
    const prevCounts = prevCardCountsRef.current;

    for (const player of players) {
      if (!player) continue;
      const prev = prevCounts[player.sessionId];
      // カード枚数が2以上→1に減った場合（カードを出して1枚になった）
      if (prev !== undefined && prev >= 2 && player.cardCount === 1) {
        const id = player.sessionId;
        setUnoPlayerIds((s) => new Set(s).add(id));

        // 既存タイマーをクリアして新規作成
        const existing = unoTimersRef.current.get(id);
        if (existing) clearTimeout(existing);
        unoTimersRef.current.set(
          id,
          setTimeout(() => {
            setUnoPlayerIds((s) => {
              const next = new Set(s);
              next.delete(id);
              return next;
            });
            unoTimersRef.current.delete(id);
          }, 2000),
        );
      }
      prevCounts[player.sessionId] = player.cardCount;
    }
  }, [players]);

  // パス表示
  const [passPlayerIds, setPassPlayerIds] = useState<Set<string>>(new Set());
  const passTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );
  const passEvent = useAtomValue(passEventAtom);
  const prevPassEventRef = useRef(passEvent);
  useEffect(() => {
    if (passEvent && passEvent !== prevPassEventRef.current) {
      const id = passEvent.playerId;
      setPassPlayerIds((s) => new Set(s).add(id));

      const existing = passTimersRef.current.get(id);
      if (existing) clearTimeout(existing);
      passTimersRef.current.set(
        id,
        setTimeout(() => {
          setPassPlayerIds((s) => {
            const next = new Set(s);
            next.delete(id);
            return next;
          });
          passTimersRef.current.delete(id);
        }, 2000),
      );
    }
    prevPassEventRef.current = passEvent;
  }, [passEvent]);

  // カードを引いた枚数（+N）表示（パス表示と同じく席の上に2秒間表示）
  const [drawCounts, setDrawCounts] = useState<Map<string, number>>(new Map());
  const drawTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );
  const drawAnimation = useAtomValue(currentDrawAnimationAtom);
  useEffect(() => {
    if (!drawAnimation) return;
    const id = drawAnimation.playerId;
    setDrawCounts((m) => new Map(m).set(id, drawAnimation.cardCount));

    const existing = drawTimersRef.current.get(id);
    if (existing) clearTimeout(existing);
    drawTimersRef.current.set(
      id,
      setTimeout(() => {
        setDrawCounts((m) => {
          const next = new Map(m);
          next.delete(id);
          return next;
        });
        drawTimersRef.current.delete(id);
      }, 2000),
    );
  }, [drawAnimation]);

  // 観戦中で視点が未選択（または視点のプレイヤーが退出した）なら視点選択を必須にする
  const isViewpointRequired =
    isSpectator && viewpointPlayer === null && playerCount > 0;

  // 視点を切り替える
  const selectViewpoint = (sessionId: string) => {
    setSelectedCardIds([]);
    setViewpointSessionId(sessionId);
    setShowViewpointDialog(false);
  };

  // 自分（観戦時は視点のプレイヤー）が下中央（position 3）に来るように回転
  const getActualIndex = (displayIndex: number): number => {
    if (mySeatIndex === -1) return displayIndex;
    return (displayIndex + mySeatIndex - 3 + 6) % 6;
  };

  // カットインしたプレイヤーのseatIndex（displayIndex）を計算
  const cutInSeatIndex =
    currentAnimation?.isCutIn === true
      ? mySeatIndex === -1
        ? currentAnimation.seatId - 1
        : (currentAnimation.seatId - 1 - mySeatIndex + 3 + 6) % 6
      : -1;

  return (
    <TableContainer>
      {/* テーブル */}
      <div className="absolute inset-x-0 top-12 mx-auto size-fit">
        <Table />
      </div>

      {/* ターン方向表示 */}
      {(phase === "revealing" || phase === "playing") && (
        <div className="absolute inset-x-0 top-12 mx-auto h-[360px] w-[900px]">
          <TurnDirectionIndicator direction={turnDirection} />
        </div>
      )}

      {/* 退席ボタン・設定ボタン・ルールボタン（プレイヤーの +N や点数の表示より下に重ねるため、プレイヤーシートより先に置く） */}
      <div className="absolute left-4 top-4 flex gap-2">
        <Button
          className="size-[80px] bg-slate-700 text-white hover:bg-slate-600"
          onClick={() => setShowLeaveDialog(true)}
          size="icon"
          variant="ghost"
        >
          <LogOut className="size-6" />
        </Button>
        <Button
          className="size-[80px] bg-slate-700 text-white hover:bg-slate-600"
          onClick={() => setShowSettingsDialog(true)}
          size="icon"
          variant="ghost"
        >
          <Settings className="size-6" />
        </Button>
        {/* シングルプレイはタイトル画面でルールを見るので、ゲーム中は出さない */}
        {!isSinglePlay && (
          <Button
            className="size-[80px] bg-slate-700 text-white hover:bg-slate-600"
            onClick={() => setShowRuleBook(true)}
            size="icon"
            variant="ghost"
          >
            <BookOpen className="size-6" />
          </Button>
        )}
      </div>

      {/* プレイヤーシート */}
      {[0, 1, 2, 3, 4, 5].map((displayIndex) => {
        const actualIndex = getActualIndex(displayIndex);
        const player = players[actualIndex];
        const seatId = actualIndex + 1; // seatIdは1-6
        const isCurrentTurn =
          player !== null && player.sessionId === currentTurnPlayerId;
        // 自分以外のプレイヤーが色を選択中かどうか
        const isOtherPlayerChoosingColor =
          displayIndex !== 3 && player?.canChooseColor === true;
        // resultフェーズで勝者かどうか（上がり表示中のみ）
        const isWinner =
          phase === "result" &&
          showWinnerLabel &&
          latestGameResult?.winnerId === player?.sessionId;
        // ドボンしたプレイヤーかどうか（スコアパネル表示前まで）
        const isDoboner =
          player !== null &&
          dobonPlayerIds.includes(player.sessionId) &&
          !showScorePanel;
        // 手札公開中に表示する、このゲームの得点変動
        const scoreResult =
          phase === "result" && showScoreChanges && player
            ? {
                change: latestGameResult?.scoreChanges[player.sessionId] ?? 0,
              }
            : undefined;

        if (player) {
          // 観戦中はクリックでそのプレイヤーの視点に切り替える
          if (isSpectator) {
            return (
              <button
                className="cursor-pointer bg-transparent border-0 p-0"
                key={`seat-${actualIndex}`}
                onClick={() => selectViewpoint(player.sessionId)}
                title="クリックでこのプレイヤーの視点に切り替え"
                type="button"
              >
                <PlayerSeat
                  displayIndex={displayIndex}
                  drawCount={drawCounts.get(player.sessionId)}
                  finishType={latestGameResult?.finishType}
                  isChoosingColor={isOtherPlayerChoosingColor}
                  isCurrentPlayer={isCurrentTurn}
                  isCutIn={cutInSeatIndex === displayIndex}
                  isDoboner={isDoboner}
                  isPass={passPlayerIds.has(player.sessionId)}
                  isPlaying={phase !== "waiting"}
                  isUno={unoPlayerIds.has(player.sessionId)}
                  isWinner={isWinner}
                  player={player}
                  scoreResult={scoreResult}
                />
              </button>
            );
          }
          // waitingフェーズでCPUプレイヤーの場合、ホストはクリックで削除可能
          if (canEditCpu && player.isCpu) {
            return (
              <button
                className="cursor-pointer bg-transparent border-0 p-0"
                key={`seat-${actualIndex}`}
                onClick={() => removeCpu(player.sessionId)}
                title="クリックでCPUを削除"
                type="button"
              >
                <PlayerSeat
                  displayIndex={displayIndex}
                  drawCount={drawCounts.get(player.sessionId)}
                  finishType={latestGameResult?.finishType}
                  isChoosingColor={isOtherPlayerChoosingColor}
                  isCurrentPlayer={isCurrentTurn}
                  isCutIn={cutInSeatIndex === displayIndex}
                  isDoboner={isDoboner}
                  isPass={passPlayerIds.has(player.sessionId)}
                  isPlaying={phase !== "waiting"}
                  isUno={unoPlayerIds.has(player.sessionId)}
                  isWinner={isWinner}
                  player={player}
                  scoreResult={scoreResult}
                />
              </button>
            );
          }
          return (
            <PlayerSeat
              displayIndex={displayIndex}
              drawCount={drawCounts.get(player.sessionId)}
              finishType={latestGameResult?.finishType}
              isChoosingColor={isOtherPlayerChoosingColor}
              isCurrentPlayer={isCurrentTurn}
              isCutIn={cutInSeatIndex === displayIndex}
              isDoboner={isDoboner}
              isPass={passPlayerIds.has(player.sessionId)}
              isPlaying={phase !== "waiting"}
              isUno={unoPlayerIds.has(player.sessionId)}
              isWinner={isWinner}
              key={`seat-${actualIndex}`}
              player={player}
              scoreResult={scoreResult}
            />
          );
        }

        // 空席の場合、waitingフェーズでホストはクリックでCPU追加可能
        if (canEditCpu) {
          return (
            <button
              className="cursor-pointer bg-transparent border-0 p-0"
              key={`empty-seat-${actualIndex}`}
              onClick={() => addCpu(seatId)}
              title="クリックでCPUを追加"
              type="button"
            >
              <EmptySeat displayIndex={displayIndex} seatIndex={actualIndex} />
            </button>
          );
        }
        // シングルプレイの空席は表示しない
        if (isSinglePlay) return null;
        return (
          <EmptySeat
            displayIndex={displayIndex}
            key={`empty-seat-${actualIndex}`}
            seatIndex={actualIndex}
          />
        );
      })}

      {/* 場のカード（テーブル中央、重ね出し対応） */}
      {(phase === "revealing" || phase === "playing" || phase === "result") &&
        displayedFieldCards.cards.length > 0 &&
        (() => {
          const topCard =
            displayedFieldCards.cards[displayedFieldCards.cards.length - 1];
          const isWildOrDraw4 =
            topCard?.value === "wild" || topCard?.value === "draw4";
          // 誰かが色選択中かどうか（自分または他のプレイヤー）
          const isAnyoneChoosingColor = players.some(
            (p) => p?.canChooseColor === true,
          );
          // ドボン中は色インジケータを非表示
          const isDobonInProgress = dobonPlayerIds.length > 0;
          const showColorIndicator =
            isWildOrDraw4 &&
            currentColor &&
            !isAnyoneChoosingColor &&
            !isDobonInProgress;

          return (
            <div className="absolute left-1/2 top-[38%] z-10 -translate-x-1/2 -translate-y-1/2">
              <div className="relative">
                <div className="flex items-center gap-2">
                  {displayedFieldCards.cards
                    .slice(-displayedFieldCards.lastPlayedCount)
                    .map((card, index) => {
                      // 強制色変えの重ね出し時、最初のカードを強調
                      const isFirstForceChange =
                        index === 0 &&
                        displayedFieldCards.lastPlayedCount > 1 &&
                        card.value === "force-change";
                      return (
                        <FieldCard
                          card={card}
                          isHighlighted={isFirstForceChange}
                          isTopCard={
                            index === displayedFieldCards.lastPlayedCount - 1
                          }
                          key={card.id}
                        />
                      );
                    })}
                </div>
                {/* 選択された色の表示（カードの上） */}
                {showColorIndicator && (
                  <div
                    className={`absolute -top-6 left-1/2 -translate-x-1/2 h-4 w-10 rounded-full border-2 shadow ${colorIndicatorClasses[currentColor as SelectableColor]}`}
                  />
                )}
              </div>
            </div>
          );
        })()}

      {/* 山札の残り枚数（テーブル左寄り、waitingフェーズでは非表示） */}
      {phase !== "waiting" && (
        <div className="absolute left-[calc(50%-120px)] top-[38%] z-10 -translate-x-1/2 -translate-y-1/2">
          <div className="flex size-16 items-center justify-center rounded-full bg-slate-700 border-2 border-slate-500 shadow-lg">
            <span className="font-bold text-white text-xl">{deckCount}</span>
          </div>
        </div>
      )}

      {/* 山札の残りが少なくなったときのアナウンス（表示のみ） */}
      <DeckRemainingAnnouncement
        deckCount={deckCount}
        isPlaying={phase === "playing"}
      />

      {/* レート倍率（山札の上。山札切れが続いて2倍以上になっているときだけ表示） */}
      {rateMultiplier > 1 && (
        <div className="absolute left-[calc(50%-120px)] top-[calc(38%-64px)] z-10 -translate-x-1/2 -translate-y-1/2">
          <div className="whitespace-nowrap rounded-full border-2 border-amber-300 bg-amber-500 px-3 py-0.5 text-sm font-bold text-black shadow-lg">
            レート x{rateMultiplier}
          </div>
        </div>
      )}

      {/* 流局表示（山札切れでゲームが終了したとき） */}
      {phase === "result" &&
        showWinnerLabel &&
        latestGameResult?.finishType === "deckOut" && (
          <div className="absolute left-1/2 top-[38%] z-30 -translate-x-1/2 -translate-y-1/2">
            <div className="rounded-xl border-2 border-slate-400 bg-slate-800/90 px-10 py-4 text-4xl font-bold text-white shadow-2xl">
              流局
            </div>
          </div>
        )}

      {/* ドロースタック表示（テーブル右寄り、waitingフェーズでは非表示） */}
      {phase !== "waiting" && drawStackCount > 0 && (
        <div className="absolute left-[calc(50%+120px)] top-[38%] z-10 -translate-x-1/2 -translate-y-1/2">
          <div className="flex size-16 items-center justify-center rounded-full bg-red-600 border-2 border-red-400 shadow-lg">
            <span className="font-bold text-white text-xl">
              +{drawStackCount}
            </span>
          </div>
        </div>
      )}

      {/* カウントダウン表示 */}
      {phase === "countdown" && countdown > 0 && (
        <CountdownOverlay count={countdown} />
      )}

      {/* 自分の手札（観戦時は視点のプレイヤーの手札） */}
      {phase !== "waiting" && !isViewpointRequired && (
        <MyHand disabled={phase !== "playing"} />
      )}

      {/* 重ね出し選択UI（プレイヤーシートの右側） */}
      {phase === "playing" && firstSelectedCard && stackableCardCount >= 2 && (
        <div className="absolute top-91 left-[calc(50%+100px)]">
          <div className="absolute -top-12 left-0 text-white text-sm font-medium whitespace-nowrap">
            <div>重ねだしするカードを選択して、決定ボタンを押してください</div>
            {isForceChange && (
              <div className="text-yellow-300">
                最初に選んだカードの色が適用されます
              </div>
            )}
          </div>
          <div className="flex gap-1">
            <Button
              className="size-[80px] bg-blue-600 text-white hover:bg-blue-700"
              onClick={handlePlaySelected}
              variant="ghost"
            >
              <span className="text-lg font-bold">決定</span>
            </Button>
            <Button
              className="size-[80px] bg-gray-500/80 text-white hover:bg-gray-600"
              onClick={handleCancel}
              variant="ghost"
            >
              <span className="text-sm font-bold">キャンセル</span>
            </Button>
          </div>
        </div>
      )}

      {/* 色選択ボタン（プレイヤーシートの右側に横1列） */}
      {phase === "playing" && canChooseColor && (
        <div className="absolute top-91 left-[calc(50%+120px)]">
          <div className="absolute -top-8 left-0 text-white text-sm font-medium whitespace-nowrap">
            色を選択してください。
          </div>
          <div className="flex gap-1">
            {(["red", "blue", "green", "yellow"] as SelectableColor[]).map(
              (color) => (
                <Button
                  className={`size-[80px] ${colorButtonClasses[color]}`}
                  key={color}
                  onClick={() => chooseColor(color)}
                  variant="ghost"
                />
              ),
            )}
          </div>
        </div>
      )}

      {/* アクションボタン */}
      {phase === "playing" && <ActionButtons />}

      {/* waitingフェーズ用UI */}
      {phase === "waiting" && (
        <>
          {/* CPU追加の説明（下中央、ホストのみ表示） */}
          {canEditCpu && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 text-center text-sm text-slate-400">
              <p>空席のエリアをクリックするとCPUを追加できます。</p>
              <p>もう一度クリックすると削除できます。</p>
            </div>
          )}
          {/* ホストにはゲーム開始ボタン */}
          {isHost && (
            <div className="absolute bottom-4 right-4 flex items-center gap-4">
              <span
                className={
                  playerCount >= 3
                    ? "text-sm text-green-400"
                    : "text-sm text-slate-400"
                }
              >
                {playerCount >= 3
                  ? "ゲームを開始できます！"
                  : `あと${3 - playerCount}人の参加が必要です。`}
              </span>
              <Button
                className="h-20 px-8 text-lg bg-blue-600 hover:bg-blue-500 border-0 font-bold text-white shadow-lg transition-all hover:scale-[1.02] disabled:opacity-50 disabled:hover:scale-100"
                disabled={playerCount < 3}
                onClick={startGame}
              >
                ゲーム開始
              </Button>
            </div>
          )}
          {/* 観戦者には観戦中メッセージ */}
          {isSpectator && (
            <div className="absolute bottom-4 right-4">
              <span className="text-sm text-slate-400">
                観戦中です。次のゲームの開始をお待ちください
              </span>
            </div>
          )}
          {/* 非ホストには待機メッセージ */}
          {!isHost && !isSpectator && (
            <div className="absolute bottom-4 right-4">
              <span className="text-sm text-slate-400">
                ホストがゲームを開始するのをお待ちください
              </span>
            </div>
          )}
        </>
      )}

      {/* スコアボタン */}
      <ScoreButton onClick={() => setShowScorePanel(true)} />

      {/* 観戦中の表示と視点切り替え（スコアボタンの左） */}
      {isSpectator && (
        <div className="absolute right-[104px] top-4 flex h-[80px] items-center gap-3 rounded-md bg-slate-800/90 px-4 border border-slate-600">
          <Eye className="size-5 text-amber-400" />
          <div className="flex flex-col">
            <span className="text-xs text-amber-400 font-bold">観戦中</span>
            <span className="text-sm text-white">
              {viewpointPlayer
                ? `${viewpointPlayer.name} さんの視点`
                : "視点を選択してください"}
            </span>
          </div>
          <Button
            className="h-12 px-4 bg-slate-600 text-white hover:bg-slate-500"
            onClick={() => setShowViewpointDialog(true)}
            variant="ghost"
          >
            視点を切替
          </Button>
        </div>
      )}

      {/* 観戦者の人数（プレイヤー向け） */}
      {!isSpectator && spectatorCount > 0 && (
        <div className="absolute right-[104px] top-4 flex h-[80px] items-center gap-2 rounded-md bg-slate-800/70 px-4 text-sm text-slate-300">
          <Eye className="size-4" />
          <span>観戦 {spectatorCount}人</span>
        </div>
      )}

      {/* 視点選択ダイアログ（観戦時） */}
      <Dialog
        onOpenChange={(open) => {
          // 視点が未選択の間は閉じられない
          if (!isViewpointRequired) setShowViewpointDialog(open);
        }}
        open={isViewpointRequired || showViewpointDialog}
      >
        <DialogContent className="w-[480px] p-9">
          <DialogHeader>
            <DialogTitle className="text-2xl font-semibold text-white">
              誰の視点で観戦しますか？
            </DialogTitle>
            <DialogDescription className="mt-3 text-base text-slate-300">
              選んだプレイヤーの手札と席配置で表示します。席をクリックしても切り替えられます。
            </DialogDescription>
          </DialogHeader>
          <div className="mt-6 grid grid-cols-2 gap-3">
            {players
              .filter((p) => p !== null)
              .map((p) => (
                <Button
                  className={
                    p.sessionId === viewpointPlayer?.sessionId
                      ? "h-16 text-lg font-semibold bg-amber-600 text-white hover:bg-amber-500"
                      : "h-16 text-lg font-semibold bg-slate-600 text-white hover:bg-slate-500"
                  }
                  key={p.sessionId}
                  onClick={() => selectViewpoint(p.sessionId)}
                >
                  <span className="truncate">
                    {p.name}
                    {p.isCpu ? "（CPU）" : ""}
                  </span>
                </Button>
              ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* 退席確認ダイアログ */}
      <Dialog onOpenChange={setShowLeaveDialog} open={showLeaveDialog}>
        <DialogContent className="w-[480px] p-9">
          <DialogHeader>
            <DialogTitle className="text-2xl font-semibold text-white">
              退席確認
            </DialogTitle>
            <DialogDescription className="mt-3 text-base text-slate-300">
              {isSpectator ? "観戦をやめますか？" : "ゲームから退席しますか？"}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-8 grid grid-cols-2 gap-4">
            <Button
              className="h-20 text-2xl font-semibold border-slate-500 bg-gray-600 text-slate-200 hover:bg-gray-500"
              onClick={() => setShowLeaveDialog(false)}
              variant="outline"
            >
              キャンセル
            </Button>
            <Button
              className="h-20 text-2xl font-semibold bg-blue-600 text-white hover:bg-blue-500"
              onClick={() => {
                leaveRoom();
                setShowLeaveDialog(false);
              }}
            >
              OK
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 設定ダイアログ */}
      <SettingsDialog
        onOpenChange={setShowSettingsDialog}
        open={showSettingsDialog}
      />

      {/* 設定変更トースト */}
      {toastMessage && (
        <div className="absolute top-6 left-1/2 z-50 -translate-x-1/2 animate-in fade-in slide-in-from-top-2 duration-300">
          <div className="rounded-lg bg-slate-800/90 px-6 py-3 text-sm font-medium text-white shadow-lg backdrop-blur-sm border border-slate-600">
            {toastMessage}
          </div>
        </div>
      )}

      {/* スコアパネル（シングルプレイはこれまでの通算成績を表示する） */}
      {isSinglePlay ? (
        <SinglePlayRecordDialog
          onOpenChange={setShowScorePanel}
          open={showScorePanel}
        />
      ) : (
        <ScorePanel
          gameHistory={gameHistory}
          isOpen={showScorePanel}
          onClose={() => setShowScorePanel(false)}
          players={players}
        />
      )}

      {/* ルール（シングルプレイはタイトル画面で見る） */}
      {!isSinglePlay && (
        <Dialog onOpenChange={setShowRuleBook} open={showRuleBook}>
          <DialogContent className="max-w-[480px] h-[520px] p-0 overflow-hidden">
            <RuleBook />
          </DialogContent>
        </Dialog>
      )}
    </TableContainer>
  );
};
