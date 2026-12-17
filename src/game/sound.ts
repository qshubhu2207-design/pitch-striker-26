// Procedural Web Audio API Foley, Weather Ambience, Broadcast Stings & Web Speech Commentary Engine

import { CommentaryCategory } from './types';
import {
  computeSeamlessLoopPlan,
  LOCKER_ROOM_INTRO_START_SEC,
  LOCKER_ROOM_LOOP_END_SEC,
  LOCKER_ROOM_LOOP_START_SEC,
  LOCKER_ROOM_XFADE_SEC,
  synthesizeSeamlessIntroLoopChannels,
} from './audioLoopSeamless';

export {
  LOCKER_ROOM_INTRO_START_SEC,
  LOCKER_ROOM_LOOP_START_SEC,
  LOCKER_ROOM_LOOP_END_SEC,
  LOCKER_ROOM_XFADE_SEC,
};

export const TOUCH_SOUND_COOLDOWN_SEC = 0.25;
export const LOCKER_ROOM_AUDIO_SRC =
  '/assets/aistudio/vidssave.com_Godzilla-0.0_Godzilla_Suite_128KBPS_4519b2d8.mp3';
export const LOCKER_ROOM_BGM_VOLUME = 0.26;

export interface LockerRoomMusicState {
  active: boolean;
  playing: boolean;
  muted: boolean;
  introStart: number;
  loopStart: number;
  loopEnd: number;
  crossfadeSec: number;
  stereoCorrelation: number;
  volume: number;
  src: string;
}

interface BuiltLockerRoomLoopAsset {
  buffer: AudioBuffer;
  loopStartOffsetSec: number;
  loopEndOffsetSec: number;
  stereoCorrelation: number;
}

export function computeAudioLoopWindow(
  durationSec: number,
  requestedStartSec = LOCKER_ROOM_LOOP_START_SEC,
  requestedEndSec = LOCKER_ROOM_LOOP_END_SEC
): { loopStart: number; loopEnd: number } {
  const plan = computeSeamlessLoopPlan(durationSec, {
    introStartSec: Math.min(LOCKER_ROOM_INTRO_START_SEC, requestedStartSec),
    loopStartSec: requestedStartSec,
    loopEndSec: requestedEndSec,
  });
  return { loopStart: plan.loopStartSec, loopEnd: plan.loopEndSec };
}

class StadiumSoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;
  private voiceEnabled: boolean = true;
  private ambienceSource: AudioBufferSourceNode | null = null;
  private ambienceFilter: BiquadFilterNode | null = null;
  private ambienceGain: GainNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private lockerRoomActive: boolean = false;
  private lockerRoomAsset: BuiltLockerRoomLoopAsset | null = null;
  private lockerRoomLoadPromise: Promise<BuiltLockerRoomLoopAsset | null> | null =
    null;
  private lockerRoomSource: AudioBufferSourceNode | null = null;
  private lockerRoomGain: GainNode | null = null;
  private lockerRoomSessionId: number = 0;
  private lockerRoomFallbackAudio: HTMLAudioElement | null = null;
  private lockerRoomFallbackRaf: number | null = null;
  private lastTouchTimestampSec: number = -10;
  private lastBounceTimestampSec: number = -10;
  private lastSpeechTimestampMs: number = 0;
  private isPlayingMatch: boolean = false;
  private currentExcitement: number = 0.2;
  private isRainWeather: boolean = false;

  constructor() {
    if (typeof window !== 'undefined') {
      const unlockAudio = () => {
        if (!this.muted && this.isPlayingMatch) {
          this.syncAmbience(true, this.currentExcitement, this.isRainWeather);
        }
        if (!this.muted && this.lockerRoomActive) {
          this.ensureLockerRoomPlayback();
        }
      };
      window.addEventListener('pointerdown', unlockAudio, { passive: true });
      window.addEventListener('keydown', unlockAudio, { passive: true });
    }
  }

  private getContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (mute && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore if unavailable
      }
    }
    if (this.ambienceGain && this.ctx) {
      this.ambienceGain.gain.setTargetAtTime(
        mute ? 0.0001 : this.isPlayingMatch ? 0.048 : 0.0001,
        this.ctx.currentTime,
        0.08
      );
    }
    if (this.rainGain && this.ctx) {
      this.rainGain.gain.setTargetAtTime(
        mute || !this.isPlayingMatch || !this.isRainWeather ? 0.0001 : 0.032,
        this.ctx.currentTime,
        0.1
      );
    }
    if (this.lockerRoomGain && this.ctx) {
      this.lockerRoomGain.gain.setTargetAtTime(
        mute || !this.lockerRoomActive ? 0.0001 : LOCKER_ROOM_BGM_VOLUME,
        this.ctx.currentTime,
        0.08
      );
    }
    if (this.lockerRoomFallbackAudio) {
      this.lockerRoomFallbackAudio.volume =
        mute || !this.lockerRoomActive ? 0 : LOCKER_ROOM_BGM_VOLUME;
    }
    if (!mute && this.lockerRoomActive && !this.lockerRoomSource) {
      this.ensureLockerRoomPlayback();
    }
  }

  public unlockFromUserGesture(): void {
    this.getContext();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public getLockerRoomMusicState(): LockerRoomMusicState {
    const isPlayingWebAudio = Boolean(
      this.lockerRoomActive &&
        !this.muted &&
        this.lockerRoomSource &&
        this.ctx?.state !== 'suspended'
    );
    const isPlayingFallback = Boolean(
      this.lockerRoomActive &&
        !this.muted &&
        this.lockerRoomFallbackAudio &&
        !this.lockerRoomFallbackAudio.paused
    );
    return {
      active: this.lockerRoomActive,
      playing: isPlayingWebAudio || isPlayingFallback,
      muted: this.muted,
      introStart: LOCKER_ROOM_INTRO_START_SEC,
      loopStart: LOCKER_ROOM_LOOP_START_SEC,
      loopEnd: LOCKER_ROOM_LOOP_END_SEC,
      crossfadeSec: LOCKER_ROOM_XFADE_SEC,
      stereoCorrelation: this.lockerRoomAsset?.stereoCorrelation ?? 0,
      volume: LOCKER_ROOM_BGM_VOLUME,
      src: LOCKER_ROOM_AUDIO_SRC,
    };
  }

  private buildSeamlessLoopAsset(
    ctx: AudioContext,
    decoded: AudioBuffer
  ): BuiltLockerRoomLoopAsset {
    const srcChannels: Float32Array[] = [];
    for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
      srcChannels.push(decoded.getChannelData(ch));
    }

    const synthesized = synthesizeSeamlessIntroLoopChannels(
      srcChannels,
      decoded.sampleRate
    );
    const outLength = synthesized.channels[0]?.length ?? 1;
    const outBuffer = ctx.createBuffer(
      synthesized.channels.length,
      outLength,
      decoded.sampleRate
    );
    for (let ch = 0; ch < synthesized.channels.length; ch++) {
      outBuffer.getChannelData(ch).set(synthesized.channels[ch]);
    }

    return {
      buffer: outBuffer,
      loopStartOffsetSec: synthesized.loopStartSec,
      loopEndOffsetSec: synthesized.loopEndSec,
      stereoCorrelation: synthesized.stereoCorrelation,
    };
  }

  private loadLockerRoomAsset(
    ctx: AudioContext
  ): Promise<BuiltLockerRoomLoopAsset | null> {
    if (this.lockerRoomAsset) {
      return Promise.resolve(this.lockerRoomAsset);
    }
    if (this.lockerRoomLoadPromise) {
      return this.lockerRoomLoadPromise;
    }
    if (typeof fetch === 'undefined') {
      return Promise.resolve(null);
    }

    this.lockerRoomLoadPromise = fetch(LOCKER_ROOM_AUDIO_SRC)
      .then((res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return res.arrayBuffer();
      })
      .then((arr) => ctx.decodeAudioData(arr))
      .then((decoded) => {
        const asset = this.buildSeamlessLoopAsset(ctx, decoded);
        this.lockerRoomAsset = asset;
        return asset;
      })
      .catch(() => {
        this.lockerRoomLoadPromise = null;
        return null;
      });

    return this.lockerRoomLoadPromise;
  }

  private startLockerRoomFallback(): void {
    if (typeof Audio === 'undefined') return;
    this.stopLockerRoomFallback();
    const audio = new Audio(LOCKER_ROOM_AUDIO_SRC);
    audio.preload = 'auto';
    audio.volume = this.muted ? 0 : LOCKER_ROOM_BGM_VOLUME;
    this.lockerRoomFallbackAudio = audio;

    const seekAndPlay = () => {
      if (!this.lockerRoomActive || this.lockerRoomFallbackAudio !== audio) return;
      const plan = computeSeamlessLoopPlan(audio.duration);
      try {
        audio.currentTime = plan.introStartSec;
      } catch {
        // Ignore seek errors before metadata loads
      }
      audio.play().catch(() => {});

      const monitorLoop = () => {
        if (!this.lockerRoomActive || this.lockerRoomFallbackAudio !== audio) {
          return;
        }
        if (
          audio.currentTime >= plan.loopEndSec - 0.03 ||
          audio.currentTime < plan.introStartSec - 0.1
        ) {
          audio.currentTime = plan.loopStartSec;
        }
        this.lockerRoomFallbackRaf = requestAnimationFrame(monitorLoop);
      };
      this.lockerRoomFallbackRaf = requestAnimationFrame(monitorLoop);
    };

    if (audio.readyState >= 1) {
      seekAndPlay();
    } else {
      audio.addEventListener('loadedmetadata', seekAndPlay, { once: true });
    }
  }

  private stopLockerRoomFallback(): void {
    if (
      this.lockerRoomFallbackRaf !== null &&
      typeof cancelAnimationFrame !== 'undefined'
    ) {
      cancelAnimationFrame(this.lockerRoomFallbackRaf);
      this.lockerRoomFallbackRaf = null;
    }
    if (this.lockerRoomFallbackAudio) {
      try {
        this.lockerRoomFallbackAudio.pause();
        this.lockerRoomFallbackAudio.src = '';
      } catch {
        // Ignore teardown issues
      }
      this.lockerRoomFallbackAudio = null;
    }
  }

  private ensureLockerRoomPlayback(): void {
    if (!this.lockerRoomActive || this.muted) return;
    const ctx = this.getContext();
    if (!ctx) {
      this.startLockerRoomFallback();
      return;
    }

    if (this.lockerRoomSource && this.lockerRoomGain) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      this.lockerRoomGain.gain.setTargetAtTime(
        LOCKER_ROOM_BGM_VOLUME,
        ctx.currentTime,
        0.12
      );
      return;
    }

    const sessionId = this.lockerRoomSessionId;
    this.loadLockerRoomAsset(ctx).then((asset) => {
      if (!this.lockerRoomActive || this.lockerRoomSessionId !== sessionId) {
        return;
      }
      if (!asset) {
        this.startLockerRoomFallback();
        return;
      }
      if (this.lockerRoomSource) return;

      try {
        const source = ctx.createBufferSource();
        source.buffer = asset.buffer;
        source.loop = true;
        // Enter naturally at 0:48.0, then wrap sample-accurately across the complete A+B musical phrase
        source.loopStart = asset.loopStartOffsetSec;
        source.loopEnd = asset.loopEndOffsetSec;

        const gain = ctx.createGain();
        const now = ctx.currentTime;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(
          this.muted ? 0.0001 : LOCKER_ROOM_BGM_VOLUME,
          now + 0.45
        );

        source.connect(gain);
        gain.connect(ctx.destination);
        source.start(now, 0);

        this.lockerRoomSource = source;
        this.lockerRoomGain = gain;
      } catch {
        this.startLockerRoomFallback();
      }
    });
  }

  /**
   * Starts seamless looped Locker Room soundtrack (natural 0:48 entrance + beat-locked A+B cycle).
   */
  public startLockerRoomMusic(): void {
    if (this.lockerRoomActive) {
      this.ensureLockerRoomPlayback();
      return;
    }
    this.lockerRoomActive = true;
    this.lockerRoomSessionId += 1;
    this.ensureLockerRoomPlayback();
  }

  /**
   * Cleanly fades out and stops the Locker Room soundtrack upon leaving the Locker Room.
   */
  public stopLockerRoomMusic(): void {
    this.lockerRoomActive = false;
    this.lockerRoomSessionId += 1;
    this.stopLockerRoomFallback();

    const source = this.lockerRoomSource;
    const gain = this.lockerRoomGain;
    this.lockerRoomSource = null;
    this.lockerRoomGain = null;

    if (source && gain && this.ctx) {
      const now = this.ctx.currentTime;
      try {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
        source.stop(now + 0.2);
      } catch {
        try {
          source.stop();
        } catch {
          // Ignore if already stopped
        }
      }
    } else if (source) {
      try {
        source.stop();
      } catch {
        // Ignore
      }
    }
  }

  public setVoiceEnabled(enabled: boolean): void {
    this.voiceEnabled = enabled;
    if (!enabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  public isVoiceEnabled(): boolean {
    return this.voiceEnabled;
  }

  private pitchVariation(baseFreq: number, range = 0.06): number {
    return baseFreq * (1 + (Math.random() * 2 - 1) * range);
  }

  /**
   * Continuous subtle stadium crowd ambience (filtered pink-noise murmur) + optional rain downpour layer
   * that swells during penalty-box attacks, hushes during VAR checks, and roars on goals.
   */
  public syncAmbience(
    isPlaying: boolean,
    excitementLevel: number,
    isRain = false
  ): void {
    this.isPlayingMatch = isPlaying;
    this.currentExcitement = excitementLevel;
    this.isRainWeather = isRain;

    if (this.muted || !isPlaying) {
      if (this.ambienceGain && this.ctx) {
        this.ambienceGain.gain.setTargetAtTime(
          0.0001,
          this.ctx.currentTime,
          0.12
        );
      }
      if (this.rainGain && this.ctx) {
        this.rainGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.12);
      }
      return;
    }

    const ctx = this.getContext();
    if (!ctx) return;

    if (!this.ambienceSource) {
      try {
        const duration = 4.0;
        const bufferSize = Math.floor(ctx.sampleRate * duration);
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        // Paul Kellet pink-noise filter for warm, organic stadium crowd murmur
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
        let b3 = 0;
        let b4 = 0;
        let b5 = 0;
        let b6 = 0;
        for (let i = 0; i < bufferSize; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
          b6 = white * 0.115926;
          const swell = 0.85 + 0.15 * Math.sin((i / bufferSize) * Math.PI * 4);
          data[i] = pink * 0.045 * swell;
        }

        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 460;
        filter.Q.value = 0.75;

        const gain = ctx.createGain();
        gain.gain.value = 0.045;

        source.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        source.start();

        this.ambienceSource = source;
        this.ambienceFilter = filter;
        this.ambienceGain = gain;

        // Rain texture loop (high-bandpass filtered white/pink mist hiss)
        const rainBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const rData = rainBuf.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          rData[i] = (Math.random() * 2 - 1) * 0.12;
        }
        const rSource = ctx.createBufferSource();
        rSource.buffer = rainBuf;
        rSource.loop = true;
        const rFilter = ctx.createBiquadFilter();
        rFilter.type = 'bandpass';
        rFilter.frequency.value = 2200;
        rFilter.Q.value = 0.65;
        const rGain = ctx.createGain();
        rGain.gain.value = 0.0001;
        rSource.connect(rFilter);
        rFilter.connect(rGain);
        rGain.connect(ctx.destination);
        rSource.start();
        this.rainSource = rSource;
        this.rainGain = rGain;
      } catch {
        // Ignore if AudioContext is awaiting first user gesture
      }
    }

    if (this.ambienceGain && this.ambienceFilter) {
      const clampedExcitement = Math.max(0, Math.min(1, excitementLevel));
      // When excitementLevel is near 0 (e.g. VAR suspense hush), drop crowd murmur to a tense whisper
      const targetGain = 0.016 + clampedExcitement * 0.11;
      const targetFreq = 320 + clampedExcitement * 540;
      this.ambienceGain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.16);
      this.ambienceFilter.frequency.setTargetAtTime(
        targetFreq,
        ctx.currentTime,
        0.16
      );
    }

    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(
        isRain ? 0.032 : 0.0001,
        ctx.currentTime,
        0.2
      );
    }
  }

  /**
   * Soft, muted leather touch / pass foley sound.
   * Gated by a strict 0.25s minimum cooldown and scaled in volume/pitch by actual impulse velocity.
   * Never plays during continuous proximity dribbling.
   */
  public playPassKick(impulseSpeed = 520): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    if (now - this.lastTouchTimestampSec < TOUCH_SOUND_COOLDOWN_SEC) {
      return;
    }
    this.lastTouchTimestampSec = now;

    // Normalize impulse velocity (180..850 units/s) -> intensity [0.25..1.0]
    const normVel = Math.max(
      0.25,
      Math.min(1.0, (impulseSpeed - 120) / 680)
    );

    // 1. Muted low-pass leather membrane thud
    const membrane = ctx.createOscillator();
    const lpFilter = ctx.createBiquadFilter();
    const thudGain = ctx.createGain();

    membrane.type = 'sine';
    const startFreq = this.pitchVariation(105 + normVel * 38, 0.05);
    membrane.frequency.setValueAtTime(startFreq, now);
    membrane.frequency.exponentialRampToValueAtTime(38, now + 0.068);

    lpFilter.type = 'lowpass';
    lpFilter.frequency.setValueAtTime(260 + normVel * 140, now);
    lpFilter.Q.value = 0.9;

    const peakGain = 0.09 + normVel * 0.14;
    thudGain.gain.setValueAtTime(0.001, now);
    thudGain.gain.linearRampToValueAtTime(peakGain, now + 0.004);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.072);

    membrane.connect(lpFilter);
    lpFilter.connect(thudGain);
    thudGain.connect(ctx.destination);
    membrane.start(now);
    membrane.stop(now + 0.075);

    // 2. Subtle leather surface brush transient (bandpass filtered short noise)
    const slapLen = Math.floor(ctx.sampleRate * 0.032);
    const slapBuf = ctx.createBuffer(1, slapLen, ctx.sampleRate);
    const slapData = slapBuf.getChannelData(0);
    for (let i = 0; i < slapLen; i++) {
      slapData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (slapLen * 0.28));
    }
    const slapNoise = ctx.createBufferSource();
    slapNoise.buffer = slapBuf;

    const slapFilter = ctx.createBiquadFilter();
    slapFilter.type = 'bandpass';
    slapFilter.frequency.setValueAtTime(
      this.isRainWeather ? 920 + normVel * 320 : 340 + normVel * 180,
      now
    );
    slapFilter.Q.value = 1.4;

    const slapGain = ctx.createGain();
    slapGain.gain.setValueAtTime(
      (this.isRainWeather ? 0.068 : 0.045) * normVel,
      now
    );
    slapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);

    slapNoise.connect(slapFilter);
    slapFilter.connect(slapGain);
    slapGain.connect(ctx.destination);
    slapNoise.start(now);
  }

  /**
   * Micro-detail turf bounce thud & wet grass splash foley when an airborne ball hits the pitch
   */
  public playTurfBounce(impactVy: number, isRain = false): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    if (now - this.lastBounceTimestampSec < 0.14) return;
    this.lastBounceTimestampSec = now;

    const intensity = Math.max(0.15, Math.min(0.95, Math.abs(impactVy) / 220));

    // Soft damped turf thud
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(78 + intensity * 24, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.055);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.075 * intensity, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.06);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);

    // If raining, layer a crisp water droplet spray hiss
    if (isRain) {
      const len = Math.floor(ctx.sampleRate * 0.085);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.35));
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2450, now);
      bp.Q.value = 1.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.065 * intensity, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      src.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      src.start(now);
    }
  }

  /**
   * Micro-detail Goal Net Swish & Taut Nylon Cord Whip when the ball slams into the net mesh
   */
  public playNetSwish(impactSpeed = 760): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const norm = Math.max(0.35, Math.min(1.0, impactSpeed / 920));
    const duration = 0.28;
    const len = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);

    for (let i = 0; i < len; i++) {
      const t = i / len;
      // Fast attack + fluttering net cord envelope
      const flutter = 0.78 + 0.22 * Math.sin(t * Math.PI * 18);
      const env = Math.pow(t, 0.18) * Math.exp(-t * 4.8) * flutter;
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1450 + norm * 650, now);
    filter.frequency.exponentialRampToValueAtTime(480, now + duration);
    filter.Q.value = 1.8;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22 * norm, now);
    gain.gain.exponentialRampToValueAtTime(0.002, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  /**
   * Goalkeeper Latex Glove Palm Slap + Ball Compression Foley on Diving Saves
   */
  public playGloveSave(impulseSpeed = 640): void {
    const ctx = this.getContext();
    if (!ctx) return;

    this.playPassKick(impulseSpeed);
    const now = ctx.currentTime;
    const slapLen = Math.floor(ctx.sampleRate * 0.055);
    const slapBuf = ctx.createBuffer(1, slapLen, ctx.sampleRate);
    const data = slapBuf.getChannelData(0);
    for (let i = 0; i < slapLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (slapLen * 0.24));
    }
    const src = ctx.createBufferSource();
    src.buffer = slapBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1180, now);
    bp.Q.value = 2.1;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  /**
   * Crisp low-pass leather thump for powerful shots (no harsh sawtooth electronic buzz)
   */
  public playPowerShot(powerRatio = 0.8): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    this.lastTouchTimestampSec = now;

    const clampedPower = Math.min(1, Math.max(0.25, powerRatio));
    const intensity = 0.55 + 0.45 * clampedPower;

    // 1. Deep leather compression body thump through low-pass filter
    const bodyOsc = ctx.createOscillator();
    const subOsc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const mainGain = ctx.createGain();

    bodyOsc.type = 'sine';
    subOsc.type = 'triangle';

    const startFreq = this.pitchVariation(148 * intensity, 0.04);
    bodyOsc.frequency.setValueAtTime(startFreq, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(34, now + 0.115);

    subOsc.frequency.setValueAtTime(92, now);
    subOsc.frequency.exponentialRampToValueAtTime(29, now + 0.13);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(310 + clampedPower * 150, now);
    lp.frequency.exponentialRampToValueAtTime(110, now + 0.13);
    lp.Q.value = 1.15;

    mainGain.gain.setValueAtTime(0.001, now);
    mainGain.gain.linearRampToValueAtTime(0.32 * intensity, now + 0.005);
    mainGain.gain.exponentialRampToValueAtTime(0.001, now + 0.135);

    bodyOsc.connect(lp);
    subOsc.connect(lp);
    lp.connect(mainGain);
    mainGain.connect(ctx.destination);

    bodyOsc.start(now);
    subOsc.start(now);
    bodyOsc.stop(now + 0.14);
    subOsc.stop(now + 0.14);

    // 2. Crisp boot-on-leather impact snap (filtered transient burst)
    const snapLen = Math.floor(ctx.sampleRate * 0.045);
    const snapBuf = ctx.createBuffer(1, snapLen, ctx.sampleRate);
    const snapData = snapBuf.getChannelData(0);
    for (let i = 0; i < snapLen; i++) {
      snapData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (snapLen * 0.22));
    }
    const snapSource = ctx.createBufferSource();
    snapSource.buffer = snapBuf;

    const snapFilter = ctx.createBiquadFilter();
    snapFilter.type = 'lowpass';
    snapFilter.frequency.setValueAtTime(520 + clampedPower * 240, now);

    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.14 * intensity, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    snapSource.connect(snapFilter);
    snapFilter.connect(snapGain);
    snapGain.connect(ctx.destination);
    snapSource.start(now);
  }

  /**
   * Realistic metallic tubular ring for goalpost & crossbar woodwork hits
   */
  public playPostClang(): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. Hollow leather-on-steel impact transient
    this.playPassKick(780);

    // 2. Inharmonic tubular steel modal resonances
    const modes = [
      { freq: 342, decay: 0.42, amp: 0.14 },
      { freq: 618, decay: 0.34, amp: 0.11 },
      { freq: 1094, decay: 0.26, amp: 0.075 },
      { freq: 1685, decay: 0.18, amp: 0.045 },
    ];

    for (const m of modes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const f = this.pitchVariation(m.freq, 0.02);
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.985, now + m.decay);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(m.amp, now + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + m.decay);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + m.decay + 0.01);
    }
  }

  // Slide tackle turf brush swoosh (+ hydroplane water spray splash in rain)
  public playSlideTackle(isRain = false): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const duration = isRain ? 0.26 : 0.18;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isRain ? 1850 : 780, now);
    filter.frequency.exponentialRampToValueAtTime(
      isRain ? 540 : 240,
      now + duration
    );
    filter.Q.value = isRain ? 1.1 : 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(isRain ? 0.22 : 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.005, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  /**
   * VAR Check Suspense Sonar Pulse & Crowd Hush Trigger
   */
  public playVarCheckStart(): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Two-pulse broadcast VAR review tone + low tension sub swell
    const pulseTimes = [0, 0.45, 1.35];
    for (const offset of pulseTimes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(740, now + offset);
      osc.frequency.exponentialRampToValueAtTime(520, now + offset + 0.18);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.linearRampToValueAtTime(0.09, now + offset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.24);
    }
  }

  /**
   * VAR Final Decision Chime (Ascending resolution chord if goal/penalty confirmed, descending if disallowed)
   */
  public playVarDecision(confirmed: boolean): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = confirmed ? [523.25, 659.25, 783.99] : [587.33, 440.0];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.001, now + idx * 0.09);
      gain.gain.linearRampToValueAtTime(0.11, now + idx * 0.09 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.36);
    });
  }

  /**
   * Broadcast Audio Stings + Crisp Web Speech Voice Commentary Calls
   * Reacts to hat-tricks, woodwork hits, last-minute winners, red cards, VAR checks, and goals.
   */
  public announceCommentary(
    text: string,
    category: CommentaryCategory
  ): void {
    const ctx = this.getContext();
    if (ctx) {
      const now = ctx.currentTime;
      if (category === 'hat_trick' || category === 'last_minute_winner') {
        // Triumphant broadcast brass fanfare triad sting
        const chord =
          category === 'hat_trick'
            ? [440, 554.37, 659.25, 880]
            : [523.25, 659.25, 783.99, 1046.5];
        chord.forEach((f, i) => {
          const osc = ctx.createOscillator();
          const lp = ctx.createBiquadFilter();
          const g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(f, now + i * 0.06);
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(1400, now + i * 0.06);
          g.gain.setValueAtTime(0.001, now + i * 0.06);
          g.gain.linearRampToValueAtTime(0.085, now + i * 0.06 + 0.015);
          g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.48);
          osc.connect(lp);
          lp.connect(g);
          g.connect(ctx.destination);
          osc.start(now + i * 0.06);
          osc.stop(now + i * 0.06 + 0.5);
        });
      } else if (category === 'red_card') {
        // Dramatic low broadcast tension sting
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(164.81, now);
        osc.frequency.exponentialRampToValueAtTime(110.0, now + 0.45);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.14, now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.5);
      }
    }

    // Crisp Web Speech API Sportscaster Voice Call
    if (
      !this.muted &&
      this.voiceEnabled &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window
    ) {
      const nowMs = performance.now();
      const isHighPriority =
        category === 'hat_trick' ||
        category === 'last_minute_winner' ||
        category === 'goal' ||
        category === 'red_card' ||
        category === 'var_check' ||
        category === 'woodwork';
      if (!isHighPriority && nowMs - this.lastSpeechTimestampMs < 3400) {
        return;
      }
      this.lastSpeechTimestampMs = nowMs;
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'en-GB';
        utterance.rate =
          category === 'last_minute_winner' || category === 'hat_trick'
            ? 1.14
            : 1.08;
        utterance.pitch =
          category === 'last_minute_winner' || category === 'hat_trick'
            ? 1.12
            : category === 'red_card'
              ? 0.94
              : 1.04;
        utterance.volume = 0.78;
        window.speechSynthesis.speak(utterance);
      } catch {
        // Ignore if SpeechSynthesis is blocked by browser autoplay policy
      }
    }
  }

  /**
   * Internal helper to synthesize a realistic modulated referee pea-whistle blast
   * (dual detuned resonant carriers + 54Hz cork-pea AM/FM trill + breath air noise)
   */
  private triggerPeaWhistleBlast(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    baseFreq = 2840,
    peakVolume = 0.15
  ): void {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const peaLfo = ctx.createOscillator();
    const fmGain = ctx.createGain();
    const bandpass = ctx.createBiquadFilter();
    const mainGain = ctx.createGain();

    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(baseFreq, startTime);
    osc2.frequency.setValueAtTime(baseFreq * 1.038, startTime);

    // Cork pea rolling modulation (54Hz trill)
    peaLfo.type = 'sine';
    peaLfo.frequency.setValueAtTime(54, startTime);
    fmGain.gain.setValueAtTime(115, startTime);

    peaLfo.connect(fmGain);
    fmGain.connect(osc1.frequency);
    fmGain.connect(osc2.frequency);

    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime(baseFreq, startTime);
    bandpass.Q.value = 4.5;

    // Breathy air turbulence through the whistle fipple
    const breathLen = Math.max(128, Math.floor(ctx.sampleRate * duration));
    const breathBuf = ctx.createBuffer(1, breathLen, ctx.sampleRate);
    const breathData = breathBuf.getChannelData(0);
    for (let i = 0; i < breathLen; i++) {
      const trill = 0.65 + 0.35 * Math.sin((i / ctx.sampleRate) * Math.PI * 2 * 54);
      breathData[i] = (Math.random() * 2 - 1) * 0.25 * trill;
    }
    const breathNoise = ctx.createBufferSource();
    breathNoise.buffer = breathBuf;

    mainGain.gain.setValueAtTime(0.001, startTime);
    mainGain.gain.linearRampToValueAtTime(peakVolume, startTime + 0.018);
    mainGain.gain.setValueAtTime(
      peakVolume,
      startTime + Math.max(0.025, duration - 0.045)
    );
    mainGain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    osc1.connect(bandpass);
    osc2.connect(bandpass);
    breathNoise.connect(bandpass);
    bandpass.connect(mainGain);
    mainGain.connect(ctx.destination);

    osc1.start(startTime);
    osc2.start(startTime);
    peaLfo.start(startTime);
    breathNoise.start(startTime);

    osc1.stop(startTime + duration);
    osc2.stop(startTime + duration);
    peaLfo.stop(startTime + duration);
  }

  // Referee whistle trill (kickoff, set piece, half-time, full-time)
  public playWhistle(longWhistle = false): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    if (longWhistle) {
      // Official two-tone half-time / full-time whistle cadence
      this.triggerPeaWhistleBlast(ctx, now, 0.22, 2860, 0.14);
      this.triggerPeaWhistleBlast(ctx, now + 0.27, 0.52, 2790, 0.16);
    } else {
      this.triggerPeaWhistleBlast(ctx, now, 0.26, 2850, 0.14);
    }
  }

  // Sharp double-blast referee foul whistle
  public playFoulWhistle(): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    this.triggerPeaWhistleBlast(ctx, now, 0.15, 2940, 0.15);
    this.triggerPeaWhistleBlast(ctx, now + 0.19, 0.34, 2840, 0.16);
  }

  // Synthesized crowd groan / boo on harsh fouls or cards
  public playCrowdBoo(): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const duration = 0.85;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.sin((i / bufferSize) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(340, now);
    filter.frequency.linearRampToValueAtTime(215, now + duration);
    filter.Q.value = 2.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.004, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  // Synthesized crowd gasp ("Oooh!") on near-misses and post hits
  public playCrowdGasp(): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const duration = 0.58;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const t = i / bufferSize;
      const env = Math.pow(t, 0.22) * (1 - t);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(580, now);
    filter.frequency.exponentialRampToValueAtTime(940, now + 0.16);
    filter.frequency.exponentialRampToValueAtTime(410, now + duration);
    filter.Q.value = 1.8;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.004, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  // Stadium crowd cheer roar on goal
  public playGoalRoar(isHomeGoal: boolean): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const duration = 1.65;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const t = i / bufferSize;
      const env = Math.pow(Math.sin(t * Math.PI), 0.65);
      const white = Math.random() * 2 - 1;
      b0 = 0.99 * b0 + white * 0.08;
      b1 = 0.94 * b1 + white * 0.14;
      data[i] = (b0 + b1 + white * 0.18) * env * 0.45;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.linearRampToValueAtTime(
      isHomeGoal ? 1680 : 1240,
      now + 0.32
    );
    filter.frequency.linearRampToValueAtTime(640, now + duration);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.01, now);
    noiseGain.gain.linearRampToValueAtTime(
      isHomeGoal ? 0.34 : 0.24,
      now + 0.14
    );
    noiseGain.gain.exponentialRampToValueAtTime(0.005, now + duration);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);
  }
}

export const soundEngine = new StadiumSoundEngine();
