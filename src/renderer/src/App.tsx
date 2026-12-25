import {
  AboutModal,
  AiAgentContent,
  AiInterfaceMain,
  CentralBar,
  CommandListContent,
  CommandListMain,
  DraggableTopBar,
  FileListContent,
  FileListMain,
  FileSettingsModal,
  LayoutModal,
  LeftSideBar,
  MainContent,
  MonitorListContent,
  MonitorListMain,
  MonitorSettingsModal,
  RightSideBar,
  RootLayout,
  SessionListContent,
  SessionListMain,
  SessionModal,
  ShortcutModal,
  TerminalListContent,
  TerminalListMain,
  TerminalSettingsModal,
  ThemeModal,
  UploadModal,
  ConfigContext
} from '@/components'
import { ToastHost } from '@/components/Toast'
import { StatusBar } from '@/components/StatusBar'
import { SessionPanels } from './components/SessionPanels'
import { selectedTabAtom, loadSessionsAtom } from '@/store'
import { useEffect } from 'react'
import { useAtomValue, useSetAtom } from 'jotai'
import { useConfig } from '@/hooks'

const App: React.FC = () => {
  const loadSessions = useSetAtom(loadSessionsAtom)
  useEffect(() => {
    void loadSessions()
  }, [loadSessions])
  const tab = useAtomValue(selectedTabAtom)
  const compact = tab?.status !== 'connected'
  const toolSize = compact ? 'flex-none h-11' : undefined
  const { updateConfigField } = useConfig()

  return (
    <ConfigContext.Provider value={{ updateConfigField }}>
      <RootLayout>
        <DraggableTopBar />
        <MainContent
          left={
            <LeftSideBar>
              <AiInterfaceMain>
                <SessionPanels>
                  <AiAgentContent />
                </SessionPanels>
              </AiInterfaceMain>
            </LeftSideBar>
          }
          right={
            <RightSideBar>
              <SessionListMain>
                <SessionListContent />
              </SessionListMain>
              <FileListMain className={toolSize}>
                <SessionPanels>
                  <FileListContent />
                </SessionPanels>
              </FileListMain>
              <MonitorListMain className={toolSize}>
                <MonitorListContent key={tab?.generation} />
              </MonitorListMain>
            </RightSideBar>
          }
        >
          <CentralBar>
            <TerminalListMain>
              <TerminalListContent />
            </TerminalListMain>
            <CommandListMain compact={compact}>
              <SessionPanels>
                <CommandListContent />
              </SessionPanels>
            </CommandListMain>
          </CentralBar>
        </MainContent>
        <StatusBar />
        <SessionModal />
        <ThemeModal />
        <LayoutModal />
        <TerminalSettingsModal />
        <MonitorSettingsModal />
        <AboutModal />
        <FileSettingsModal />
        <ShortcutModal />
        <SessionPanels modal>
          <UploadModal />
        </SessionPanels>
        <ToastHost />
      </RootLayout>
    </ConfigContext.Provider>
  )
}

export default App
