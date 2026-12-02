// Facts about the system the app runs on.

import { release } from 'node:os'

/**
 * Checks whether the app is running under WSL (Linux on Windows), where
 * "trash" for files on Windows drives is a hidden .Trash folder on that
 * drive rather than the Recycle Bin.
 *
 * @param platform - The OS (for tests).
 * @param env - The environment (for tests).
 * @param kernel - The kernel release (for tests).
 * @returns True under WSL.
 */
export function isWsl(
  platform: string = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  kernel: string = release()
): boolean {
  return platform === 'linux' && (Boolean(env.WSL_DISTRO_NAME) || /microsoft/i.test(kernel))
}
