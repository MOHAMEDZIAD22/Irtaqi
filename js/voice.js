// Voice input.
// Demo mode: the browser's built-in speech recognition (Web Speech API).
//   Works in Chrome (Android, computer) and Safari (iPhone). Not in Firefox.
// Online mode (later): record audio with MediaRecorder and send it to the
//   Supabase function "parse-recitation", which uses Whisper + an AI model.

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

export function voiceSupported() {
  return Boolean(Recognition);
}

// Starts listening. Calls onText(fullTextSoFar, isFinal) while the teacher talks.
// Returns a stop() function.
export function startListening({ lang, onText, onEnd, onError }) {
  const rec = new Recognition();
  rec.lang = lang === 'ar' ? 'ar-SA' : 'en-US';
  rec.interimResults = true; // show words while speaking
  rec.continuous = true; // keep listening through short pauses
  let finalText = '';
  let stoppedByUser = false;

  rec.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const r = event.results[i];
      if (r.isFinal) finalText += r[0].transcript + ' ';
      else interim += r[0].transcript;
    }
    onText((finalText + interim).trim(), false);
  };
  // Lesson 3 (Ghiras v132): never fail silently.
  rec.onerror = (event) => {
    if (event.error === 'aborted' || event.error === 'no-speech') return;
    onError?.(event.error);
  };
  rec.onend = () => {
    onText(finalText.trim(), true);
    onEnd?.(stoppedByUser);
  };

  try {
    rec.start();
  } catch (e) {
    onError?.(e.message);
  }
  return () => { stoppedByUser = true; rec.stop(); };
}
