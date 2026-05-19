// Voice — Typhoon ASR for STT, edge-tts for TTS (via backend /api/stt and /api/tts)
// STT flow: MediaRecorder → WAV PCM → POST /api/stt → Typhoon ASR → transcript
// TTS flow: POST /api/tts → edge-tts MP3 → AudioContext playback

const _backendUrl = () =>
  (window.BACKEND_URL || 'http://localhost:8080').replace(/\/$/, '');

// Shared AudioContext — created once on first user gesture, stays running.
// Using AudioContext instead of new Audio() avoids Chrome's autoplay re-block
// on async callbacks that land too far from the original gesture.
let _playCtx = null;
function _ensureCtx() {
  if (!_playCtx) _playCtx = new AudioContext();
  if (_playCtx.state === 'suspended') _playCtx.resume().catch(() => {});
}
window.unlockAudio = _ensureCtx;

// ── WAV encoder (browser-side, no ffmpeg needed) ──────────────────────────
// Converts raw float32 PCM → 16-bit int16 WAV bytes.
// Typhoon ASR reliably accepts WAV; WebM/OGG from MediaRecorder may not work.
function _encodeWav(f32, sampleRate = 16000) {
  const i16 = new Int16Array(f32.length);
  for (let i = 0; i < f32.length; i++) {
    i16[i] = Math.max(-32768, Math.min(32767, Math.round(f32[i] * 32767)));
  }
  const buf = new ArrayBuffer(44 + i16.byteLength);
  const v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + i16.byteLength, true);
  str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true);           // PCM chunk size
  v.setUint16(20, 1, true);            // PCM format
  v.setUint16(22, 1, true);            // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, i16.byteLength, true);
  new Int16Array(buf, 44).set(i16);
  return new Uint8Array(buf);
}

// ── useSpeechRecognition ──────────────────────────────────────────────────
function useSpeechRecognition({ onEnd } = {}) {
  const [phase, setPhase] = React.useState('idle'); // 'idle' | 'recording' | 'transcribing'
  const [transcript, setTranscript] = React.useState('');
  const [error, setError] = React.useState(null);
  const mrRef = React.useRef(null);
  const chunksRef = React.useRef([]);
  const onEndRef = React.useRef(onEnd);
  onEndRef.current = onEnd;

  const start = React.useCallback(() => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('not-supported');
      return false;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
      _ensureCtx(); // unlock AudioContext while still inside the user gesture
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      mr.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        setPhase('transcribing');
        try {
          const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
          // Decode to 16 kHz mono float32, then encode as WAV for Typhoon ASR
          const arrayBuf = await blob.arrayBuffer();
          const decodeCtx = new AudioContext({ sampleRate: 16000 });
          const audioBuf = await decodeCtx.decodeAudioData(arrayBuf);
          decodeCtx.close();
          const wav = _encodeWav(audioBuf.getChannelData(0), 16000);

          const resp = await fetch(`${_backendUrl()}/api/stt`, {
            method: 'POST',
            headers: { 'Content-Type': 'audio/wav' },
            body: wav,
          });
          if (!resp.ok) throw new Error(`STT ${resp.status}`);
          const data = await resp.json();
          const text = (data.text || '').trim();
          setTranscript(text);
          setPhase('idle');
          onEndRef.current?.(text);
        } catch (err) {
          console.error('[STT]', err);
          setError(err.message || 'stt-error');
          setPhase('idle');
          onEndRef.current?.('');
        }
      };
      mr.start();
      mrRef.current = mr;
      setPhase('recording');
      setTranscript('');
      setError(null);
    }).catch(err => {
      console.error('[Mic]', err);
      setError(err.message || 'mic-error');
    });
    return true;
  }, []);

  const stop = React.useCallback(() => {
    if (mrRef.current?.state === 'recording') mrRef.current.stop();
  }, []);

  React.useEffect(() => () => {
    if (mrRef.current?.state === 'recording') try { mrRef.current.stop(); } catch {}
  }, []);

  return {
    supported: !!navigator.mediaDevices?.getUserMedia,
    listening: phase !== 'idle',
    transcript,
    interim: phase === 'transcribing' ? 'กำลังถอดความ…' : '',
    start,
    stop,
    error,
  };
}

// ── speakText ─────────────────────────────────────────────────────────────
// Calls /api/tts (edge-tts) and plays via AudioContext so Chrome's autoplay
// policy never re-blocks it (context is unlocked once and stays running).
function speakText(text, _opts = {}) {
  if (!text) return { cancel() {} };
  let cancelled = false;
  let sourceNode = null;

  (async () => {
    try {
      const resp = await fetch(`${_backendUrl()}/api/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      if (cancelled || !resp.ok) return;
      const arrayBuf = await resp.arrayBuffer();
      if (cancelled) return;

      _ensureCtx();
      const audioBuffer = await _playCtx.decodeAudioData(arrayBuf);
      if (cancelled) return;

      sourceNode = _playCtx.createBufferSource();
      sourceNode.buffer = audioBuffer;
      sourceNode.connect(_playCtx.destination);
      sourceNode.start();
    } catch (e) {
      console.error('[TTS]', e);
    }
  })();

  return {
    cancel() {
      cancelled = true;
      try { sourceNode?.stop(); } catch {}
    },
  };
}

// ── helpers ───────────────────────────────────────────────────────────────
function detectLang(text) {
  return /[฀-๿]/.test(text) ? 'th-TH' : 'en-US';
}

function fakeWave(t, n = 14) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const v = (Math.sin((t / 180) + i * 0.7) * 0.5 + 0.5) * (i % 3 === 0 ? 0.9 : 0.7);
    out.push(6 + v * 22);
  }
  return out;
}

const hasSR  = !!navigator.mediaDevices?.getUserMedia;
const hasTTS = true; // edge-tts always available via backend

Object.assign(window, { useSpeechRecognition, speakText, detectLang, fakeWave, hasSR, hasTTS });
