import { contextBridge, ipcRenderer } from "electron";
import type { LocalCenterApi } from "../shared/types";

const api: LocalCenterApi = {
  getSettings: () => ipcRenderer.invoke("settings:get"),
  connect: (settings) => ipcRenderer.invoke("database:connect", settings),
  listMembers: (search) => ipcRenderer.invoke("members:list", search),
  saveMember: (input) => ipcRenderer.invoke("members:save", input),
  deleteMember: (id) => ipcRenderer.invoke("members:delete", id),
  lookup: (memberNumber) => ipcRenderer.invoke("members:lookup", memberNumber)
};

contextBridge.exposeInMainWorld("localCenter", api);
