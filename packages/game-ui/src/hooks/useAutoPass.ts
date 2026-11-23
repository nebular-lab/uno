import { useEffect, useRef } from "react";
import { useGameRoom } from "./useGameRoom";

// パスするしかなくなってから自動でパスするまでの待ち時間（ms）
const AUTO_PASS_DELAY_MS = 1000;

/**
 * 山札から引いた後、出せるカードもドボンもなくパスするしかない場合に、
 * 少し待ってから自動でパスを送る
 */
export const useAutoPass = () => {
  const {
    canPass,
    canDobon,
    canDobonReturn,
    canChooseColor,
    playableCards,
    isSpectator,
    pass,
  } = useGameRoom();

  const hasPlayableCard = Object.values(playableCards).some(Boolean);
  const onlyPass =
    !isSpectator &&
    canPass &&
    !hasPlayableCard &&
    !canDobon &&
    !canDobonReturn &&
    !canChooseColor;

  // pass関数が作り直されてもタイマーをやり直さないよう、最新の関数を参照で持つ
  const passRef = useRef(pass);
  passRef.current = pass;

  useEffect(() => {
    if (!onlyPass) return;
    const timer = setTimeout(() => passRef.current(), AUTO_PASS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [onlyPass]);
};
