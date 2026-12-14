import { completeRecognition } from './kioskVoiceGrammar.js';

// Keep the compressed bytes intact on servers that decode .gz over HTTP.
const MODEL_PATH = 'voice/vosk-model-small-es-0.42.bin';
const MODEL_CACHE = 'atipax-voice-model-v1';
const MODEL_BYTES = 39_802_199;
const modelListeners = new Set();
let modelPromise;
let modelStatus;

function reportModelStatus(status, progress) {
  modelStatus = [status, progress];
  for (const listener of modelListeners) listener(...modelStatus);
}

async function downloadModel() {
  const url = new URL(import.meta.env.BASE_URL + MODEL_PATH, window.location.href);
  const cache = await window.caches?.open(MODEL_CACHE).catch(() => null);
  const saved = await cache?.match(url.href).catch(() => null);
  if (saved) {
    const blob = await saved.blob();
    if (blob.size === MODEL_BYTES) return blob;
  }
  if (!navigator.onLine) throw new Error('La voz necesita descargarse una vez con internet. Puedes seguir usando la carta.');

  reportModelStatus('downloading', 0);
  const signal = AbortSignal.timeout(90_000);
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('No pude descargar la voz. Reintenta o elige en la carta.');
  const reader = response.body?.getReader();
  const chunks = [];
  let received = 0;
  let progress = 0;
  if (!reader) throw new Error('No pude leer la descarga de voz. Reintenta o elige en la carta.');
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    const next = Math.min(99, Math.floor(received * 100 / MODEL_BYTES));
    if (next !== progress) {
      progress = next;
      reportModelStatus('downloading', progress);
    }
  }
  if (received !== MODEL_BYTES) throw new Error('La descarga de voz quedó incompleta. Reintenta.');
  const blob = new Blob(chunks, { type: 'application/gzip' });
  void cache?.put(url.href, new Response(blob)).catch(() => {});
  return blob;
}

function initializeModel(Vosk, blob) {
  const url = URL.createObjectURL(blob);
  return new Promise((resolve, reject) => {
    const model = new Vosk.Model(url, -2);
    const timeout = setTimeout(() => finish(false), 35_000);
    function finish(ready) {
      clearTimeout(timeout);
      if (ready) resolve(model);
      else {
        model.terminate();
        reject(new Error('No pude iniciar el reconocimiento en este dispositivo. Reintenta o elige en la carta.'));
      }
    }
    model.on('load', ({ result }) => finish(result));
  }).finally(() => URL.revokeObjectURL(url));
}

function loadModel(onStatus) {
  modelListeners.add(onStatus);
  if (modelStatus) onStatus(...modelStatus);
  if (!modelPromise) {
    reportModelStatus('loading');
    modelPromise = (async () => {
      const [{ default: Vosk }, blob] = await Promise.all([import('vosk-browser'), downloadModel()]);
      reportModelStatus('initializing');
      return initializeModel(Vosk, blob);
    })().catch((error) => {
      modelPromise = null;
      throw error;
    }).finally(() => { modelStatus = undefined; });
  }
  return modelPromise.finally(() => modelListeners.delete(onStatus));
}

export function microphoneMessage(error) {
  const messages = {
    NotAllowedError: 'El micrófono está bloqueado. Permite el acceso en este navegador y reintenta.',
    NotFoundError: 'No encontré un micrófono. Conecta uno y vuelve a intentar.',
    NotReadableError: 'No pude usar el micrófono. Comprueba que esté conectado y disponible.',
    TimeoutError: 'La descarga de voz tardó demasiado. Reintenta o elige en la carta.',
    TypeError: 'No pude cargar la voz. Revisa la conexión y reintenta o elige en la carta.',
    SecurityError: 'Este navegador bloqueó el micrófono. Abre el kiosco en una ventana con acceso al micrófono.',
  };
  return messages[error.name] || error.message || 'No pude abrir el micrófono.';
}

export function captureKioskSpeech({ grammar, onStatus, onResult, onError }) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  let context;
  let stream;
  let source;
  let processor;
  let recognizer;
  let timer;
  let stopped = false;
  let finishing = false;


  function closeAudio() {
    if (processor) processor.onaudioprocess = null;
    processor?.disconnect();
    source?.disconnect();
    stream?.getTracks().forEach((track) => track.stop());
    if (context && context.state !== 'closed') context.close().catch(() => {});
  }

  function cancel() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    closeAudio();
    recognizer?.remove();
  }

  function complete(text) {
    if (stopped) return;
    cancel();
    const transcript = completeRecognition(text);
    onResult(transcript, { unclear: Boolean(text?.trim()) && !transcript });
  }

  function fail(error) {
    if (stopped) return;
    cancel();
    onError(microphoneMessage(error));
  }

  function stop() {
    if (stopped || finishing) return;
    if (!recognizer) return fail(new Error('El micrófono aún no estaba listo. Vuelve a intentar.'));
    finishing = true;
    clearTimeout(timer);
    closeAudio();
    onStatus('processing');
    timer = setTimeout(() => complete(''), 3500);
    recognizer.retrieveFinalResult();
  }

  async function start() {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !Audio) {
      throw new Error('El micrófono necesita una página HTTPS o local y un navegador compatible.');
    }
    context = new Audio({ sampleRate: 16000 });
    const resumed = context.resume().then(() => true, () => false);
    const model = await loadModel((...status) => { if (!stopped) onStatus(...status); });
    if (stopped) return;
    onStatus('opening');
    timer = setTimeout(() => fail(new Error('El micrófono no respondió a tiempo. Revisa el permiso y reintenta.')), 15000);
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      video: false,
    });
    if (stopped) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(() => fail(new Error('El micrófono está conectado, pero no llegó audio. Revisa la entrada y reintenta.')), 6000);
    if (!await resumed) throw new Error('No pude activar la entrada de audio. Vuelve a intentar.');
    if (stopped) return;

    recognizer = new model.KaldiRecognizer(context.sampleRate, grammar);
    recognizer.on('result', ({ result }) => {
      if (result.text || finishing) complete(result.text || '');
    });
    recognizer.on('error', () => fail(new Error('El reconocimiento se interrumpió. Reintenta o elige en la carta.')));

    let captureAfter;
    source = context.createMediaStreamSource(stream);
    processor = context.createScriptProcessor(4096, 1, 1);
    processor.onaudioprocess = ({ inputBuffer }) => {
      if (stopped || finishing) return;
      if (captureAfter === undefined) {
        const cue = context.createOscillator();
        const volume = context.createGain();
        const now = context.currentTime;
        cue.frequency.value = 660;
        volume.gain.setValueAtTime(0.13, now);
        volume.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        cue.connect(volume).connect(context.destination);
        cue.start(now);
        cue.stop(now + 0.12);
        captureAfter = now + 0.23;
        clearTimeout(timer);
        onStatus('listening');
        timer = setTimeout(stop, 12000);
      }
      try {
        if (context.currentTime >= captureAfter) recognizer.acceptWaveform(inputBuffer);
      } catch {
        fail(new Error('No pude leer el audio del micrófono. Reintenta o elige en la carta.'));
      }
    };
    source.connect(processor);
    // Keeps audio processing active. The processor outputs silence.
    processor.connect(context.destination);
  }

  start().catch(fail);
  return { stop, cancel };
}
