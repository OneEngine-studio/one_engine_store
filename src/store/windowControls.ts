// Desktop window controls, bridged to Electron IPC or Tauri depending on runtime.

export const minimizeWindow = async (): Promise<void> => {
  if (typeof window !== 'undefined' && window.electronAPI) {
    window.electronAPI.minimizeWindow();
    return;
  }
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().minimize();
  }
};

export const toggleMaximizeWindow = async (): Promise<void> => {
  if (typeof window !== 'undefined' && window.electronAPI) {
    window.electronAPI.maximizeWindow();
    return;
  }
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().toggleMaximize();
  }
};

export const closeWindow = async (): Promise<void> => {
  if (typeof window !== 'undefined' && window.electronAPI) {
    window.electronAPI.closeWindow();
    return;
  }
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().close();
  }
};
