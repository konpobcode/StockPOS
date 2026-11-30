// Small helpers for when the shop runs the program on its own computer.

/** Opens a folder in Explorer / Finder */
export function openFolder(folder: string) {
  const command = process.platform === 'win32' ? ['explorer.exe', folder] : process.platform === 'darwin' ? ['open', folder] : ['xdg-open', folder]
  Bun.spawn(command, { stdout: 'ignore', stderr: 'ignore' })
}

/** Opens a web page in the default browser */
export function openBrowser(url: string) {
  const command =
    process.platform === 'win32' ? ['rundll32', 'url.dll,FileProtocolHandler', url] : process.platform === 'darwin' ? ['open', url] : ['xdg-open', url]
  Bun.spawn(command, { stdout: 'ignore', stderr: 'ignore' })
}
