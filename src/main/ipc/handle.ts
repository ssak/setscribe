// Running IPC handlers: check the arguments, call the handler, and send back
// a result instead of throwing.

import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { cleanError } from '../../shared/errors'
import type { Channel, ChannelArgs, ChannelResult, IpcResult } from '../../shared/ipc'
import { CHANNEL_ARGS } from './schemas'

/** A channel's handler: the request event, then the channel's arguments. */
export type Handler<C extends Channel> = (
  event: IpcMainInvokeEvent,
  ...args: ChannelArgs<C>
) => ChannelResult<C> | Promise<ChannelResult<C>>

/**
 * Runs one request: checks the arguments against the channel's schema, calls
 * the handler, and wraps the outcome.
 *
 * @param channel - The channel called.
 * @param handler - Its handler.
 * @param event - The IPC request.
 * @param args - The arguments as received, not yet checked.
 * @returns `{ ok: true, value }`, or `{ ok: false, message }` for invalid arguments or an error from the handler.
 */
export async function runHandler<C extends Channel>(
  channel: C,
  handler: Handler<C>,
  event: IpcMainInvokeEvent,
  args: unknown[]
): Promise<IpcResult<ChannelResult<C>>> {
  const parsed = CHANNEL_ARGS[channel].safeParse(args)
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message }
  try {
    return { ok: true, value: await handler(event, ...(parsed.data as ChannelArgs<C>)) }
  } catch (err) {
    return { ok: false, message: cleanError(err) }
  }
}

/**
 * Registers a channel's handler with Electron.
 *
 * @param channel - The channel.
 * @param handler - Its handler, which may throw; errors become `{ ok: false, message }`.
 */
export function handle<C extends Channel>(channel: C, handler: Handler<C>): void {
  ipcMain.handle(channel, (event, ...args: unknown[]) => runHandler(channel, handler, event, args))
}
