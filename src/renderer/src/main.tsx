// The page's entry point: applies the remembered theme and renders the app.

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { applyTheme, loadTheme } from './theme'

// Before the first render, so the remembered theme shows straight away.
applyTheme(loadTheme())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
