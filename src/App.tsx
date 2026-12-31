import './App.css'
import { useEffect, useState } from 'react'
import { ControllerScreen } from './components/ControllerScreen'
import { HostScreen } from './components/HostScreen'

function App() {
  const [battlePage, setBattlePage] = useState(
    () => new URLSearchParams(window.location.search).get('screen') === 'battle',
  )
  const params = new URLSearchParams(window.location.search)
  const role = params.get('role')

  useEffect(() => {
    function syncBattlePage() {
      setBattlePage(new URLSearchParams(window.location.search).get('screen') === 'battle')
    }

    window.addEventListener('popstate', syncBattlePage)
    return () => window.removeEventListener('popstate', syncBattlePage)
  }, [])

  function startBattlePage() {
    if (battlePage) return

    const url = new URL(window.location.href)
    url.searchParams.set('screen', 'battle')
    window.history.pushState({ christmasGameScreen: 'battle' }, '', url)
    setBattlePage(true)
  }

  function returnToLobby() {
    if (window.history.state?.christmasGameScreen === 'battle') {
      window.history.back()
      return
    }

    const url = new URL(window.location.href)
    url.searchParams.delete('screen')
    window.history.replaceState(window.history.state, '', url)
    setBattlePage(false)
  }

  if (role === 'controller') {
    return <ControllerScreen roomCode={params.get('room') ?? ''} />
  }

  return (
    <HostScreen
      battlePage={battlePage}
      onStartBattle={startBattlePage}
      onReturnToLobby={returnToLobby}
    />
  )
}

export default App
