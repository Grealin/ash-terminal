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
  const { updateConfigField } = useConfig()

  return (
    <ConfigContext.Provider value={{ updateConfigField }}>
      <RootLayout>
        <DraggableTopBar />
        <MainContent>
          <LeftSideBar>
            <AiInterfaceMain>
              <SessionPanels>
                <AiAgentContent />
              </SessionPanels>
            </AiInterfaceMain>
          </LeftSideBar>
          <CentralBar>
            <TerminalListMain>
              <TerminalListContent />
            </TerminalListMain>
            <CommandListMain>
              <SessionPanels>
                <CommandListContent />
              </SessionPanels>
            </CommandListMain>
          </CentralBar>
          <RightSideBar>
            <SessionListMain>
              <SessionListContent />
            </SessionListMain>
            <FileListMain>
              <SessionPanels>
                <FileListContent />
              </SessionPanels>
            </FileListMain>
            <MonitorListMain>
              <MonitorListContent key={tab?.generation} />
            </MonitorListMain>
          </RightSideBar>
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
