
import type {
  RewardHistoryItem,
} from '../rewards.api'

interface RewardHistoryProps {
  items: RewardHistoryItem[]
}

const REASON_LABELS: Record<string, string> = {
  qa_accepted: 'Video được QA chấp nhận',
  redeem_reward_pro: 'Đổi điểm lấy Reward Pro',
}

function getReasonLabel(reason: string): string {
  return REASON_LABELS[reason] ?? reason
}

export function RewardHistory({
  items,
}: RewardHistoryProps) {
  return (
    <section
      className="contribution-intro"
      aria-label="Lịch sử điểm thưởng"
    >
      <h2>Lịch sử điểm thưởng</h2>

      <p>
        Tối đa 20 giao dịch gần nhất.
        Điểm dương là điểm được cộng,
        điểm âm là điểm bị trừ.
      </p>

      {items.length === 0 ? (
        <p>Chưa có giao dịch điểm thưởng nào.</p>
      ) : (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            marginTop: 16,
          }}
        >
          {items.map((item) => (
            <article
              key={item.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                paddingBottom: 12,
                borderBottom:
                  '1px solid var(--border-color, #e5e7eb)',
              }}
            >
              <div
                style={{
                  minWidth: 0,
                  flex: 1,
                }}
              >
                <strong
                  style={{
                    display: 'block',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {getReasonLabel(item.reason)}
                </strong>

                <small>
                  {new Date(
                    item.createdAt,
                  ).toLocaleString('vi-VN')}
                </small>
              </div>

              <strong
                style={{
                  whiteSpace: 'nowrap',
                  color:
                    item.delta > 0
                      ? '#15803d'
                      : item.delta < 0
                        ? '#b91c1c'
                        : 'inherit',
                }}
              >
                {item.delta > 0 ? '+' : ''}
                {item.delta.toLocaleString('vi-VN')}
                {' '}điểm
              </strong>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
