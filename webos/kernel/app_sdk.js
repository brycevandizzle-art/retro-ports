window.WebOS = (() => {
  const pending = new Map();
  let reqId = 0;

  window.addEventListener('message', (e) => {
    if (!e.data || e.data.channel !== 'WEBOS_IPC_RES') return;
    const resolve = pending.get(e.data.id);
    if (resolve) {
      pending.delete(e.data.id);
      resolve(e.data.payload);
    }
  });

  function callKernel(action, payload = {}) {
    return new Promise((resolve) => {
      const id = ++reqId;
      pending.set(id, resolve);
      window.parent.postMessage({
        channel: 'WEBOS_IPC_REQ',
        id,
        action,
        payload
      }, '*');
    });
  }

  return {
    getEnv: () => callKernel('GET_ENV'),
    saveFile: (filename, data) => callKernel('VFS_WRITE', { filename, data }),
    loadFile: (filename) => callKernel('VFS_READ', { filename }),
    notify: (title, text) => callKernel('OS_NOTIFY', { title, text }),
    playSound: (soundKey) => callKernel('AUDIO_PLAY', { soundKey }),
    setWindowTitle: (title) => callKernel('WM_TITLE', { title })
  };
})();
