import { loadCatalogVideos, findCatalogVideo } from '../dictionary/catalog-video.service'

import {
  fetchLearningDeck,
  fetchLearningProgress,
} from './learning.api'

import type { LearningAdapter } from './learning.service'
import type {
  LearningOverview,
  LearningPractice,
  LearningQuestion,
} from './learning.type'

const DEFAULT_DECK_ID = 'all'
const DEFAULT_DECK_TITLE = 'Ôn tập tất cả ký hiệu'

export const learningBackendAdapter: LearningAdapter = {
  async getOverview(signal: AbortSignal): Promise<LearningOverview> {
    const progress = await fetchLearningProgress(100, signal)

    const {
      totalSigns,
      studiedSigns,
      rememberedSigns,
    } = progress.summary

    return {
      decks: [
        {
          id: DEFAULT_DECK_ID,
          title: DEFAULT_DECK_TITLE,
          categoryName: null,
          totalCards: totalSigns,
          canPractice: totalSigns > 0,
        },
      ],
      progress: {
        learned: studiedSigns,
        learning: Math.max(
          0,
          studiedSigns - rememberedSigns,
        ),
        mastered: rememberedSigns,
        dueCards: null,
      },
      lastSession: null,
    }
  },

  async getPractice(
    deckId: string,
    signal: AbortSignal,
  ): Promise<LearningPractice> {
    if (deckId !== DEFAULT_DECK_ID) {
      throw new Error('Bộ thẻ không hợp lệ.')
    }

    const data = await fetchLearningDeck(10, signal)

    const videos = data.some(item => item.video) ? await loadCatalogVideos(signal) : []
    for (const item of data) {
      if (item.video) {
        const match = findCatalogVideo(videos, item.signId, item.video.signKey, item.video.region)
        if (!match || match.videoUrl !== item.video.videoUrl) {
          throw new Error('Video ôn tập không khớp nguồn dữ liệu từ điển.')
        }
      }
    }

    const questions: LearningQuestion[] = data.map(
      (item): LearningQuestion => ({
        id: item.signId,
        signId: item.signId,
        prompt: 'Ký hiệu này có nghĩa là gì?',
        motions: item.motion ? [item.motion] : [],
        video: item.video ?? null,
        options: [
          {
            id: item.options[0].signId,
            label: item.options[0].word,
          },
          {
            id: item.options[1].signId,
            label: item.options[1].word,
          },
        ],
      }),
    )

    return {
      id: crypto.randomUUID(),
      deckId: DEFAULT_DECK_ID,
      deckTitle: DEFAULT_DECK_TITLE,
      questions,
    }
  },
}
