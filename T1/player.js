import { showMessage } from './hud.js';

export class PlayerHealth {
  constructor(audio, onDeath) {
    this.audio = audio;
    this.onDeath = onDeath;
    this.hp = 100;
    this.invincible = false;
    this.bar = document.querySelector('#health progress');
    this.status = document.querySelector('#health-status');
    this.refresh();
  }

  toggleInvincibility() {
    this.invincible = !this.invincible;
    this.refresh();
    showMessage(this.invincible ? 'Invencibilidade ativada' : 'Invencibilidade desativada');
  }

  takeHit(shielded) {
    this.audio.play(shielded ? 'block' : 'hurt');
    if (this.invincible || this.hp === 0) return false;
    this.hp = Math.max(0, this.hp - (shielded ? 1 : 10));
    this.refresh();
    if (this.hp > 0) return false;
    this.onDeath();
    return true;
  }

  refresh() {
    this.bar.value = this.invincible ? 100 : this.hp;
    this.bar.classList.toggle('invincible', this.invincible);
    this.bar.setAttribute('aria-valuetext', this.invincible ? 'Invencível' : `${this.hp}%`);
    this.status.textContent = this.invincible ? 'Invencível' : `${this.hp}%`;
  }
}
