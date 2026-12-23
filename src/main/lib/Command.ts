import { getSSH } from './SSHPool'

export const executeSSHCommand = async (
  sessionId: string,
  command: string
): Promise<{ stdout: string; stderr: string; code: number }> => {
  const ssh = getSSH(sessionId)
  if (!ssh) {
    throw new Error('SSH connection not found')
  }

  return ssh.execCommand(command)
}
