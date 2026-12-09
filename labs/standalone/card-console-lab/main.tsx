import { useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { DialogueMapCanvasLab } from '../dialogue-map-canvas-lab/DialogueMapCanvasLab'
import { cards, getCardWorkspace, selectCardPreset, setCardHistory, subscribeToCards } from './cardConsole'
import { cardPresets } from './cardPresets'
import './style.css'

Object.assign(window, { cards })

function CardConsoleLab() {
  const workspace = useSyncExternalStore(subscribeToCards, getCardWorkspace)
  return <DialogueMapCanvasLab session={{ ...workspace, setActiveKey: selectCardPreset, setHistory: setCardHistory, presets: cardPresets }} />
}

createRoot(document.getElementById('root')!).render(<CardConsoleLab />)
