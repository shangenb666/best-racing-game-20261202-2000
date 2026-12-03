// Sound, synthesized live with WebAudio — no audio files, no network. An
// engine hum that follows the speed, a scrape when the tyres slide, beeps for
// the countdown and a little fanfare at the finish. Silent until the player
// first interacts, as browsers require, and muteable with M.
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let engineFilter = null;
  let noiseGain = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      // Engine: two detuned saws through a lowpass, quiet under everything.
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'square';
      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 420;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter);
      engineOsc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      engineOsc2.start();
      // Skid: looped white noise through a bandpass, silent until sliding.
      const len = ctx.sampleRate;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 900;
      noiseGain = ctx.createGain();
      noiseGain.gain.value = 0;
      noise.connect(band);
      band.connect(noiseGain);
      noiseGain.connect(ctx.destination);
      noise.start();
    } catch {
      ctx = null;
      return false;
    }
    return true;
  }

  function tone(freq, when, dur, type, vol) {
    if (!ctx || muted || ctx.state === 'suspended') return;
    const osc = ctx.createOscillator();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(vol, when + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(when);
    osc.stop(when + dur + 0.05);
  }

  return {
    ensure,
    get muted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      if (noiseGain) noiseGain.gain.value = 0;
      return muted;
    },
    // Called every frame while racing: pitch and loudness follow the speed.
    setEngine(speedNorm, drifting, racing) {
      if (!ctx || muted || !engineOsc) return;
      const t = ctx.currentTime;
      const base = 58 + speedNorm * 165;
      engineOsc.frequency.setTargetAtTime(base, t, 0.06);
      engineOsc2.frequency.setTargetAtTime(base * 1.5 + 3, t, 0.06);
      engineFilter.frequency.setTargetAtTime(320 + speedNorm * 1400, t, 0.08);
      engineGain.gain.setTargetAtTime(racing ? 0.045 + speedNorm * 0.05 : 0.02, t, 0.09);
      noiseGain.gain.setTargetAtTime(drifting ? 0.05 : 0, t, 0.05);
    },
    beep(final) {
      if (!ensure() || muted) return;
      tone(final ? 880 : 440, ctx.currentTime, final ? 0.5 : 0.16, 'sine', 0.22);
    },
    thud() {
      if (!ensure() || muted) return;
      tone(90, ctx.currentTime, 0.14, 'triangle', 0.3);
    },
    fanfare() {
      if (!ensure() || muted) return;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => tone(f, ctx.currentTime + i * 0.13, 0.34, 'triangle', 0.2));
    },
  };
}
