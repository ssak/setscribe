/** Errors from ipcRenderer.invoke arrive as "Error invoking remote method '…': Error: <message>". */
export function cleanError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err)
  return msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}
