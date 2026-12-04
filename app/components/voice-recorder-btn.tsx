'use client';

import {useEffect, useRef, useState} from 'react';
import {Mic, Square} from 'lucide-react';
import {toast} from 'sonner';

type Props = {
  onRecorded: (file: File) => void | Promise<void>;
  label?: string;
  stopLabel?: string;
};

/**
 * 1-tap voice note / verbal recap recorder using native MediaRecorder.
 * Saves a real audio file directly into the deal's private media vault on the device.
 */
export function VoiceRecorderButton({
  onRecorded,
  label = 'Record voice note',
  stopLabel = 'Stop',
}: Props) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (!recording) return;
    const id = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [recording]);

  useEffect(() => {
    return () => {
      try {
        recorderRef.current?.stop();
        streamRef.current?.getTracks().forEach((t) => t.stop());
      } catch {
        /* ignore cleanup errors */
      }
    };
  }, []);

  async function toggleRecord() {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast.error('Microphone recording is not supported in this browser — upload a call recording file instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, {mimeType}) : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const type = recorder.mimeType || 'audio/webm';
        const ext = type.includes('mp4') ? 'm4a' : 'webm';
        const blob = new Blob(chunksRef.current, {type});
        if (blob.size > 0) {
          const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
          const file = new File([blob], `voice-note-${stamp}.${ext}`, {type});
          await onRecorded(file);
        }
        setSeconds(0);
      };
      recorderRef.current = recorder;
      setSeconds(0);
      setRecording(true);
      recorder.start();
    } catch {
      toast.error('Microphone permission denied. You can still attach any call recording file.');
    }
  }

  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');

  return (
    <button
      type="button"
      onClick={() => void toggleRecord()}
      className={`!min-h-[36px] !px-3 inline-flex items-center gap-1.5 rounded-[var(--r-sm)] border text-[12px] font-medium transition ${
        recording
          ? 'border-[var(--bad)] bg-[var(--bad)] !text-white'
          : 'border-[var(--rule-strong)] bg-transparent !text-[var(--ink)] hover:border-[var(--accent)]'
      }`}
    >
      {recording ? <Square size={12} aria-hidden="true" /> : <Mic size={13} aria-hidden="true" />}
      <span>{recording ? `${stopLabel} (${mm}:${ss})` : label}</span>
    </button>
  );
}
