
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

import './index.css'

// Learning sử dụng Backend thật.
configureLearningAdapter(learningBackendAdapter)

// Contribution History sử dụng Backend thật.
// Không bật upload video ở bước này.
configureContributionHistoryAdapter(
  contributionHistoryBackendAdapter,
)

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
