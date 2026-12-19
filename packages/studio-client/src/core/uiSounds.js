import { getThemeSoundProfile } from './themeEngine.js';

let audioContext;
let lastClickAt = 0;
let userActivatedAudio = false;
//
function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioContext) {
    try { audioContext = new AudioContextClass(); }
    catch { return null; }
  }
  return audioContext;
}

export function unlockUiSounds() {
  userActivatedAudio = true;
  const context = getAudioContext();
  if (!context || context.state === 'running') return Promise.resolve();
  return context.resume().catch(() => {});
}

function note(context, {
  frequency,
  endFrequency = frequency,
  delay = 0,
  duration = 0.16,
  volume = 0.012,
  wave = 'sine',
  partial = 0,
  filterFrequency = 4200
}) {
  const start = context.currentTime + delay;
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  const filter = context.createBiquadFilter();
  oscillator.type = wave;
  oscillator.frequency.setValueAtTime(frequency, start);
  if (endFrequency !== frequency) oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), start + duration);
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(filterFrequency, start);
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + Math.min(0.012, duration * 0.22));
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(filter);
  filter.connect(envelope);
  envelope.connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.01);

  if (partial > 0) {
    note(context, {
      frequency: frequency * 2.01,
      endFrequency: endFrequency * 2.01,
      delay,
      duration: duration * 0.62,
      volume: volume * partial,
      wave: 'sine',
      filterFrequency: 7000
    });
  }
}

function playSound(context, kind, profile) {
  const playTone = (settings, wave = profile.wave) => {
    const frequency = settings.frequency * profile.pitch;
    note(context, {
      ...settings,
      frequency,
      endFrequency: (settings.endFrequency ?? settings.frequency) * profile.pitch,
      delay: (settings.delay || 0) * profile.interval,
      duration: settings.duration * profile.duration,
      volume: settings.volume * profile.volume,
      wave,
      partial: Math.min(0.65, (settings.partial || 0) + profile.harmonic * 0.08),
      filterFrequency: (settings.filterFrequency ?? 4200) * profile.brightness
    });
  };

  if (kind === 'cut') {
    const now = performance.now();
    if (now - lastClickAt < 25) return;
    lastClickAt = now;
    playTone({ frequency: 880, endFrequency: 360, duration: 0.038, volume: 0.02, filterFrequency: 3400 }, profile.clickWave);
    playTone({ frequency: 1600, endFrequency: 680, duration: 0.016, volume: 0.003, filterFrequency: 5600 }, profile.wave);
    return;
  }

  if (kind === 'click') {
    const now = performance.now();
    if (now - lastClickAt < 42) return;
    lastClickAt = now;
    playTone({ frequency: 540, endFrequency: 330, duration: 0.052, volume: 0.018, filterFrequency: 2400 }, profile.clickWave);
    playTone({ frequency: 1460, endFrequency: 930, duration: 0.018, volume: 0.0028, filterFrequency: 5500 }, profile.wave);
    return;
  }

  if (kind === 'success') {
    playTone({ frequency: 392, duration: 0.19, volume: 0.012, partial: 0.16 });
    playTone({ frequency: 587.33, delay: 0.085, duration: 0.24, volume: 0.014, partial: 0.2 });
    return;
  }

  if (kind === 'error') {
    playTone({ frequency: 311.13, endFrequency: 277.18, duration: 0.15, volume: 0.014, filterFrequency: 1800 });
    playTone({ frequency: 233.08, delay: 0.12, endFrequency: 207.65, duration: 0.2, volume: 0.012, filterFrequency: 1600 });
    return;
  }

  if (kind === 'warning') {
    playTone({ frequency: 440, endFrequency: 415.3, duration: 0.12, volume: 0.011, filterFrequency: 2200 });
    playTone({ frequency: 369.99, delay: 0.14, duration: 0.16, volume: 0.009, filterFrequency: 1900 });
    return;
  }

  // neutral
  playTone({ frequency: 493.88, duration: 0.13, volume: 0.009, partial: 0.12, filterFrequency: 3200 });
  playTone({ frequency: 440, delay: 0.075, duration: 0.16, volume: 0.008, partial: 0.1, filterFrequency: 3000 });
}
//
export function getUiSoundProfileForEvent(profile, kind) {
  const soundId = ['click', 'cut', 'success', 'error', 'warning'].includes(kind) ? kind : 'neutral';
  const eventProfile = profile?.events?.[soundId] || profile?.events?.neutral || {};
  const { events, ...sharedProfile } = profile || {};
  return { ...sharedProfile, ...eventProfile };
}

export function playUiSound(kind = 'click', profileOverride = null) {
  if (!userActivatedAudio) return;
  const context = getAudioContext();
  if (!context) return;
  const themeRoot = typeof document === 'undefined' ? null : document.documentElement;
  const theme = themeRoot?.dataset.colorTheme || 'default';
  const profile = profileOverride || getThemeSoundProfile(theme, null, themeRoot);
  const profileForSound = getUiSoundProfileForEvent(profile, kind);
  const play = () => playSound(context, kind, profileForSound);
  if (context.state === 'suspended') context.resume().then(play).catch(() => {});
  else play();
}
