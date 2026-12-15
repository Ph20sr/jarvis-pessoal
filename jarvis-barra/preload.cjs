const { contextBridge, ipcRenderer } = require('electron');

const on = (ch) => (fn) => {
  const h = (_e, data) => fn(data);
  ipcRenderer.on(ch, h);
  return () => ipcRenderer.removeListener(ch, h);
};

contextBridge.exposeInMainWorld('api', {
  getConfig: () => ipcRenderer.invoke('cfg:get'),
  setConfig: (patch) => ipcRenderer.invoke('cfg:set', patch),
  setSecret: (provider, value) => ipcRenderer.invoke('cfg:secret', provider, value),
  ask: (text) => ipcRenderer.invoke('ai:ask', text),
  resetChat: () => ipcRenderer.invoke('ai:reset'),
  testAi: () => ipcRenderer.invoke('ai:test'),
  synth: (text) => ipcRenderer.invoke('tts:synth', text),
  state: () => ipcRenderer.invoke('bar:state'),
  interactive: (on) => ipcRenderer.send('bar:interactive', on),
  busy: (on) => ipcRenderer.send('bar:busy', on),
  openSettings: (tab) => ipcRenderer.send('open:settings', tab),
  openExternal: (url) => ipcRenderer.invoke('open:external', url),
  phoneInfo: () => ipcRenderer.invoke('phone:info'),
  newPairCode: () => ipcRenderer.invoke('phone:newcode'),
  revokePhone: (id) => ipcRenderer.invoke('phone:revoke', id),
  phoneOnline: () => ipcRenderer.invoke('phone:online'),
  getData: () => ipcRenderer.invoke('data:get'),
  forget: (i) => ipcRenderer.invoke('data:forget', i),
  onActivate: on('bar:activate'),
  onEvent: on('bar:event'),
  onTool: on('bar:tool'),
  onConfig: on('bar:config'),
  onPhone: on('bar:phone'),
  onSettingsTab: on('settings:tab'),
  onSettingsPhone: on('settings:phone'),
  onPaired: on('settings:paired'),
});
