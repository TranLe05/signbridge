
import { getSignDetail } from '../dictionary/catalog.service'

import {
  fetchContributionHistory,
} from './contribution.history.api'

import type {
  ContributionHistoryAdapter,
  ContributionHistoryItem,
  ContributionHistoryPageData,
} from './contribution.history'

const signNameCache = new Map<string, string>()

async function getSignName(
  signId: string,
  signal: AbortSignal,
): Promise<string> {
  const cached = signNameCache.get(signId)

  if (cached) {
    return cached
  }

  try {
    const sign = await getSignDetail(signId, signal)

    const name = sign.word.trim()

    if (!name) {
      return 'Chưa có tên ký hiệu'
    }

    signNameCache.set(signId, name)

    return name
  } catch (error) {
    if (signal.aborted) {
      throw error
    }

    // Không tự đoán tên ký hiệu nếu Catalog lỗi
    // hoặc ký hiệu không còn tồn tại.
    return 'Chưa tải được tên ký hiệu'
  }
}

export const contributionHistoryBackendAdapter:
  ContributionHistoryAdapter = {
    async getHistory(
      query,
      signal,
    ): Promise<ContributionHistoryPageData> {
      if (signal.aborted) {
        throw new DOMException(
          'Đã hủy yêu cầu.',
          'AbortError',
        )
      }

      // Backend hiện chưa hỗ trợ lọc trạng thái.
      // Không được lọc riêng một trang vì sẽ
      // khiến kết quả phân trang bị sai.
      if (query.filter !== 'all') {
        throw new Error(
          'Backend chưa hỗ trợ lọc lịch sử theo trạng thái.',
        )
      }

      const page =
        query.cursor === null
          ? 1
          : Number(query.cursor)

      if (
        !Number.isSafeInteger(page) ||
        page < 1
      ) {
        throw new Error(
          'Thông tin phân trang không hợp lệ.',
        )
      }

      const response = await fetchContributionHistory(
        page,
        query.pageSize,
        signal,
      )

      // Chỉ lấy tên những ký hiệu xuất hiện trên
      // trang hiện tại; không tải toàn bộ Catalog.
      const uniqueSignIds = [
        ...new Set(
          response.items.map((item) => item.signId),
        ),
      ]

      const names = new Map<string, string>()

      // Tải tuần tự để tránh tạo nhiều request
      // Catalog đồng thời khi lịch sử lớn.
      for (const signId of uniqueSignIds) {
        if (signal.aborted) {
          throw new DOMException(
            'Đã hủy yêu cầu.',
            'AbortError',
          )
        }

        names.set(
          signId,
          await getSignName(signId, signal),
        )
      }

      const items: ContributionHistoryItem[] =
        response.items.map((item) => ({
          id: item.id,
          meaning:
            names.get(item.signId) ??
            'Chưa tải được tên ký hiệu',
          createdAt: item.createdAt,
          status: item.status,

          // BE chưa trả dữ liệu điểm và lý do từ chối.
          pointsAwarded: null,
          rejectionReason: null,
        }))

      const nextCursor =
        response.page < response.totalPages
          ? String(response.page + 1)
          : null

      return {
        items,

        // BE chưa trả thống kê theo từng trạng thái.
        summary: null,

        nextCursor,
      }
    },
  }
