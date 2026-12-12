import { createRoot } from 'react-dom/client'
import '@fontsource-variable/space-grotesk'
import '@fontsource-variable/dm-sans'
import '@fontsource/ibm-plex-mono/latin-500.css'
import { App } from './App.tsx'
import './style.css'

const root = document.getElementById('root')
if (root) createRoot(root).render(<App />)
