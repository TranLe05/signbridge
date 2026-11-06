import type { CatalogVideo } from '../dictionary/catalog-video.service'

import type { CatalogMotion } from '../dictionary/catalog.type'

export interface LearningDeck {
  id: string
  title: string
  categoryName: string | null
  totalCards: number
  canPractice: boolean
}

export interface LearningProgress {
  learned: number
  learning: number
  mastered: number
  dueCards: number | null
}

export interface LearningLastSession {
  completedAt: string
  total: number
  correct: number
  remembered: number
}

export interface LearningOverview {
  decks: LearningDeck[]
  progress: LearningProgress | null
  lastSession: LearningLastSession | null
}

export interface LearningOption {
  id: string
  label: string
}

export interface LearningQuestion {
  id: string
  signId: string
  prompt: string
  motions: CatalogMotion[]
  video: CatalogVideo | null
  options: [LearningOption, LearningOption]
}

export interface LearningPractice {
  id: string
  deckId: string
  deckTitle: string
  questions: LearningQuestion[]
}

export interface LearningAnswer {
  questionId: string
  selectedOptionId: string
  correct: boolean
  remembered: boolean
}

export interface LearningSessionResult {
  sessionId: string
  deckId: string
  deckTitle: string
  completedAt: string
  answers: LearningAnswer[]
}
