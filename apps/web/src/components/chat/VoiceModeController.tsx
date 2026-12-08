import type { ScopedThreadRef } from "@t3tools/contracts";
import type { VoiceInputState } from "@t3tools/client-runtime/voice-input";
import { useEffect, useRef, useState } from "react";

import { useAssistantMessageText, useQuietThreadVisibleTurnItems } from "~/state/entities";
import { INITIAL_PAUSE_STATE, nextPauseState, spokenReply } from "~/speech/voiceMode.logic";

// A send that never starts a turn (an empty transcript) must not leave voice mode stuck.
const TURN_START_GRACE_MS = 8_000;

export type VoiceModeStage = "listening" | "thinking" | "speaking";

/**
 * Hands-free loop: listen, send after a pause, read the reply aloud, listen again.
 * Mounted only while voice mode is on, so the reply text subscription costs nothing otherwise.
 */
export function VoiceModeController(props: {
  readonly threadRef: ScopedThreadRef | null;
  readonly running: boolean;
  readonly speechPhase: VoiceInputState["phase"];
  readonly level: number;
  /** Must be stable across renders, like the parent's other callbacks here. */
  readonly startListening: () => Promise<void>;
  readonly cancelListening: () => void;
  readonly submit: () => void;
  readonly onStage: (stage: VoiceModeStage) => void;
  readonly onStop: () => void;
}) {
  const {
    threadRef,
    running,
    speechPhase: phase,
    level,
    startListening,
    cancelListening,
    submit,
    onStage,
    onStop,
  } = props;
  const [awaitingReplyAfter, setAwaitingReplyAfter] = useState<string | null>(null);
  const [turnStarted, setTurnStarted] = useState(false);
  const [spokenText, setSpokenText] = useState<string | null>(null);
  const speaking = spokenText !== null;
  const pause = useRef(INITIAL_PAUSE_STATE);
  const listenRequested = useRef(false);

  const items = useQuietThreadVisibleTurnItems(threadRef);
  const lastAssistant = items.findLast((row) => row.item.type === "assistant_message");
  const lastAssistantId = lastAssistant?.item.id;
  const replyText = useAssistantMessageText(threadRef, lastAssistantId);

  const stage: VoiceModeStage = speaking
    ? "speaking"
    : awaitingReplyAfter !== null || running
      ? "thinking"
      : "listening";

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reports the loop's stage to the composer's voice mode button
  useEffect(() => onStage(stage), [stage, onStage]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens the microphone whenever the loop is ready for the next thing the person says
  useEffect(() => {
    if (phase === "error") {
      onStop();
      return;
    }
    if (phase !== "idle") listenRequested.current = false;
    // A turn started from another device: drop what is being recorded until it finishes.
    if (phase === "recording" && running && awaitingReplyAfter === null) {
      cancelListening();
      return;
    }
    if (stage !== "listening" || phase !== "idle" || listenRequested.current) return;
    listenRequested.current = true;
    pause.current = INITIAL_PAUSE_STATE;
    void startListening();
  }, [stage, phase, running, awaitingReplyAfter, startListening, cancelListening, onStop]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- watches microphone levels for the pause that ends the person's turn
  useEffect(() => {
    if (phase !== "recording" || stage !== "listening") return;
    const next = nextPauseState(pause.current, level, performance.now());
    pause.current = next.state;
    if (!next.ended) return;
    pause.current = INITIAL_PAUSE_STATE;
    setAwaitingReplyAfter(lastAssistantId ?? "");
    setTurnStarted(false);
    submit();
  }, [phase, stage, level, lastAssistantId, submit]);

  // Derived during render: a turn that started for our send.
  if (awaitingReplyAfter !== null && running && !turnStarted) setTurnStarted(true);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- gives up on a send that never started a turn
  useEffect(() => {
    // Transcription and cleanup can take a while; the send happens only once they finish.
    if (awaitingReplyAfter === null || turnStarted || phase !== "idle") return;
    const timer = window.setTimeout(() => setAwaitingReplyAfter(null), TURN_START_GRACE_MS);
    return () => window.clearTimeout(timer);
  }, [awaitingReplyAfter, turnStarted, phase]);

  // Derived during render: the turn for our send finished, so pick what to read aloud.
  if (awaitingReplyAfter !== null && turnStarted && !running) {
    setAwaitingReplyAfter(null);
    const text =
      lastAssistantId !== undefined && lastAssistantId !== awaitingReplyAfter && replyText
        ? spokenReply(replyText)
        : "";
    if (text !== "" && typeof speechSynthesis !== "undefined") setSpokenText(text);
  }

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the finished reply aloud through the system speech synthesizer
  useEffect(() => {
    if (spokenText === null) return;
    const utterance = new SpeechSynthesisUtterance(spokenText);
    utterance.onend = () => setSpokenText(null);
    utterance.onerror = () => setSpokenText(null);
    speechSynthesis.speak(utterance);
    return () => speechSynthesis.cancel();
  }, [spokenText]);

  return null;
}
