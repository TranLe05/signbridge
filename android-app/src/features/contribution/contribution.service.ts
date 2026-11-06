
export type ContributionPurpose =
  | 'storage'
  | 'qa'
  | 'training'
  | 'commercial'
  | 'motion'

export type ContributionContentType = 'word' | 'phrase'

export type ContributionRegion =
  | 'north'
  | 'central'
  | 'south'
  | 'unknown'

export type ContributionConsents = Readonly<
  Record<Exclude<ContributionPurpose, 'motion'>, boolean> & { motion?: boolean }
>

export interface ContributionPolicy {
  readonly version: string
  readonly text: string
  readonly requiredPurposes: readonly ContributionPurpose[]
  readonly availablePurposes?: readonly ContributionPurpose[]
  readonly supportedRegions?: readonly string[]
}

export interface ContributionSubmission {
  readonly clientRequestId: string
  readonly signId: string
  readonly video: Blob
  readonly durationSeconds: number
  readonly meaning: string
  readonly contentType: ContributionContentType
  readonly region: ContributionRegion
  readonly policyVersion: string
  readonly consents: ContributionConsents
}

export interface ContributionReceipt {
  readonly id: string
  readonly status: 'pending'
  readonly createdAt: string
}

export interface ContributionUploadOptions {
  readonly signal: AbortSignal
  readonly onProgress: (loaded: number, total?: number) => void
}

export interface ContributionUploadAdapter {
  submitIdempotently(
    submission: ContributionSubmission,
    options: ContributionUploadOptions,
  ): Promise<ContributionReceipt>
}

export interface ContributionUploadConfiguration {
  readonly policy: ContributionPolicy
  readonly adapter: ContributionUploadAdapter
}

const PURPOSES: readonly ContributionPurpose[] = [
  'storage',
  'qa',
  'training',
  'commercial',
  'motion',
]

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

let configuration: ContributionUploadConfiguration | null = null

export function configureContributionUpload(
  value: ContributionUploadConfiguration | null,
): void {
  if (!value) {
    configuration = null
    return
  }

  const { policy, adapter } = value

  if (
    !policy.version.trim() ||
    !policy.text.trim() ||
    !policy.requiredPurposes.every((purpose) =>
      PURPOSES.includes(purpose),
    ) ||
    typeof adapter.submitIdempotently !== 'function'
  ) {
    throw new Error('Cấu hình đóng góp không hợp lệ.')
  }

  configuration = Object.freeze({
    policy: Object.freeze({
      version: policy.version.trim(),
      text: policy.text,
      ...(policy.availablePurposes ? { availablePurposes: Object.freeze([...policy.availablePurposes]) } : {}),
      ...(policy.supportedRegions ? { supportedRegions: Object.freeze([...policy.supportedRegions]) } : {}),
      requiredPurposes: Object.freeze([
        ...new Set(policy.requiredPurposes),
      ]),
    }),
    adapter,
  })
}

export function getContributionUploadConfiguration():
  | ContributionUploadConfiguration
  | null {
  return configuration
}

function isReceipt(value: unknown): value is ContributionReceipt {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  return (
    'id' in value &&
    typeof value.id === 'string' &&
    value.id.trim().length > 0 &&
    'status' in value &&
    value.status === 'pending' &&
    'createdAt' in value &&
    typeof value.createdAt === 'string' &&
    Number.isFinite(Date.parse(value.createdAt))
  )
}

export async function submitContribution(
  config: ContributionUploadConfiguration,
  submission: ContributionSubmission,
  options: ContributionUploadOptions,
): Promise<ContributionReceipt> {
  if (options.signal.aborted) {
    throw new DOMException('Request aborted', 'AbortError')
  }

  if (
    !submission.clientRequestId.trim() ||
    !UUID_PATTERN.test(submission.signId) ||
    submission.video.size === 0 ||
    !submission.meaning.trim() ||
    (submission.region !== 'unknown' && !!config.policy.supportedRegions && !config.policy.supportedRegions.includes(submission.region)) ||
    !Number.isFinite(submission.durationSeconds) ||
    submission.durationSeconds < 0 ||
    submission.policyVersion !== config.policy.version ||
    !PURPOSES.every(
      (purpose) => purpose === 'motion' && submission.consents.motion === undefined || typeof submission.consents[purpose] === 'boolean',
    ) ||
    !config.policy.requiredPurposes.every(
      (purpose) => submission.consents[purpose],
    )
  ) {
    throw new Error('Thông tin đóng góp không hợp lệ.')
  }

  const receipt: unknown = await config.adapter.submitIdempotently(
    submission,
    {
      signal: options.signal,
      onProgress(loaded, total) {
        if (
          options.signal.aborted ||
          !Number.isFinite(loaded) ||
          loaded < 0
        ) {
          return
        }

        const validTotal =
          typeof total === 'number' &&
          Number.isFinite(total) &&
          total > 0
            ? total
            : undefined

        options.onProgress(loaded, validTotal)
      },
    },
  )

  if (options.signal.aborted) {
    throw new DOMException('Request aborted', 'AbortError')
  }

  if (!isReceipt(receipt)) {
    throw new Error('Phản hồi đóng góp không hợp lệ.')
  }

  return {
    id: receipt.id,
    status: receipt.status,
    createdAt: receipt.createdAt,
  }
}
