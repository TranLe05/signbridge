import { useEffect, useState } from 'react'
import { getSubscriptionPlans, type SubscriptionPlan } from './subscriptions.api'

export function usePlanCatalog() {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void getSubscriptionPlans(controller.signal).then(rows => {
      if (!controller.signal.aborted) setPlans(rows)
    }).catch(failure => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Chưa tải được gói.')
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [attempt])
  function retry() { setPlans([]); setError(''); setLoading(true); setAttempt(x => x + 1) }
  return { plans, error, loading, retry }
}
export function formatPlanPrice(plan: SubscriptionPlan) {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(plan.amount)
}
export function planPeriod(plan: SubscriptionPlan) {
  return plan.days === 30 ? '30 ngày' : plan.days === 365 ? '1 năm' : `${plan.days} ngày`
}
export function displayPlanName(plan: SubscriptionPlan) {
  const labels: Record<string, string> = {
    pro_1m: 'SignBridge Pro',
    b2b_pilot: 'Doanh nghiệp thí điểm',
    b2b_annual: 'Đào tạo hằng năm',
  }
  return labels[plan.id] ?? plan.label
}
