// Synthesised sound effects with the Web Audio API: no audio files, nothing
// loaded over the network. Every effect is a short oscillator or noise burst.
// The context is created lazily on the first user gesture, so autoplay rules
// never block the page.

export function createSound() {
  let context = null;

  function ensure() {
    if (context) return context;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      context = new AudioContext();
    } catch {
      context = null;
    }
    return context;
  }

  function tone(frequency, duration, type, gainValue, slideTo) {
    const audio = ensure();
    if (!audio) return;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, audio.currentTime);
    if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, audio.currentTime + duration);
    gain.gain.setValueAtTime(gainValue, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + duration);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime + duration);
  }

  function noise(duration, gainValue, filterFrequency) {
    const audio = ensure();
    if (!audio) return;
    const length = Math.max(1, Math.floor(audio.sampleRate * duration));
    const buffer = audio.createBuffer(1, length, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < length; index += 1) data[index] = (Math.random() * 2 - 1) * (1 - index / length);
    const source = audio.createBufferSource();
    source.buffer = buffer;
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFrequency;
    const gain = audio.createGain();
    gain.gain.value = gainValue;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(audio.destination);
    source.start();
  }

  return {
    /** Unlock audio on a user gesture. */
    unlock() {
      ensure();
    },
    kick() {
      tone(140, 0.09, 'sine', 0.25, 60);
    },
    whistle(long) {
      tone(2350, long ? 0.7 : 0.25, 'square', 0.06);
      if (long) {
        setTimeout(() => tone(2350, 0.5, 'square', 0.06), 220);
      }
    },
    goalCheer() {
      noise(1.4, 0.22, 900);
      tone(523, 0.35, 'triangle', 0.12);
      setTimeout(() => tone(659, 0.35, 'triangle', 0.12), 140);
      setTimeout(() => tone(784, 0.6, 'triangle', 0.14), 280);
    },
    save() {
      noise(0.25, 0.16, 500);
    },
  };
}
