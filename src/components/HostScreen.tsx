import { QRCodeSVG } from 'qrcode.react'
import { useEffect, useRef, useState } from 'react'
import { audioManager } from '../audio/audioManager'
import { gameData } from '../data/gameData'
import { qrPointsAtLocalhost } from '../net/room'
import { useHostRoom } from '../net/useRoomSync'
import { LocalCouchScreen } from './LocalCouchScreen'
import { SoundToggles } from './SoundToggles'
import './lobby.css'

export function HostScreen() {
  const room = useHostRoom()
  const [started, setStarted] = useState(false)
  const panel = useRef<HTMLElement>(null)

  useEffect(() => {
    audioManager.startMenuMusic()
    return () => audioManager.stopBgm()
  }, [])

  useEffect(() => {
    if (started) return undefined
    return audioManager.installAutoUnlock()
  }, [started])

  // Focus Start Battle once so the TV remote has somewhere to be
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('button')?.focus()
  }, [started])

  // Arrow keys move between the two big buttons
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]
      if (!step || !panel.current) return
      e.preventDefault()
      const items = Array.from(panel.current.querySelectorAll<HTMLElement>('button, a'))
      const at = items.indexOf(document.activeElement as HTMLElement)
      items[(at + step + items.length) % items.length]?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (started) return <LocalCouchScreen room={room} autoStart />

  function start() {
    audioManager.unlock()
    audioManager.play('click')
    setStarted(true)
  }

  return (
    <main className="screen">
      <SoundToggles />
      <section className="panel lobby" ref={panel}>
        <p className="eyebrow">Family RPG Boss Battle</p>
        <h1>{gameData.boss.emoji} Join the Party</h1>

        {room.status === 'error' ? (
          <p className="lobby-note">
            Can&rsquo;t reach the matchmaking server. Retrying… Play on This Screen still works.
          </p>
        ) : room.status === 'starting' ? (
          <p className="lobby-note">Opening room…</p>
        ) : (
          <div className="join">
            {qrPointsAtLocalhost(room.roomCode) && (
              <p className="lobby-note lobby-warn">
                This QR code points at localhost, which a phone can&rsquo;t reach. Reopen this page using
                your computer&rsquo;s Wi-Fi address (or add ?origin=http://YOUR-IP:5173 to the URL).
              </p>
            )}
            <div className="qr">
              <QRCodeSVG value={room.joinUrl} size={220} level="M" />
            </div>
            <div className="join-info">
              <p>Scan with your phone camera, or open</p>
              <p className="join-url">{room.joinUrl.replace(/^https?:\/\//, '').split('?')[0]}</p>
              <p>and enter room code</p>
              <p className="room-code">{room.roomCode}</p>
            </div>
          </div>
        )}

        <ul className="slots">
          {gameData.characters.map((c) => {
            const ready = room.claimed.includes(c.id)
            return (
              <li key={c.id} className={ready ? 'ready' : ''}>
                <span className="slot-avatar">
                  {c.portrait ? <img src={c.portrait} alt="" /> : c.emoji}
                </span>
                <strong>{c.name}</strong>
                <small>{ready ? '📱 Phone ready' : 'Plays on TV'}</small>
              </li>
            )
          })}
        </ul>

        <p className="lobby-note">
          {room.phones === 0
            ? 'No phones yet. Anyone not joined plays from the TV.'
            : `${room.phones} phone${room.phones === 1 ? '' : 's'} connected`}
        </p>

        <p className="music-credit">
          Menu music: First Snow by{' '}
          <a href="https://soundcloud.com/sakuragirl_official" target="_blank" rel="noreferrer">Sakura Girl</a>.
          {' '}Music promoted by{' '}
          <a href="https://www.chosic.com/free-music/all/" target="_blank" rel="noreferrer">Chosic</a>.
          {' '}Licensed under{' '}
          <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer">
            Creative Commons CC BY 3.0
          </a>. Track used without modifications.
        </p>

        <div className="actions">
          <button type="button" onClick={start}>Start Battle</button>
          <a className="primary-button" href="?mode=couch">Play on This Screen</a>
        </div>
      </section>
    </main>
  )
}
