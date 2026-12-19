import { AudioSettings, DrivingMode, PaceMode, RadioVoiceRole, ResolvedWeather, SurfaceType } from '../types/game';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private unlocked = false;

  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private effectsGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private musicGain: GainNode | null = null;

  // Continuous engine nodes
  private osc1: OscillatorNode | null = null;
  private osc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineActiveGain: GainNode | null = null;
  private engineSample: AudioBufferSourceNode | null = null;
  private engineSampleGain: GainNode | null = null;
  private engineSampleRequested = false;

  // Surface / skid / gravel noise nodes
  private surfaceNoiseSrc: AudioBufferSourceNode | null = null;
  private surfaceFilter: BiquadFilterNode | null = null;
  private surfaceGain: GainNode | null = null;

  // Wind / rain ambience
  private ambienceNoiseSrc: AudioBufferSourceNode | null = null;
  private ambienceFilter: BiquadFilterNode | null = null;
  private ambienceActiveGain: GainNode | null = null;

  // Dual-tone horn synth
  private hornOsc1: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;
  private hornActive = false;

  private noiseBuffer: AudioBuffer | null = null;
  private settings: AudioSettings = {
    master: 0.85,
    engine: 0.8,
    effects: 0.85,
    ambience: 0.65,
    music: 0.55,
    coachVoice: true,
  };

  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicPlaying = false;
  private lastGravelTick = 0;
  private lastGear: number | null = null;
  private lastDrivingUpdate = -Infinity;
  private lastImpactTime = 0;
  private lastCallByRole = new Map<RadioVoiceRole, { text: string; time: number }>();
  private speakingCoDriver = false;
  private radioClip: AudioBufferSourceNode | null = null;
  private radioLoading = false;
  private readonly radioBuffers = new Map<string, Promise<AudioBuffer>>();
  private speechSequence = 0;
  private hasPlayedOpeningChime = false;
  private stateListeners = new Set<(running: boolean) => void>();

  public subscribeState(cb: (running: boolean) => void): () => void {
    this.stateListeners.add(cb);
    cb(this.isUnlocked());
    return () => {
      this.stateListeners.delete(cb);
    };
  }

  private notifyState(): void {
    const running = this.isUnlocked();
    for (const cb of this.stateListeners) {
      cb(running);
    }
  }

  public unlock(onRunning?: () => void): boolean {
    if (typeof window === 'undefined') return false;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();
      this.ctx.addEventListener('statechange', () => {
        this.notifyState();
      });
      this.setupGraph();
    }
    this.unlocked = true;
    if (this.ctx.state === 'running') {
      this.notifyState();
      onRunning?.();
      return true;
    }
    this.ctx
      .resume()
      .then(() => {
        this.notifyState();
        if (this.ctx?.state === 'running') {
          onRunning?.();
        }
      })
      .catch(() => {
        this.notifyState();
      });
    return true;
  }

  public isUnlocked(): boolean {
    return this.unlocked && this.ctx?.state === 'running';
  }

  private setupGraph(): void {
    if (!this.ctx) return;
    const ctx = this.ctx;

    this.masterGain = ctx.createGain();
    this.engineGain = ctx.createGain();
    this.effectsGain = ctx.createGain();
    this.ambienceGain = ctx.createGain();
    this.musicGain = ctx.createGain();

    this.engineGain.connect(this.masterGain);
    this.effectsGain.connect(this.masterGain);
    this.ambienceGain.connect(this.masterGain);
    this.musicGain.connect(this.masterGain);
    // Leave headroom for impact, engine and pit effects occurring at the same time.
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -12;
    compressor.ratio.value = 4;
    this.masterGain.connect(compressor).connect(ctx.destination);

    // Create 2s white/pink noise buffer
    const len = ctx.sampleRate * 2;
    this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    let b0 = 0,
      b1 = 0,
      b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.18) * 0.45;
    }

    // Engine synth
    this.osc1 = ctx.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc2 = ctx.createOscillator();
    this.osc2.type = 'triangle';
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineFilter.Q.value = 2.4;

    this.engineActiveGain = ctx.createGain();
    this.engineActiveGain.gain.value = 0;

    this.osc1.connect(this.engineFilter);
    this.osc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineActiveGain);
    this.engineActiveGain.connect(this.engineGain);
    this.osc1.start();
    this.osc2.start();

    // Surface / tire noise
    this.surfaceNoiseSrc = ctx.createBufferSource();
    this.surfaceNoiseSrc.buffer = this.noiseBuffer;
    this.surfaceNoiseSrc.loop = true;
    this.surfaceFilter = ctx.createBiquadFilter();
    this.surfaceFilter.type = 'bandpass';
    this.surfaceFilter.frequency.value = 800;
    this.surfaceFilter.Q.value = 1.1;
    this.surfaceGain = ctx.createGain();
    this.surfaceGain.gain.value = 0;
    this.surfaceNoiseSrc.connect(this.surfaceFilter);
    this.surfaceFilter.connect(this.surfaceGain);
    this.surfaceGain.connect(this.effectsGain);
    this.surfaceNoiseSrc.start();

    // Wind / rain ambience
    this.ambienceNoiseSrc = ctx.createBufferSource();
    this.ambienceNoiseSrc.buffer = this.noiseBuffer;
    this.ambienceNoiseSrc.loop = true;
    this.ambienceFilter = ctx.createBiquadFilter();
    this.ambienceFilter.type = 'lowpass';
    this.ambienceFilter.frequency.value = 600;
    this.ambienceActiveGain = ctx.createGain();
    this.ambienceActiveGain.gain.value = 0;
    this.ambienceNoiseSrc.connect(this.ambienceFilter);
    this.ambienceFilter.connect(this.ambienceActiveGain);
    this.ambienceActiveGain.connect(this.ambienceGain);
    this.ambienceNoiseSrc.start();

    // Dual-tone motorsport horn (410Hz + 515Hz)
    this.hornOsc1 = ctx.createOscillator();
    this.hornOsc2 = ctx.createOscillator();
    this.hornOsc1.type = 'sawtooth';
    this.hornOsc2.type = 'sawtooth';
    this.hornOsc1.frequency.value = 410;
    this.hornOsc2.frequency.value = 515;
    const hornFilter = ctx.createBiquadFilter();
    hornFilter.type = 'lowpass';
    hornFilter.frequency.value = 1850;
    this.hornGain = ctx.createGain();
    this.hornGain.gain.value = 0;
    this.hornOsc1.connect(hornFilter);
    this.hornOsc2.connect(hornFilter);
    hornFilter.connect(this.hornGain);
    this.hornGain.connect(this.effectsGain);
    this.hornOsc1.start();
    this.hornOsc2.start();

    this.applyVolumes();
  }

  public updateSettings(settings: AudioSettings): void {
    this.settings = { ...settings };
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.masterGain?.gain.setTargetAtTime(this.settings.master, now, 0.04);
    this.engineGain?.gain.setTargetAtTime(this.settings.engine * 0.28, now, 0.04);
    this.effectsGain?.gain.setTargetAtTime(this.settings.effects * 0.45, now, 0.04);
    this.ambienceGain?.gain.setTargetAtTime(this.settings.ambience * 0.35, now, 0.04);
    this.musicGain?.gain.setTargetAtTime(this.settings.music * 0.22, now, 0.08);
  }

  public duckMusic(seconds = 1.6): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setTargetAtTime(this.settings.music * 0.05, now, 0.05);
    this.musicGain.gain.setTargetAtTime(this.settings.music * 0.22, now + seconds, 0.35);
  }

  public playOpeningChime(): void {
    if (!this.ctx || !this.effectsGain || !this.musicGain || this.ctx.state !== 'running') return;
    if (this.hasPlayedOpeningChime || this.settings.master <= 0.02) return;
    this.hasPlayedOpeningChime = true;
    const now = this.ctx.currentTime;
    const chord = [110, 220, 277.18, 329.63, 440];
    chord.forEach((freq, idx) => {
      if (!this.ctx || !this.musicGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.035);
      g.gain.setValueAtTime(0.001, now + idx * 0.035);
      g.gain.linearRampToValueAtTime(idx === 0 ? 0.22 : 0.14, now + idx * 0.035 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.035 + 0.55);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(now + idx * 0.035);
      osc.stop(now + idx * 0.035 + 0.58);
    });
  }

  public playGridOpenCue(): void {
    if (!this.ctx || !this.effectsGain || !this.unlocked) return;
    const run = () => {
      if (!this.ctx || !this.effectsGain || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const rev = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      rev.type = 'sawtooth';
      rev.frequency.setValueAtTime(85, now);
      rev.frequency.exponentialRampToValueAtTime(195, now + 0.28);
      rev.frequency.exponentialRampToValueAtTime(92, now + 0.65);
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 620;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.24, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
      rev.connect(filt);
      filt.connect(g);
      g.connect(this.effectsGain);
      rev.start(now);
      rev.stop(now + 0.72);
      this.playCrowdCheer();
    };
    if (this.ctx.state === 'running') run();
    else this.ctx.resume().then(run).catch(() => {});
  }

  public startIntroMusic(): void {
    if (this.musicPlaying) return;
    this.musicPlaying = true;
    const bassNotes = [55, 55, 65.41, 73.42, 55, 55, 82.41, 73.42];
    const leadNotes = [220, 0, 261.63, 293.66, 329.63, 0, 293.66, 261.63];

    const tick = () => {
      if (!this.musicPlaying) return;
      if (this.ctx && this.ctx.state === 'running' && this.musicGain && this.settings.music > 0.02) {
        const now = this.ctx.currentTime;
        const step = this.musicStep % bassNotes.length;
        // Driving synth bass pulse
        const bOsc = this.ctx.createOscillator();
        const bGain = this.ctx.createGain();
        bOsc.type = 'sawtooth';
        bOsc.frequency.value = bassNotes[step];
        const bFilt = this.ctx.createBiquadFilter();
        bFilt.type = 'lowpass';
        bFilt.frequency.value = 420;
        bGain.gain.setValueAtTime(0.001, now);
        bGain.gain.exponentialRampToValueAtTime(0.28, now + 0.02);
        bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        bOsc.connect(bFilt);
        bFilt.connect(bGain);
        bGain.connect(this.musicGain);
        bOsc.start(now);
        bOsc.stop(now + 0.24);

        const lFreq = leadNotes[step];
        if (lFreq > 0) {
          const lOsc = this.ctx.createOscillator();
          const lGain = this.ctx.createGain();
          lOsc.type = 'triangle';
          lOsc.frequency.value = lFreq;
          lGain.gain.setValueAtTime(0.001, now);
          lGain.gain.exponentialRampToValueAtTime(0.16, now + 0.02);
          lGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
          lOsc.connect(lGain);
          lGain.connect(this.musicGain);
          lOsc.start(now);
          lOsc.stop(now + 0.26);
        }
        this.musicStep++;
      }
      this.musicTimer = window.setTimeout(tick, 240);
    };
    tick();
  }

  public stopIntroMusic(): void {
    this.musicPlaying = false;
    if (this.musicTimer !== null) {
      clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
  }

  public updateDrivingAudio(params: {
    active: boolean;
    rpmRatio: number;
    throttle: number;
    gear: number;
    speedKmh: number;
    slipAngle: number;
    surface: SurfaceType;
    weather: ResolvedWeather;
    enginePitchBase?: number;
    manual?: boolean;
  }): void {
    if (!this.ctx || !this.unlocked || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    if (!params.active) {
      this.engineActiveGain?.gain.setTargetAtTime(0, now, 0.08);
      this.surfaceGain?.gain.setTargetAtTime(0, now, 0.08);
      this.ambienceActiveGain?.gain.setTargetAtTime(0, now, 0.12);
      return;
    }

    if (now - this.lastDrivingUpdate < .028) return;
    this.lastDrivingUpdate = now;
    if (!this.engineSampleRequested && this.engineActiveGain) {
      this.engineSampleRequested = true;
      void this.loadEngineSample(this.ctx, this.engineActiveGain);
    }

    // Engine frequency & timbre (per-car pitch voice, audible grid idle included)
    const pitchBase = params.enginePitchBase ?? 62;
    const baseFreq = pitchBase + params.rpmRatio * (165 + pitchBase * 0.45);
    this.osc1?.frequency.setTargetAtTime(baseFreq, now, 0.03);
    this.osc2?.frequency.setTargetAtTime(baseFreq * (pitchBase < 59 ? 2 : 1.5), now, 0.03);
    this.engineSample?.playbackRate.setTargetAtTime((.72 + params.rpmRatio * 1.67) * pitchBase / 62, now, .045);
    this.engineSampleGain?.gain.setTargetAtTime(.28 + params.throttle * .42, now, .04);
    this.engineFilter?.frequency.setTargetAtTime(
      460 + params.rpmRatio * 1250 + params.throttle * 650,
      now,
      0.04
    );
    // RPM and load shape a steady engine note; do not oscillate at terminal speed.
    this.engineActiveGain?.gain.setTargetAtTime(
      Math.max(0.08, 0.30 + params.throttle * 0.24 + params.rpmRatio * 0.16),
      now,
      0.035
    );

    if (!params.manual && this.lastGear !== null && params.gear !== this.lastGear && params.gear >= -1) {
      const dir: 'up' | 'down' = params.gear > this.lastGear ? 'up' : 'down';
      this.playGearShift(dir, false);
    }
    this.lastGear = params.gear;

    // Surface tire & slip sound
    const absSlip = Math.abs(params.slipAngle);
    const speedFactor = Math.min(1, params.speedKmh / 140);
    let surfFreq = 900;
    let surfQ = 1.2;
    let surfVol = 0;

    if (params.surface === 'asphalt') {
      surfFreq = 1650 + absSlip * 600;
      surfQ = 4.2;
      surfVol = absSlip > 0.14 ? Math.min(0.45, absSlip * 0.9 * speedFactor) : speedFactor * 0.04;
    } else if (params.surface === 'gravel') {
      surfFreq = 620 + speedFactor * 480;
      surfQ = 0.8;
      surfVol = speedFactor * 0.26 + absSlip * 0.32;
      if (params.speedKmh > 35 && now - this.lastGravelTick > 0.075 && Math.random() < 0.45) {
        this.playGravelPing();
        this.lastGravelTick = now;
      }
    } else if (params.surface === 'dirt') {
      surfFreq = 480 + speedFactor * 360;
      surfQ = 0.9;
      surfVol = speedFactor * 0.2 + absSlip * 0.34;
    } else {
      // mud
      surfFreq = 310 + speedFactor * 180;
      surfQ = 1.6;
      surfVol = speedFactor * 0.3 + absSlip * 0.3;
    }

    this.surfaceFilter?.frequency.setTargetAtTime(surfFreq, now, 0.05);
    if (this.surfaceFilter) this.surfaceFilter.Q.value = surfQ;
    this.surfaceGain?.gain.setTargetAtTime(Math.min(0.55, surfVol), now, 0.05);

    // Wind & rain ambience
    const windLevel = speedFactor * 0.22 + (params.weather === 'rain' ? 0.24 : 0.04);
    this.ambienceFilter?.frequency.setTargetAtTime(
      params.weather === 'rain' ? 1400 : 420 + speedFactor * 600,
      now,
      0.1
    );
    this.ambienceActiveGain?.gain.setTargetAtTime(windLevel, now, 0.1);
  }

  private async loadEngineSample(ctx: AudioContext, output: GainNode): Promise<void> {
    try {
      const response = await fetch(import.meta.env.BASE_URL + 'sfx/engine-loop.wav');
      if (!response.ok) return;
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      const sample = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = 0;
      sample.buffer = buffer;
      sample.loop = true;
      sample.connect(gain).connect(output);
      sample.start();
      this.engineSample = sample;
      this.engineSampleGain = gain;
    } catch {
      // Driving audio continues with the synthesizer if the recording is unavailable.
    }
  }

  public playMenuClick(): void {
    if (!this.ctx || !this.effectsGain || !this.unlocked) return;
    const fire = () => {
      if (!this.ctx || !this.effectsGain || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.045);
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(g);
      g.connect(this.effectsGain);
      osc.start(now);
      osc.stop(now + 0.07);
    };
    if (this.ctx.state === 'running') fire();
    else this.ctx.resume().then(fire).catch(() => {});
  }

  public playStartLight(lightsOut: boolean): void {
    if (!this.ctx || !this.effectsGain || !this.unlocked) return;
    this.duckMusic(1.4);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = lightsOut ? 'sawtooth' : 'sine';
    osc.frequency.value = lightsOut ? 880 : 440;
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (lightsOut ? 0.42 : 0.18));
    osc.connect(g);
    g.connect(this.effectsGain);
    osc.start(now);
    osc.stop(now + (lightsOut ? 0.45 : 0.2));

    if (lightsOut) {
      this.playCrowdCheer();
    }
  }

  public playPitCue(type: 'enter' | 'release' | 'penalty'): void {
    if (!this.ctx || !this.effectsGain || !this.unlocked) return;
    this.duckMusic(1.5);
    const now = this.ctx.currentTime;
    const freqs =
      type === 'penalty' ? [220, 185] : type === 'enter' ? [587, 784] : [659, 880, 1046];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.effectsGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type === 'penalty' ? 'sawtooth' : 'sine';
      osc.frequency.value = f;
      const t = now + idx * 0.09;
      g.gain.setValueAtTime(0.2, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(g);
      g.connect(this.effectsGain);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }

  public playModeSwitch(mode: DrivingMode): void {
    if (!this.ctx || !this.effectsGain || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const freqs = mode === 'formula' ? [680, 1020] : [360, 270];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.effectsGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = mode === 'formula' ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.055);
      g.gain.setValueAtTime(0.18, now + idx * 0.055);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.11);
      osc.connect(g);
      g.connect(this.effectsGain);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.12);
    });
  }

  public playPaceModeSwitch(mode: PaceMode): void {
    if (!this.ctx || !this.effectsGain || !this.unlocked || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const freqs =
      mode === 'overtake' ? [740, 1110] : mode === 'eco' ? [480, 390] : [560, 620];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.effectsGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.045);
      g.gain.setValueAtTime(0.14, now + idx * 0.045);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.045 + 0.09);
      osc.connect(g);
      g.connect(this.effectsGain);
      osc.start(now + idx * 0.045);
      osc.stop(now + idx * 0.045 + 0.1);
    });
  }

  public setHornActive(active: boolean): void {
    this.hornActive = active;
    if (!this.ctx || !this.hornGain || !this.unlocked || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    this.hornGain.gain.setTargetAtTime(active ? 0.24 : 0, now, 0.015);
  }

  public isHornActive(): boolean {
    return this.hornActive;
  }

  public playIndicatorClick(on = true): void {
    if (!this.ctx || !this.effectsGain || !this.unlocked || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(on ? 1180 : 860, now);
    g.gain.setValueAtTime(0.075, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
    osc.connect(g);
    g.connect(this.effectsGain);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  public playGearShift(direction: 'up' | 'down' = 'up', isManual = false): void {
    if (!this.ctx || !this.effectsGain || !this.unlocked || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const gainScale = isManual ? 1.25 : 1.0;

    // Pneumatic sequential actuator pop
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = direction === 'up' ? 420 : 580;
    f.Q.value = 1.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14 * gainScale, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    src.connect(f);
    f.connect(g);
    g.connect(this.effectsGain);
    src.start(now);
    src.stop(now + 0.075);

    // Downshift throttle-blip chirp vs upshift mechanical clunk
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = direction === 'down' ? 'sawtooth' : 'triangle';
    if (direction === 'down') {
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(295, now + 0.055);
      osc.frequency.exponentialRampToValueAtTime(185, now + 0.12);
      og.gain.setValueAtTime(0.11 * gainScale, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(og);
      og.connect(this.effectsGain);
      osc.start(now);
      osc.stop(now + 0.14);
    } else {
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.05);
      og.gain.setValueAtTime(0.1 * gainScale, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(og);
      og.connect(this.effectsGain);
      osc.start(now);
      osc.stop(now + 0.065);
    }
  }

  private playGravelPing(): void {
    if (!this.ctx || !this.effectsGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 1800 + Math.random() * 1400;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    src.connect(f);
    f.connect(g);
    g.connect(this.effectsGain);
    src.start(now);
    src.stop(now + 0.04);
  }

  public playCrowdCheer(): void {
    if (!this.ctx || !this.ambienceGain || !this.noiseBuffer || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 720;
    f.Q.value = 1.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.45, now + 0.25);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.8);
    src.connect(f);
    f.connect(g);
    g.connect(this.ambienceGain);
    src.start(now);
    src.stop(now + 1.85);
  }

  public playImpact(severity: number, isCarContact: boolean): void {
    if (!this.ctx || !this.effectsGain || !this.unlocked || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    if (now - this.lastImpactTime < 0.09) return;
    this.lastImpactTime = now;

    const s = Math.max(0.15, Math.min(1, severity));

    // Low chassis thud
    const thudOsc = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thudOsc.type = 'sine';
    thudOsc.frequency.setValueAtTime(isCarContact ? 150 : 115, now);
    thudOsc.frequency.exponentialRampToValueAtTime(38, now + 0.12 + s * 0.08);
    thudGain.gain.setValueAtTime(0.28 + s * 0.45, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15 + s * 0.1);
    thudOsc.connect(thudGain);
    thudGain.connect(this.effectsGain);
    thudOsc.start(now);
    thudOsc.stop(now + 0.25);

    // Metallic crunch / scrape noise burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = isCarContact ? 1350 + s * 750 : 780 + s * 450;
    filt.Q.value = isCarContact ? 1.8 : 1.1;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.18 + s * 0.38, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1 + s * 0.14);
    src.connect(filt);
    filt.connect(nGain);
    nGain.connect(this.effectsGain);
    src.start(now);
    src.stop(now + 0.28);
  }

  public playCoachCallout(message: string, priority: 'normal' | 'high' = 'normal', role: RadioVoiceRole = 'engineer'): void {
    const coDriver = role === 'codriver';
    if (!message || (!coDriver && (this.settings.coachVoice === false || this.speakingCoDriver))) return;
    if (this.settings.master <= 0.04 || this.settings.effects <= 0.04) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const previous = this.lastCallByRole.get(role);
    const minCooldown = coDriver ? 1200 : priority === 'high' ? 2200 : 4200;
    if (previous && nowMs - previous.time < (previous.text === message ? 7500 : minCooldown)) return;
    this.lastCallByRole.set(role, { text: message, time: nowMs });

    // Subtle race-engineer radio chirp
    if (this.ctx && this.effectsGain && this.unlocked && this.ctx.state === 'running') {
      const now = this.ctx.currentTime;
      const chirp = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      chirp.type = 'sine';
      chirp.frequency.setValueAtTime(920, now);
      chirp.frequency.setValueAtTime(1280, now + 0.045);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      chirp.connect(g);
      g.connect(this.effectsGain);
      chirp.start(now);
      chirp.stop(now + 0.1);
    }

    const clips: Record<string, string> = {
      'Easy left.': 'easy-left', 'Easy right.': 'easy-right', 'Tight left.': 'tight-left', 'Tight right.': 'tight-right',
      'Gravel ahead.': 'gravel', 'Dirt ahead.': 'dirt', 'Mud ahead.': 'mud', 'Asphalt ahead.': 'asphalt',
      'I will lift on the next straight. Pass when clear.': 'swap-clear',
      'No safe swap right now. I will hold position.': 'swap-hold',
      'Safety car deployed. Hold position.': 'safety',
      'Virtual safety car. Slow down. No passing.': 'virtual',
      'Safety car in. No passing until the line.': 'restart',
      'Stage start. Your clock is running.': 'stage-start',
      'Final lap. The chequered flag is next time around.': 'final-lap',
    };
    const clip = clips[message];
    if (clip && this.ctx && this.effectsGain) {
      const voice = this.settings.radioVoices?.[role];
      if (priority === 'normal' && !coDriver && (this.radioLoading || this.radioClip || window.speechSynthesis?.speaking)) return;
      const token = ++this.speechSequence;
      this.radioClip?.stop();
      this.radioClip = null;
      window.speechSynthesis?.cancel();
      const gender = voice?.gender ?? (role === 'adviser' ? 'masculine' : 'feminine');
      const path = import.meta.env.BASE_URL + 'sfx/radio/' + clip + (gender === 'masculine' ? '-m.wav' : '-f.wav');
      const ctx = this.ctx;
      const destination = this.effectsGain;
      this.radioLoading = true;
      this.speakingCoDriver = coDriver;
      let buffer = this.radioBuffers.get(path);
      if (!buffer) {
        buffer = fetch(path).then(response => {
          if (!response.ok) throw new Error('Radio clip unavailable');
          return response.arrayBuffer();
        }).then(bytes => ctx.decodeAudioData(bytes)).catch(error => {
          this.radioBuffers.delete(path);
          throw error;
        });
        this.radioBuffers.set(path, buffer);
      }
      const finish = () => {
        if (token !== this.speechSequence) return;
        this.radioClip = null;
        this.radioLoading = false;
        this.speakingCoDriver = false;
      };
      void buffer.then(data => {
        if (token !== this.speechSequence) return;
        const audio = ctx.createBufferSource();
        audio.buffer = data;
        audio.playbackRate.value = voice?.style === 'competitive' ? 1.1 : voice?.style === 'relaxed' ? .96 : 1;
        audio.connect(destination);
        audio.onended = finish;
        this.radioLoading = false;
        this.radioClip = audio;
        audio.start();
      }).catch(finish);
      return;
    }

    if (this.radioLoading || this.radioClip) return;
    // Dynamic strategist messages cannot be recorded in advance.
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const synth = window.speechSynthesis;
        if (coDriver || priority === 'high') {
          synth.cancel();
        } else if (synth.speaking) {
          return;
        }
        const utter = new SpeechSynthesisUtterance(message);
        const profile = this.settings.radioVoices?.[role] ?? {
          gender: role === 'adviser' ? 'masculine' : 'feminine',
          style: role === 'adviser' ? 'competitive' : role === 'teammate' ? 'team_builder' : 'calm',
        };
        const voices = synth.getVoices();
        const genderPattern = profile.gender === 'feminine'
          ? /\bfemale\b|\bwoman\b|samantha|karen|victoria|susan|tessa|moira|fiona|ava|zira|jenny|aria|siri/i
          : /\bmale\b|\bman\b|daniel|david|alex|james|mark|george|oliver|guy|tom/i;
        const language = 'en';
        utter.lang = 'en-GB';
        const voice = voices.find((item) => genderPattern.test(item.name) && item.lang.toLowerCase().startsWith(language))
          ?? voices.find((item) => item.lang.toLowerCase().startsWith(language));
        if (voice) utter.voice = voice;
        const style = profile.style;
        utter.rate = style === 'calm' || style === 'relaxed' ? .96 : style === 'competitive' ? 1.08 : 1;
        utter.pitch = style === 'funny' ? 1.05 : 1;
        utter.volume = Math.max(0.05, Math.min(1, this.settings.master * this.settings.effects * 1.1));
        const token = ++this.speechSequence;
        this.speakingCoDriver = coDriver;
        const finish = () => {
          if (token === this.speechSequence) this.speakingCoDriver = false;
        };
        utter.onend = finish;
        utter.onerror = finish;
        const gain = this.engineGain?.gain;
        if (gain && this.ctx) {
          const now = this.ctx.currentTime;
          gain.cancelScheduledValues(now);
          gain.setTargetAtTime(this.settings.engine * .11, now, .035);
          gain.setTargetAtTime(this.settings.engine * .28, now + Math.min(6, message.length * .055 + .5), .12);
        }
        synth.speak(utter);
      } catch {
        this.speakingCoDriver = false; // The HUD still shows the call if speech is unavailable.
      }
    }
  }

  public cancelCoachSpeech(): void {
    ++this.speechSequence;
    this.radioClip?.stop();
    this.radioClip = null;
    this.radioLoading = false;
    this.speakingCoDriver = false;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        this.speakingCoDriver = false;
        this.lastCallByRole.clear();
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  public silenceLooping(): void {
    this.hornActive = false;
    this.lastGear = null;
    this.lastDrivingUpdate = -Infinity;
    this.cancelCoachSpeech();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.engineActiveGain?.gain.setTargetAtTime(0, now, 0.03);
    this.surfaceGain?.gain.setTargetAtTime(0, now, 0.03);
    this.ambienceActiveGain?.gain.setTargetAtTime(0, now, 0.03);
    this.hornGain?.gain.setTargetAtTime(0, now, 0.015);
  }
}

export const soundEngine = new SoundEngine();
