import { useEffect, useState } from 'react'
import { Star } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'

import { AsyncState } from '../../../components/feedback/AsyncState'
import { AuthExpiredError } from '../../auth/auth.service'
import {
  EntitlementUnavailableError,
  getEntitlementSummary,
  type EntitlementGrant,
  type EntitlementSummary,
} from '../entitlement.service'

type LoadState = 'loading' | 'ready' | 'unavailable' | 'error'

const GRANT_LABELS: Record<EntitlementGrant['status'], string> = {
  active: 'Đang hoạt động',
  inactive: 'Không hoạt động',
  expired: 'Đã hết hạn',
}

function GrantRow({
  title,
  grant,
}: {
  title: string
  grant: EntitlementGrant | null
}) {
  return (
    <div className="setting-item">
      <span className="setting-item__content">
        <strong>{title}</strong>

        <small
          style={{
            whiteSpace: 'normal',
            overflowWrap: 'anywhere',
            lineHeight: 1.6,
          }}
        >
          {!grant
            ? 'Chưa có dữ liệu'
            : grant.expiresAt
              ? `Thời hạn: ${new Date(grant.expiresAt).toLocaleString('vi-VN')}`
              : grant.status === 'inactive' ? 'Chưa kích hoạt' : 'Không giới hạn thời hạn'}
        </small>
      </span>

      <span className="setting-item__value">
        {grant ? GRANT_LABELS[grant.status] : 'Chưa xác định'}
      </span>
    </div>
  )
}

export function EntitlementPanel({ showPlansLink = true }: { showPlansLink?: boolean }) {
  const navigate = useNavigate()

  const [state, setState] = useState<LoadState>('loading')
  const [data, setData] = useState<EntitlementSummary | null>(null)
  const [message, setMessage] = useState('')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      try {
        const result = await getEntitlementSummary(controller.signal)

        if (controller.signal.aborted) return

        setData(result)
        setState('ready')
      } catch (error) {
        if (controller.signal.aborted) return

        if (error instanceof AuthExpiredError) {
          navigate('/login', { replace: true })
          return
        }

        if (error instanceof EntitlementUnavailableError) {
          setState('unavailable')
          setMessage(
            'Chức năng hiển thị gói sử dụng chưa được kết nối. ' +
              'Hiện chưa xác định được gói của bạn.',
          )
          return
        }

        setState('error')
        setMessage(
          'Không tải được quyền sử dụng. Vui lòng thử lại.',
        )
      }
    }

    void load()

    return () => controller.abort()
  }, [retry, navigate])

  return (
    <section
      className="settings-section"
      aria-labelledby="plan-title"
      aria-busy={state === 'loading'}
    >
      <h2 id="plan-title">Gói sử dụng</h2>

      {state === 'loading' && (
        <AsyncState
          kind="loading"
          title="Đang tải quyền sử dụng…"
        />
      )}

      {(state === 'unavailable' || state === 'error') && (
        <AsyncState
          kind={state}
          title={
            state === 'error'
              ? 'Không tải được gói sử dụng'
              : 'Thông tin gói chưa sẵn sàng'
          }
          description={message}
          action={state === 'error'
            ? {
                label: 'Thử tải lại',
                onClick: () => {
                  setState('loading')
                  setData(null)
                  setMessage('')
                  setRetry((value) => value + 1)
                },
              }
            : undefined}
        />
      )}

      {state === 'ready' && data && (
        <div className="settings-list">
          <div className="setting-item">
            <span className="setting-item__icon" aria-hidden="true">
              <Star size={19} />
            </span>

            <span className="setting-item__content">
              <strong>Quyền sử dụng hiện tại</strong>
              <small>Theo thông tin tài khoản</small>
            </span>

            <span className="setting-item__value">
              {data.planLabel}
            </span>
          </div>

          {data.paidProSupported && <GrantRow title="Paid Pro" grant={data.paidPro} />}
          <GrantRow title="Reward Pro" grant={data.rewardPro} />
          {data.organizationPro !== undefined && <GrantRow title="Organization Pro" grant={data.organizationPro} />}

          <div className="setting-item">
            <span className="setting-item__content">
              <strong>Điểm đóng góp</strong>
              <small>Điểm đã được ghi nhận</small>
            </span>

            <span className="setting-item__value">
              {data.contributionPoints === null
                ? 'Chưa có dữ liệu'
                : `${data.contributionPoints} điểm`}
            </span>
          </div>
          <button className="catalog-button" type="button" onClick={() => { setState('loading'); setData(null); setMessage(''); setRetry(value => value + 1) }}>
            Tải lại quyền sử dụng
          </button>
        </div>
      )}
      {showPlansLink && (
        <Link className="catalog-button" to="/plans" style={{ display: 'flex', justifyContent: 'center', marginTop: 12 }}>
          Xem các gói sử dụng
        </Link>
      )}
    </section>
  )
}
