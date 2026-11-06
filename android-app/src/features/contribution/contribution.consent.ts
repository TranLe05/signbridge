
import type {
  ContributionConsents,
  ContributionPurpose,
} from './contribution.service'

export type BackendConsentPurpose =
  | 'storage'
  | 'qa_review'
  | 'training'
  | 'commercial'
  | 'motion_publication'

export interface BackendConsentItem {
  purpose: BackendConsentPurpose
  granted: boolean
}

export interface BackendConsentRequest {
  consents: BackendConsentItem[]
}

const PURPOSE_MAPPING: Readonly<
  Record<ContributionPurpose, BackendConsentPurpose>
> = {
  storage: 'storage',
  qa: 'qa_review',
  training: 'training',
  commercial: 'commercial',
  motion: 'motion_publication',
}

const PURPOSES: readonly ContributionPurpose[] = [
  'storage',
  'qa',
  'training',
  'commercial',
]

/**
 * Chuyển lựa chọn của người dùng sang schema Backend.
 * Không tự bật bất kỳ consent nào.
 */
export function toBackendConsents(
  consents: ContributionConsents,
): BackendConsentRequest {
  const supplied = consents.motion === undefined ? PURPOSES : [...PURPOSES, 'motion' as const]
  const items: BackendConsentItem[] = supplied.map(
    (purpose) => {
      const granted = consents[purpose]

      if (typeof granted !== 'boolean') {
        throw new Error(
          `Consent không hợp lệ: ${purpose}`,
        )
      }

      return {
        purpose: PURPOSE_MAPPING[purpose],
        granted,
      }
    },
  )

  return {
    consents: items,
  }
}

/**
 * Kiểm tra phiên bản chính sách FE đã được duyệt.
 *
 * expectedBackendVersion phải lấy từ cấu hình Backend
 * được xác nhận, không tự gán giá trị mặc định.
 */
export function assertConsentPolicyVersion(
  frontendVersion: string,
  expectedBackendVersion: string,
): void {
  const frontend = frontendVersion.trim()
  const backend = expectedBackendVersion.trim()

  if (!frontend || !backend) {
    throw new Error(
      'Chưa xác định phiên bản chính sách consent.',
    )
  }

  if (frontend !== backend) {
    throw new Error(
      'Phiên bản chính sách chưa đồng bộ với máy chủ. ' +
      'Vui lòng cập nhật trước khi gửi đóng góp.',
    )
  }
}

/**
 * Chỉ đọc dữ liệu consent nếu Backend trả đủ 4 mục.
 * Không suy đoán mục còn thiếu là đã đồng ý.
 */
export function fromBackendConsents(
  values: Record<string, unknown>,
): ContributionConsents {
  const read = (purpose: BackendConsentPurpose): boolean => {
    const value = values[purpose]

    if (typeof value !== 'boolean') {
      throw new Error(
        `Thiếu hoặc sai consent: ${purpose}`,
      )
    }

    return value
  }

  return {
    storage: read('storage'),
    qa: read('qa_review'),
    training: read('training'),
    commercial: read('commercial'),
    ...(typeof values.motion_publication === 'boolean' ? { motion: values.motion_publication } : {}),
  }
}
