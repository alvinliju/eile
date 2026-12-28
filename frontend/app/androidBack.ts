import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { createContext, useContext, useEffect, useEffectEvent, useLayoutEffect, useMemo } from 'react'

type BackLayer = 'overlay' | 'screen'
type BackAction = () => void

export const AndroidBackContext = createContext<((layer: BackLayer, action: BackAction) => () => void) | null>(null)

export function useAndroidBack(onBack: () => boolean, openingOverlay: boolean) {
  const actions = useMemo(() => ({ overlay: new Set<BackAction>(), screen: new Set<BackAction>() }), [])
  const register = useMemo(() => (layer: BackLayer, action: BackAction) => {
    actions[layer].add(action)
    return () => { actions[layer].delete(action) }
  }, [actions])

  const handleBack = useEffectEvent(() => {
    const overlay = Array.from(actions.overlay).at(-1)
    if (overlay) {
      overlay()
      return
    }
    // A lazy sheet may still be mounting. Wait for its own close action.
    if (openingOverlay) return

    const screen = Array.from(actions.screen).at(-1)
    if (screen) {
      screen()
      return
    }
    if (!onBack()) void App.exitApp()
  })

  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android') return
    const listener = App.addListener('backButton', () => handleBack())
    return () => { void listener.then(subscription => subscription.remove()) }
  }, [])

  return register
}

export function useAndroidBackAction(enabled: boolean, action: BackAction, layer: BackLayer = 'overlay') {
  const register = useContext(AndroidBackContext)
  const handleBack = useEffectEvent(action)
  useLayoutEffect(() => {
    if (enabled && register) return register(layer, () => handleBack())
  }, [enabled, layer, register])
}
