import { sshConnectionStatusAtom, type SSHConnectionStatus } from '@/store'
import { useAtomValue } from 'jotai'

export const useSSHConnection = (): {
  connectionStatus: SSHConnectionStatus
  isConnected: boolean
  isConnecting: boolean
  isDisconnected: boolean
} => {
  const connectionStatus = useAtomValue(sshConnectionStatusAtom)
  return {
    connectionStatus,
    isConnected: connectionStatus === 'connected',
    isConnecting: connectionStatus === 'connecting',
    isDisconnected: connectionStatus === 'disconnected'
  }
}
