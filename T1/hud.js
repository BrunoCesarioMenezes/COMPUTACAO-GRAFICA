// ================================================================
// HUD - mensagens rápidas na tela
//
// Usado pelos módulos de chaves, portal e inimigos para avisar o
// jogador de eventos (chave coletada, portal aberto etc.).
// ================================================================

let toastElement = null;
let hideTimer = null;

function getToastElement() {
  if (toastElement) return toastElement;

  toastElement = document.createElement('div');

  toastElement.className = 'hud-panel game-toast';
  toastElement.setAttribute('role', 'status');
  document.body.appendChild(toastElement);
  return toastElement;
}

export function showMessage(text, duration = 1.8) {
  const el = getToastElement();

  el.textContent = text;
  el.style.opacity = '1';

  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => { el.style.opacity = '0'; }, duration * 1000);
}
