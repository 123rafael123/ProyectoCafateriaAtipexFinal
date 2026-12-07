import { completeRecognition } from './kioskVoiceGrammar.js';

const MODEL_PATH = 'voice/vosk-model-small-es-0.42.tar.gz';
let modelPromise;

function loadModel() {
  modelPromise ??= import('vosk-browser').then(({ default: Vosk }) => new Promise((resolve, reject) => {
    const url = new URL(import.meta.env.BASE_URL + MODEL_PATH, window.location.href).href;
    const model = new Vosk.Model(url, -2);
    const timeout = setTimeout(fail, 45000);
    function fail() {
      clearTimeout(timeout);
      model.terminate();
      reject(new Error('No pude cargar el reconocimiento en este dispositivo. Reintenta o elige en la carta.'));
    }
    model.on('load', ({ result }) => {
      clearTimeout(timeout);
      if (result) resolve(model);
      else fail();
    });
  })).catch((error) => {
    modelPromise = null;
    throw error;
  });
  return modelPromise;
}

export function microphoneMessage(error) {
  const messages = {
    NotAllowedError: 'El micrófono está bloqueado. Permite el acceso en este navegador y reintenta.',
    NotFoundError: 'No encontré un micrófono. Conecta uno y vuelve a intentar.',
    NotReadableError: 'No pude usar el micrófono. Comprueba que esté conectado y disponible.',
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
    onStatus('loading');
    const model = await loadModel();
    if (stopped) return;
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
