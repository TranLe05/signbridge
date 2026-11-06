import { loadCatalogVideos, findCatalogVideo } from '../dictionary/catalog-video.service'

import {
  fetchLearningDeck,
  fetchLearningTopics,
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
    const [progress, topics] = await Promise.all([fetchLearningProgress(100, signal), fetchLearningTopics(signal)])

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
        ...topics.map(topic => ({ id: `topic:${topic.slug}`, title: topic.canPractice ? topic.name : `${topic.name} · Pro`, categoryName: topic.name,
          totalCards: topic.totalCards, canPractice: topic.canPractice && topic.totalCards > 0 })),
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
    const category = deckId.startsWith('topic:') ? deckId.slice(6) : undefined
    if (deckId !== DEFAULT_DECK_ID && !category) {
      throw new Error('Bộ thẻ không hợp lệ.')
    }

    const data = await fetchLearningDeck(10, signal, category)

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
      deckId,
      deckTitle: category ? 'Học theo chủ đề' : DEFAULT_DECK_TITLE,
      questions,
    }
  },
}
