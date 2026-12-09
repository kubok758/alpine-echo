// Optional, independently loaded enhancement. No game state or saves are touched.
const $ = id => document.getElementById(id);
const install = $('pwa-install'), help = $('pwa-help'), steps = $('pwa-steps'),
  cacheNote = $('pwa-cache'), close = $('pwa-close');
const swURL = new URL('./sw.js', import.meta.url), appScope = new URL('./', swURL);
const mode = matchMedia('(display-mode: standalone), (display-mode: minimal-ui), (display-mode: fullscreen), (display-mode: window-controls-overlay)');
let promptEvent = null, inProgress = false, installedHere = false, cacheReady = false, cacheFailure = false;
const standalone = () => navigator.standalone === true || mode.matches;
const sync = () => { install.hidden = standalone() || installedHere; install.disabled = inProgress; };

window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); promptEvent = e; sync(); });
window.addEventListener('appinstalled', () => {
  installedHere = true; promptEvent = null;
  if (help.open) closeHelp();
  sync();
});
if (mode.addEventListener) mode.addEventListener('change', sync);
else mode.addListener?.(sync);
const ios = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function directions() {
  if (ios()) return [
    'Открой эту игру в Safari и нажми «Поделиться» (квадрат со стрелкой вверх).',
    'Выбери «На экран “Домой”». Если пункта не видно, прокрути список действий вниз.',
    'Если есть переключатель «Открывать как веб-приложение», включи его. Нажми «Добавить».'
  ];
  if (/Android/i.test(navigator.userAgent)) return [
    'Открой игру в Chrome и нажми ⋮ в правом верхнем углу.',
    'Выбери «Установить приложение» или «Добавить на главный экран», затем «Установить», если появится выбор.',
    'Если доступен только ярлык, это обычная ссылка. Попробуй ещё раз после полной загрузки игры.'
  ];
  if (/Mac/i.test(navigator.platform) && /Safari\//.test(navigator.userAgent) && !/Chrom|Edg\//.test(navigator.userAgent)) return [
    'В Safari открой меню «Файл» и выбери «Добавить в Dock».',
    'Подтверди название Alpine Echo и нажми «Добавить». Если такой команды нет, открой игру в Chrome или Edge.'
  ];
  return [
    'Открой игру в отдельной вкладке Chrome или Edge. Нажми значок установки в адресной строке, если он появился.',
    'Или открой меню браузера: в Edge найди «Приложения», в Chrome — «Трансляция, сохранение и отправка».',
    'Выбери установку сайта как приложения и подтверди. Если браузер не предлагает установку, можно по-прежнему играть во вкладке.'
  ];
}
function cacheStatus() {
  cacheNote.textContent = cacheReady ? 'Игра загружена для запуска без интернета в этом браузере.' :
    cacheFailure ? 'Офлайн-запуск пока не готов. Открой игру онлайн и попробуй ещё раз.' :
    'Для первого запуска нужен интернет. Оставь игру открытой, пока загружаются файлы.';
}
function openHelp() {
  steps.replaceChildren(...directions().map(text => {
    const li = document.createElement('li'); li.textContent = text; return li;
  }));
  cacheStatus();
  if (help.open) return;
  if (typeof help.showModal === 'function') help.showModal(); else help.setAttribute('open', '');
  close.focus({preventScroll: true});
}
function closeHelp() {
  if (typeof help.close === 'function') help.close();
  else { help.removeAttribute('open'); if (!install.hidden) install.focus(); }
}
help.addEventListener('close', () => { if (!standalone() && !installedHere) install.focus({preventScroll: true}); });
help.addEventListener('keydown', e => {
  // The game's Escape shortcut must not consume the native dialog's cancel action.
  e.stopPropagation();
  if (e.key === 'Escape' && typeof help.close !== 'function') {e.preventDefault(); closeHelp();}
});
close.addEventListener('click', closeHelp);
install.addEventListener('click', async () => {
  if (inProgress || installedHere || standalone()) return;
  const nativePrompt = promptEvent;
  if (!nativePrompt) { openHelp(); return; }
  promptEvent = null; inProgress = true; sync();
  try {
    // Must run in the actual user gesture, before any asynchronous work.
    await nativePrompt.prompt();
    const result = await nativePrompt.userChoice;
    if (result?.outcome === 'accepted') installedHere = true;
  } catch { if (!standalone()) openHelp(); }
  finally { inProgress = false; sync(); }
});
sync();

async function prepareOffline() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) {
    cacheFailure = true; cacheStatus(); return;
  }
  try {
    await navigator.serviceWorker.register(swURL.href, {scope: appScope.href});
    const registration = await navigator.serviceWorker.ready;
    if (registration.scope !== appScope.href || !registration.active) return;
    // Only claim offline readiness with a positive reply from our own cache.
    const channel = new MessageChannel();
    const timeout = setTimeout(() => channel.port1.close(), 7500);
    channel.port1.onmessage = ({ data }) => {
      clearTimeout(timeout); channel.port1.close();
      if (data?.type === 'PWA_STATUS' && data.offlineReady === true) {cacheReady = true; cacheStatus();}
    };
    registration.active.postMessage({type:'GET_PWA_STATUS'}, [channel.port2]);
  } catch { cacheFailure = true; cacheStatus(); }
}
if (document.readyState === 'complete') void prepareOffline();
else window.addEventListener('load', prepareOffline, {once:true});
