"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

interface Props {
  maxSeconds: number;
  maxBytes: number;
}

// hardcode-ok: millisecondes par seconde
const MS_PER_SECOND = 1000;
// hardcode-ok: bits par octet
const BITS_PER_BYTE = 8;
// hardcode-ok: marge de débit (moitié du débit permis par la taille maximale), contre le surcoût du conteneur
const BITRATE_MARGIN = 2;

type Problem = "voiceTooLong" | "microphone" | null;

const noSubscription = () => () => {};
const recorderSupported = () => typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
const onServer = () => false;

/**
 * F3 — message vocal : enregistrement dans le navigateur (arrêt automatique à la durée maximale, débit calculé pour
 * rester sous la taille maximale) ou fichier audio choisi. Les deux remplissent le même champ « voice ».
 * Sans enregistreur (ancien navigateur, pas de JavaScript) : le champ de fichier seul.
 */
export function VoiceRecorder({ maxSeconds, maxBytes }: Props) {
  const t = useTranslations("Describe");
  const input = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timers = useRef<number[]>([]);
  const canRecord = useSyncExternalStore(noSubscription, recorderSupported, onServer);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [preview, setPreview] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem>(null);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);
  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);

  function attach(file: File | null) {
    const field = input.current;
    if (!field) return;
    const transfer = new DataTransfer();
    if (file) transfer.items.add(file);
    field.files = transfer.files;
    setPreview(file ? URL.createObjectURL(file) : null);
  }

  function stop() {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
    if (recorder.current?.state === "recording") recorder.current.stop();
  }

  async function start() {
    setProblem(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setProblem("microphone");
      return;
    }
    const bitrate = Math.floor((maxBytes * BITS_PER_BYTE) / maxSeconds / BITRATE_MARGIN);
    const media = new MediaRecorder(stream, { audioBitsPerSecond: bitrate });
    const chunks: Blob[] = [];
    media.ondataavailable = (event) => chunks.push(event.data);
    media.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      setRecording(false);
      const type = media.mimeType || "audio/webm";
      const extension = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
      attach(new File(chunks, `message.${extension}`, { type }));
    };
    recorder.current = media;
    media.start();
    setRecording(true);
    setElapsed(0);
    const started = Date.now();
    const tick = () => {
      setElapsed(Math.min(maxSeconds, Math.floor((Date.now() - started) / MS_PER_SECOND)));
      timers.current.push(window.setTimeout(tick, MS_PER_SECOND));
    };
    timers.current.push(window.setTimeout(tick, MS_PER_SECOND));
    timers.current.push(window.setTimeout(stop, maxSeconds * MS_PER_SECOND));
  }

  /** Fichier choisi : durée contrôlée dans le navigateur (le serveur contrôle la taille et le type réel). */
  function onFile() {
    const file = input.current?.files?.[0];
    setProblem(null);
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > maxSeconds) {
        if (input.current) input.current.value = "";
        URL.revokeObjectURL(url);
        setPreview(null);
        setProblem("voiceTooLong");
      }
    };
    audio.src = url;
    setPreview(url);
  }

  return (
    <div className="field">
      <label htmlFor="voice">{t("voice.label")}</label>
      <p id="voice-hint" className="field__hint">
        {t("voice.hint", { seconds: maxSeconds })}
      </p>
      {canRecord && (
        <div className="voice__controls">
          {recording ? (
            <button type="button" className="button" onClick={stop} data-testid="voice-stop">
              {t("voice.stop")}
            </button>
          ) : (
            <button type="button" className="button button--secondary" onClick={start} data-testid="voice-record">
              {t("voice.record")}
            </button>
          )}
          {recording && (
            <p role="status" data-testid="voice-status">
              {t("voice.recording", { elapsed, seconds: maxSeconds })}
            </p>
          )}
        </div>
      )}
      <input
        ref={input}
        id="voice"
        name="voice"
        type="file"
        accept="audio/*"
        onChange={onFile}
        aria-describedby={problem ? "voice-hint voice-error" : "voice-hint"}
        aria-invalid={problem === "voiceTooLong" || undefined}
        data-testid="voice-input"
      />
      {problem && (
        <p id="voice-error" className="field__error" role="alert" data-testid="voice-error">
          {t(`errors.${problem}`, { seconds: maxSeconds })}
        </p>
      )}
      {preview && (
        <div className="voice__preview">
          <audio controls src={preview} data-testid="voice-preview" />
          <button type="button" className="button button--secondary" onClick={() => attach(null)} data-testid="voice-remove">
            {t("voice.remove")}
          </button>
        </div>
      )}
    </div>
  );
}
