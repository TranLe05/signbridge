import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'

import App from './App'

import {
  contributionHistoryBackendAdapter,
} from './features/contribution/contribution.history.adapter'
import {
  configureContributionHistoryAdapter,
} from './features/contribution/contribution.history'

import {
  learningBackendAdapter,
} from './features/flashcards/learning.adapter'
import {
  configureLearningAdapter,
} from './features/flashcards/learning.service'

import {
  configureRecognitionAdapter,
} from './features/recognition/recognition.adapter'
import {
  onDeviceRecognitionAdapter,
} from './features/recognition/recognition.on-device.adapter'

import './index.css'

configureLearningAdapter(learningBackendAdapter)

configureContributionHistoryAdapter(
  contributionHistoryBackendAdapter,
)

configureRecognitionAdapter(onDeviceRecognitionAdapter)

const root = document.getElementById('root')

if (!root) {
  throw new Error('Không tìm thấy phần tử root.')
}

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)