// ===============================================================================================================
// christmas-music.js — Shared Procedural Christmas Felt-Piano & Hall Reverb Soundtrack across 3D / Papercraft / ASCII
//                      Reuses FeltPianoPlayer from ./papercraft/lib/paper-music.js (zero external audio files).
// ===============================================================================================================

import { FeltPianoPlayer } from './papercraft/lib/paper-music.js';

// Cozy 12-bar Christmas carol arrangement (Jingle Bells -> Silent Night winter warmth in C Major)
const CHRISTMAS_CAROL_BARS = [
  // Bars 1-4: Jingle Bells warm felt-piano motif
  { beats: 4, chord: [60, 64, 67, 71], bass: [[0, 48], [2, 55]], melody: [[0, 76], [1, 76], [2, 76]] },
  { beats: 4, chord: [57, 60, 64, 67], bass: [[0, 45], [2, 52]], melody: [[0, 76], [1, 76], [2, 76]] },
  { beats: 4, chord: [53, 57, 60, 64], bass: [[0, 41], [2, 48]], melody: [[0, 76], [1, 79], [2, 72], [3, 74]] },
  { beats: 4, chord: [55, 59, 62, 65], bass: [[0, 43], [2, 50]], melody: [[0, 76], [2.5, 74, 0.21], [3.5, 72, 0.2]] },
  // Bars 5-8: Turnaround resolution
  { beats: 4, chord: [53, 57, 60, 65], bass: [[0, 41], [2, 45]], melody: [[0, 77], [1, 77], [2, 77], [3, 77]] },
  { beats: 4, chord: [60, 64, 67, 72], bass: [[0, 48], [2, 52]], melody: [[0, 77], [1, 76], [2, 76], [3, 76]] },
  { beats: 4, chord: [50, 57, 62, 66], bass: [[0, 50], [2, 43]], melody: [[0, 76], [1, 74], [2, 74], [3, 76]] },
  { beats: 4, chord: [55, 59, 62, 67], bass: [[0, 43], [2, 48]], melody: [[0, 74], [2, 79, 0.23]] },
  // Bars 9-12: Gentle Silent Night lullaby bridge
  { beats: 4, chord: [60, 64, 67, 72], bass: [[0, 48], [2, 55]], melody: [[0, 79], [1.5, 81, 0.23], [2, 79], [3, 76]] },
  { beats: 4, chord: [55, 59, 62, 67], bass: [[0, 43], [2, 50]], melody: [[0, 79], [1.5, 81, 0.23], [2, 79], [3, 76]] },
  { beats: 4, chord: [53, 57, 60, 64], bass: [[0, 41], [2, 50]], melody: [[0, 86, 0.25], [2, 86, 0.24], [3, 83, 0.22]] },
  { beats: 4, chord: [60, 64, 67, 71], bass: [[0, 48], [2, 43]], melody: [[0, 84, 0.26], [2, 79, 0.21]] },
];

const VARIANT_CONFIG = {
  blender: { bpm: 80, gain: 0.46, wet: 0.36, seed: 17, label: '3D 夜雪圣诞乐' },
  papercraft: { bpm: 76, gain: 0.48, wet: 0.32, seed: 23, label: '纸艺八音盒' },
  ascii: { bpm: 84, gain: 0.44, wet: 0.40, seed: 31, label: '终端铃音雪曲' },
};

class ChristmasMusicController {
  constructor(variant = 'blender', buttonId = 'btn-music') {
    const cfg = VARIANT_CONFIG[variant] || VARIANT_CONFIG.blender;
    this.variant = variant;
    this.cfg = cfg;
    this.buttonId = buttonId;
    this.player = new FeltPianoPlayer({
      bpm: cfg.bpm,
      gain: cfg.gain,
      dry: 0.85,
      wet: cfg.wet,
      reverbDuration: 2.2,
      seed: cfg.seed,
      chordVel: 0.13,
      bassVel: 0.18,
      melodyVel: 0.23,
      bars: CHRISTMAS_CAROL_BARS,
    });
    this.started = false;
    this.muted = false;
    this.stillMode = new URLSearchParams(location.search).has('still');
    this._bindUI();
  }

  _getButton() {
    return document.getElementById(this.buttonId);
  }

  _updateButtonUI() {
    const btn = this._getButton();
    if (!btn) return;
    if (this.muted) {
      btn.textContent = '♪ 音乐:关';
      btn.classList.remove('active-music');
    } else if (this.started) {
      btn.textContent = '♫ 音乐:开';
      btn.classList.add('active-music');
    } else {
      btn.textContent = '♫ 音乐:待播放';
      btn.classList.remove('active-music');
    }
    btn.title = `${this.cfg.label} (快捷键 M)`;
  }

  async enableAndPlay() {
    this.muted = false;
    try {
      this.player.unlock();
      if (!this.started) {
        this.started = true;
        await this.player.start();
      } else {
        this.player.setMuted(false);
        if (!this.player.running) await this.player.start();
      }
    } catch {
      // AudioContext blocked until real user gesture
    }
    this._updateButtonUI();
  }

  async toggle() {
    if (!this.started) {
      await this.enableAndPlay();
      return !this.muted;
    }
    this.muted = !this.muted;
    this.player.setMuted(this.muted);
    if (!this.muted && !this.player.running) {
      await this.player.start();
    }
    this._updateButtonUI();
    return !this.muted;
  }

  chime(notes = [72, 76, 79, 84]) {
    if (!this.started || this.muted) return;
    this.player.chime(notes, { vel: 0.11, step: 0.065 });
  }

  getState() {
    return {
      variant: this.variant,
      label: this.cfg.label,
      started: this.started,
      muted: this.muted,
      running: this.player.running,
    };
  }

  _bindUI() {
    const btn = this._getButton();
    btn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggle();
    });

    // Auto-start seamlessly on visitor's very first pointer/keyboard interaction (respects Chrome autoplay policy cleanly)
    const onFirstGesture = (e) => {
      if (this.stillMode || this.started || this.muted) return;
      if (e.target && e.target.id === this.buttonId) return;
      if (e.type === 'keydown' && e.key && e.key.toLowerCase() === 'm') return;
      this.enableAndPlay();
      removeUnlockListeners();
    };

    const removeUnlockListeners = () => {
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('keydown', onFirstGesture, true);
    };

    if (!this.stillMode) {
      window.addEventListener('pointerdown', onFirstGesture, true);
      window.addEventListener('keydown', onFirstGesture, true);
    }

    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        removeUnlockListeners();
        this.toggle();
      }
    });

    this._updateButtonUI();
  }
}

let sharedController = null;

export function getPageMusic() {
  if (!sharedController) {
    const variant = document.body?.dataset?.musicVariant || 'blender';
    sharedController = new ChristmasMusicController(variant, 'btn-music');
    window.__christmasMusic = sharedController;
  }
  return sharedController;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => getPageMusic());
} else {
  getPageMusic();
}
