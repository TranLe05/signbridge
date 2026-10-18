
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'

import App from './App'
import { learningBackendAdapter } from './features/flashcards/learning.adapter'
import { configureLearningAdapter } from './features/flashcards/learning.service'

import './index.css'

// Đăng ký adapter sử dụng Backend thật
// trước khi React bắt đầu render.
configureLearningAdapter(learningBackendAdapter)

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
