import { useSyncExternalStore } from 'react'
import { audioManager } from '../audio/audioManager'

/** Music and sound effects can be muted separately, e.g. to play Spotify instead */
export function SoundToggles() {
  const { sfxMuted, bgmMuted } = useSyncExternalStore(audioManager.subscribe, audioManager.getState)

  return (
    <div className="sound-toggles">
      <button type="button" aria-pressed={bgmMuted} onClick={audioManager.toggleBgm}>
        {bgmMuted ? '🎵 Music: OFF' : '🎵 Music: ON'}
      </button>
      <button type="button" aria-pressed={sfxMuted} onClick={audioManager.toggleSfx}>
        {sfxMuted ? '🔇 Sound FX: OFF' : '🔊 Sound FX: ON'}
      </button>
      <a
        className="music-credits-link"
        href={`${import.meta.env.BASE_URL}music-credits.txt`}
        target="_blank"
        rel="noreferrer"
      >
        Music credits
      </a>
    </div>
  )
}
