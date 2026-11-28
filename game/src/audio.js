// Every sound is synthesised on the fly with the Web Audio API: no audio files, no borrowed samples.
// Digs are short wooden knocks, places are soft thuds, a season turn is a four-note arpeggio and a
// hit is a falling buzz. The context only starts on the player's first click.

export function createAudio() {
  let context = null;
  let master = null;

  function unlock() {
    if (!context) {
      const AudioClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioClass) return;
      context = new AudioClass();
      master = context.createGain();
      master.gain.value = 0.22;
      master.connect(context.destination);
    }
    if (context.state === 'suspended') context.resume();
  }

  function tone({ freq, to = freq, dur = 0.16, type = 'sine', gain = 0.4, delay = 0 }) {
    if (!context || !master) return;
    const start = context.currentTime + delay;
    const osc = context.createOscillator();
    const amp = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + dur);
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(gain, start + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(amp).connect(master);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  return {
    unlock,
    dig(id) {
      tone({ freq: 120 + id * 14, to: 70, dur: 0.12, type: 'triangle', gain: 0.5 });
      tone({ freq: 260 + id * 18, to: 190, dur: 0.05, type: 'square', gain: 0.08, delay: 0.01 });
    },
    place() {
      tone({ freq: 180, to: 120, dur: 0.1, type: 'sine', gain: 0.45 });
    },
    season(index) {
      const scales = [
        [392, 494, 587, 784],
        [440, 554, 659, 880],
        [349, 440, 523, 698],
        [330, 415, 494, 659],
      ];
      scales[index % scales.length].forEach((freq, i) => {
        tone({ freq, dur: 0.4, type: 'sine', gain: 0.3, delay: i * 0.09 });
        tone({ freq: freq * 2, dur: 0.3, type: 'triangle', gain: 0.05, delay: i * 0.09 });
      });
    },
    hurt() {
      tone({ freq: 200, to: 90, dur: 0.28, type: 'sawtooth', gain: 0.22 });
    },
    gasp() {
      tone({ freq: 520, to: 260, dur: 0.18, type: 'sine', gain: 0.12 });
    },
    start() {
      [262, 330, 392].forEach((freq, i) => tone({ freq, dur: 0.32, type: 'sine', gain: 0.28, delay: i * 0.08 }));
    },
  };
}
