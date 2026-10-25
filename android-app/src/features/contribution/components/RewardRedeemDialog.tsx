
import { useEffect, useRef } from 'react'

import type { RewardBalance } from '../rewards.api'

interface RewardRedeemDialogProps {
  reward: RewardBalance
  onClose: () => void
}

export function RewardRedeemDialog({
  reward,
  onClose,
}: RewardRedeemDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  const enoughPoints =
    reward.points >= reward.redeemCost

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (!dialog.open) {
      dialog.showModal()
    }

    return () => {
      if (dialog.open) dialog.close()
    }
  }, [])

  const remaining = enoughPoints
    ? reward.points - reward.redeemCost
    : reward.points

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      aria-labelledby="reward-redeem-title"
      aria-describedby="reward-redeem-description"
      style={{
        border: 'none',
        borderRadius: 16,
        padding: 24,
        width: 'calc(100% - 32px)',
        maxWidth: 440,
        boxShadow: '0 16px 48px #0003',
      }}
    >
      <h2
        id="reward-redeem-title"
        style={{ marginTop: 0 }}
      >
        Xác nhận thông tin đổi điểm
      </h2>

      <p id="reward-redeem-description">
        Kiểm tra quyền lợi và số điểm trước
        khi thực hiện giao dịch.
      </p>

      <dl>
        <div>
          <dt>Điểm hiện có</dt>
          <dd>
            <strong>
              {reward.points.toLocaleString('vi-VN')}
              {' '}điểm
            </strong>
          </dd>
        </div>

        <div>
          <dt>Chi phí đổi</dt>
          <dd>
            <strong>
              {reward.redeemCost.toLocaleString('vi-VN')}
              {' '}điểm
            </strong>
          </dd>
        </div>

        <div>
          <dt>Quyền lợi nhận được</dt>
          <dd>
            <strong>
              {reward.rewardProDays} ngày Reward Pro
            </strong>
          </dd>
        </div>

        <div>
          <dt>Điểm dự kiến sau khi đổi</dt>
          <dd>
            <strong>
              {remaining.toLocaleString('vi-VN')}
              {' '}điểm
            </strong>
          </dd>
        </div>
      </dl>

      {reward.rewardProUntil && (
        <p>
          Reward Pro hiện được ghi nhận đến:{' '}
          <strong>
            {new Date(
              reward.rewardProUntil,
            ).toLocaleString('vi-VN')}
          </strong>
          . Nếu đổi thành công, Backend sẽ xác định
          thời hạn mới.
        </p>
      )}

      
        {!enoughPoints ? (
        <p role="status">
            Bạn còn thiếu{' '}
            <strong>
            {(reward.redeemCost - reward.points).toLocaleString('vi-VN')}
            {' '}điểm
            </strong>
            {' '}để đủ điều kiện đổi.
        </p>
        ) : (
        <div role="status">
            <p>
            Bạn đã đủ điểm để đổi Reward Pro.
            </p>

            <p>
            Tính năng giao dịch đang chờ xác nhận
            cơ chế chống trừ điểm trùng từ Backend.
            </p>

            <p>
            Trong thời gian này, bạn vẫn có thể
            theo dõi số dư và lịch sử điểm thưởng.
            </p>
        </div>
        )}


      <button
        className="contribution-primary-button"
        type="button"
        onClick={onClose}
        style={{ width: '100%', marginTop: 16 }}
      >
        Đã hiểu
      </button>
    </dialog>
  )
}
