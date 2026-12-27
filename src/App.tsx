import './App.css'
import { ControllerScreen } from './components/ControllerScreen'
import { HostScreen } from './components/HostScreen'
import { LocalCouchScreen } from './components/LocalCouchScreen'

function App() {
  const params = new URLSearchParams(window.location.search)
  const role = params.get('role')
  const mode = params.get('mode')

  if (role === 'controller') {
    return <ControllerScreen roomCode={params.get('room') ?? ''} />
  }

  if (mode === 'couch') {
    return <LocalCouchScreen />
  }

  return <HostScreen />
}

export default App
