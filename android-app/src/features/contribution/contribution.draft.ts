export interface ContributionDraft {
  readonly id: string
  readonly video: Blob
  readonly durationSeconds: number
}

// Chỉ giữ video trong bộ nhớ của trang đang mở.
// Không ghi video vào localStorage hoặc history của trình duyệt.
let currentDraft: ContributionDraft | null = null

export function saveContributionDraft(
  video: Blob,
  durationSeconds: number,
): ContributionDraft {
  if (
    video.size === 0 ||
    !Number.isFinite(durationSeconds) ||
    durationSeconds < 0
  ) {
    throw new Error('Video đóng góp không hợp lệ.')
  }

  currentDraft = {
    id: crypto.randomUUID(),
    video,
    durationSeconds,
  }

  return currentDraft
}

export function getContributionDraft(
  id: string,
): ContributionDraft | null {
  return currentDraft?.id === id ? currentDraft : null
}

export function clearContributionDraft(id?: string): void {
  if (!id || currentDraft?.id === id) {
    currentDraft = null
  }
}