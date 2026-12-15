const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('draft',{get:()=>ipcRenderer.invoke('draft:get'),save:source=>ipcRenderer.invoke('draft:save',source)});