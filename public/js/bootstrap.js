
(() => {
  'use strict';
  const get = id => document.getElementById(id);
  let connect = null, current = null;
  const browser = window.DaksiBrowser = {
    active: false,
    paused: false,
    createSocket() {
      if (!connect) throw new Error('Игра ещё загружается.');
      current = connect();
      browser.setPlaying(true);
      return current;
    },
    profile: async () => ({ display_name: 'Игрок', dr: 1000, league: 'Браузерная тренировка' }),
    advanceFrame(now) { if (browser.active) current?.advanceFrame(now); },
    setPlaying(active) {
      browser.active = Boolean(active);
      browser.setPaused(false);
      get('pauseBtn').disabled = !active;
    },
    setPaused(paused) {
      browser.paused = browser.active && Boolean(paused);
      current?.setPaused(browser.paused);
      if(browser.paused)document.dispatchEvent(new Event('leura:practice-paused'));
      get('browserPause').hidden = !browser.paused;
      get('pauseBtn').setAttribute('aria-pressed', String(browser.paused));
    },
    fail(error) {
      browser.setPlaying(false);
      get('browserError').hidden = false;
      get('browserErrorText').textContent = 'Попробуй обновить страницу или открыть её в Chrome, Edge, Firefox либо Safari. ' + (error?.message || 'Движок недоступен.');
      get('botMatchBtn').disabled = true;
    }
  };

  get('pauseBtn').onclick = () => browser.setPaused(!browser.paused);
  get('resumeBtn').onclick = () => browser.setPaused(false);
  get('browserRetryBtn').onclick = () => location.reload();
  get('fullscreenBtn').onclick = async () => {
    try {
      if (window.LeuraTelegramBridge) await window.LeuraTelegramBridge.toggleFullscreen();
      else if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (error) { window.LeuraOnline?.notify?.(error.message || 'Полный экран недоступен в этом клиенте.'); }
  };
  document.addEventListener('keydown', event => {
    if (event.code === 'Escape' && browser.active) browser.setPaused(!browser.paused);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) browser.setPaused(true);
  });
  window.addEventListener('blur', () => browser.setPaused(true));
  window.addEventListener('pagehide', () => browser.setPaused(true));

  browser.ready = (async () => {
    if (!window.LeuraPhysics || !window.DaksiBrowserTransport?.createPracticeEngine) throw new Error('Не удалось загрузить движок арены.');
    browser.engine = window.DaksiBrowserTransport.createPracticeEngine(window.LeuraPhysics);
    connect = window.DaksiBrowserTransport.createSocketFactory(browser.engine,{externalClock:true,level:()=>browser.practiceLevel||'normal'});
    get('botMatchBtn').disabled = false;
    get('browserLoadStatus').textContent = 'Арена готова · тренировка доступна';
    browser.setPlaying(false);
  })();
  browser.ready.catch(error => browser.fail(error));
})();

