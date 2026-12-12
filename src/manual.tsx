import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { LabelManual } from './components/LabelManual'

// Static reviewer manual (manual.html), opened in a new tab from the status
// strip. No session, no hotkeys, no store: keys pressed here never label.
createRoot(document.getElementById('manual')!).render(
  <StrictMode>
    <LabelManual />
  </StrictMode>,
)
