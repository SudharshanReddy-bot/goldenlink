/* Option 2 - Voice guidance.
   Speaks the critical moments for hands-busy use. Opt-in at runtime.

     <script src="labs/voice-guidance.js"></script>
     GL.voice.enable();   // call from a user gesture

   Uses the device's local speech engine; nothing is sent anywhere. */
(function (GL) {
  'use strict';
  if (!GL || !GL.store) return;

  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  let enabled = false;

  const speak = (text, urgent) => {
    if (!enabled || !supported || !text) return;
    try {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'en-IN';
      utterance.rate = urgent ? 1.08 : 1;
      utterance.pitch = 0.95;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
    } catch (e) {}
  };

  GL.voice = {
    supported,
    speak,
    isEnabled: () => enabled,
    enable() {
      enabled = true;
      speak('Voice guidance on.');
      return true;
    },
    disable() {
      enabled = false;
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
  };

  if (!supported) return;

  const wrap = (name, after) => {
    const original = GL.store[name];
    if (typeof original !== 'function') return;
    GL.store[name] = function () {
      const result = original.apply(this, arguments);
      try { after(result); } catch (e) {}
      return result;
    };
  };

  wrap('start', () => speak('Crash detected. The alert sends in twenty seconds. Say cancel, or tap I am okay, to stop.', true));
  wrap('cancel', () => speak('Alert cancelled. Nothing was sent.'));
  wrap('sendNow', () => speak('Alert sent to the nearest trauma hospital.'));
  wrap('accept', () => speak('Hospital accepted. Ambulance dispatched.', true));
  wrap('pass', () => speak('Hospital passed. Moving to the next hospital.'));
  wrap('arrive', () => speak('Ambulance arrived on scene.'));
})(window.GL = window.GL || {});
