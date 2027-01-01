import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { createSubscriptionPayment, getMyOrganization, getPaymentStatus, getSubscriptionPlans, parseSubscriptionPlans } from './subscriptions.api'
import { parseEntitlementSummary } from './entitlement.service'
vi.mock('../auth/auth.service', async importOriginal => ({
  ...await importOriginal<typeof import('../auth/auth.service')>(),
  ensureAuthSession: vi.fn(async () => ({ accessToken: 'test', tokenType: 'Bearer', user: { id: 'user' } })),
}))
const plans = [
  { id: 'pro_1m', kind: 'individual', label: 'Pro 1 Month', amount: 79000, days: 30, seatLimit: null, selfServe: true },
  { id: 'b2b_pilot', kind: 'organization', label: 'B2B Pilot Plan', amount: 1490000, days: 30, seatLimit: 25, selfServe: true },
  { id: 'b2b_annual', kind: 'organization', label: 'Annual Training Contract', amount: 24000000, days: 365, seatLimit: null, selfServe: false },
]
const reply = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status })
const signal = () => new AbortController().signal
beforeEach(() => { vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test/api/v1'); vi.stubGlobal('fetch', vi.fn()) })
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('current BE payment contract — FE consumer only', () => {
  it('keeps server price, identity and sales mode without inventing a fourth offer', async () => {
    vi.mocked(fetch).mockResolvedValue(reply(plans))
    expect(await getSubscriptionPlans(signal())).toEqual(plans)
    expect(parseSubscriptionPlans(plans).find(plan => plan.kind === 'individual' && plan.days >= 300)).toBeUndefined()
    expect(parseSubscriptionPlans(plans)[2].selfServe).toBe(false)
    expect(() => parseSubscriptionPlans([{ id: 'personal_yearly', accountType: 'personal', available: true }])).toThrow()
  })
  it('treats only explicit no-membership as no organization; surfaces server failure', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'You do not belong to any active organization' } }), { status: 404 })).mockResolvedValueOnce(reply(null, 500))
    expect(await getMyOrganization(signal())).toBeNull()
    await expect(getMyOrganization(signal())).rejects.toThrow('500')
  })
  it('does not offer organization creation when the old BE lacks the route', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Not Found' } }), { status: 404 }))
    await expect(getMyOrganization(signal())).rejects.toThrow('chưa sẵn sàng')
    await expect(getSubscriptionPlans(signal())).rejects.toThrow('chưa sẵn sàng')
  })
  it('sends organizationId only for the selected organization checkout', async () => {
    vi.mocked(fetch).mockImplementation(async () => reply({ paymentUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html', orderId: 'ORDtest' }))
    await createSubscriptionPayment('pro_1m')
    expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string)).toEqual({ planId: 'pro_1m' })
    await createSubscriptionPayment('b2b_pilot', 'org-id')
    expect(JSON.parse(vi.mocked(fetch).mock.calls[1][1]!.body as string)).toEqual({ planId: 'b2b_pilot', organizationId: 'org-id' })
  })
  it('rejects an unexpected checkout redirect', async () => {
    vi.mocked(fetch).mockResolvedValue(reply({ paymentUrl: 'https://unexpected.test/pay', orderId: 'ORDtest' }))
    await expect(createSubscriptionPayment('pro_1m')).rejects.toThrow('Địa chỉ thanh toán')
  })
  it('keeps a pending order pending and supports organization success without personal Pro expiry', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(reply({ orderId: 'ORDtest', status: 'pending', planId: 'b2b_pilot', amount: 1490000, paidProUntil: null }))
      .mockResolvedValueOnce(reply({ orderId: 'ORDtest', status: 'success', planId: 'b2b_pilot', amount: 1490000, paidProUntil: null }))
    expect((await getPaymentStatus('ORDtest', signal())).status).toBe('pending')
    expect((await getPaymentStatus('ORDtest', signal())).status).toBe('success')
  })
  it('accepts the new organization entitlement label without fabricating access', () => {
    const grant = { status: 'active', expiresAt: '2027-01-01T00:00:00Z' }
    const value = { accessLevel: 'pro', planLabel: 'Organization Pro', paidProSupported: true,
      paidPro: null, rewardPro: null, organizationPro: grant, contributionPoints: 0 }
    expect(parseEntitlementSummary(value)).toEqual(value)
  })
})

it('connects organization join, member listing and removal to real endpoints', async () => {
  const { joinOrganization, listOrganizationMembers, removeOrganizationMember } = await import('./subscriptions.api')
  vi.mocked(fetch).mockResolvedValueOnce(reply({ organizationId: 'org' }))
    .mockResolvedValueOnce(reply([{ userId: 'member', displayName: null, email: 'm@example.test', role: 'member', joinedAt: '2026-11-06T00:00:00Z' }]))
    .mockResolvedValueOnce(reply({ removed: true }))
  await joinOrganization(' ABCDEF ')
  expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string)).toEqual({ joinCode: 'ABCDEF' })
  expect(await listOrganizationMembers('org', signal())).toHaveLength(1)
  await removeOrganizationMember('org', 'member')
  expect(vi.mocked(fetch).mock.calls[2][0]).toBe('https://api.example.test/api/v1/organizations/org/members/member')
  expect(vi.mocked(fetch).mock.calls[2][1]!.method).toBe('DELETE')
})
