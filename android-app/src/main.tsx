import { contributionReviewBackendAdapter } from './features/contribution/contribution.backend'
import { configureContributionReviewAdapter } from './features/contribution/contribution.review'
import { entitlementBackendAdapter } from './features/settings/entitlement.api'
import { configureEntitlementAdapter } from './features/settings/entitlement.service'
import { configureRecognitionFeedbackAdapter } from './features/recognition/recognition.feedback'
import { recognitionFeedbackBackendAdapter } from './features/recognition/recognition.feedback.api'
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
  resolveCatalogPoseUrl,
} from './features/motion/motion.catalog-resolver'
import {
  createRetargetingSequenceAdapter,
} from './features/motion/retargeting-sequence.adapter'

import {
  configureRecognitionAdapter,
} from './features/recognition/recognition.adapter'
import {
  onDeviceRecognitionAdapter,
} from './features/recognition/recognition.on-device.adapter'

import {
  configureSequencePlaybackAdapter,
} from './features/text-to-sign/sequence-playback.adapter'
import {
  textToSignBackendAdapter,
} from './features/text-to-sign/text-to-sign.api'
import {
  configureTextToSignAdapter,
} from './features/text-to-sign/text-to-sign.service'

import './index.css'

configureContributionReviewAdapter(contributionReviewBackendAdapter)
configureEntitlementAdapter(entitlementBackendAdapter)
configureRecognitionFeedbackAdapter(recognitionFeedbackBackendAdapter)

configureLearningAdapter(learningBackendAdapter)

configureContributionHistoryAdapter(
  contributionHistoryBackendAdapter,
)

configureRecognitionAdapter(onDeviceRecognitionAdapter)

configureTextToSignAdapter(textToSignBackendAdapter)

configureSequencePlaybackAdapter(
  createRetargetingSequenceAdapter({
    avatarUrl:
      `${import.meta.env.BASE_URL}motion/retargeting/harry.glb`,
    resolvePoseUrl: resolveCatalogPoseUrl,
  }),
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
