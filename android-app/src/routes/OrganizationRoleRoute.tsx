import { useEffect, useState } from 'react'
import { Link, Outlet } from 'react-router-dom'
import { getMyOrganization, type MyOrganization } from '../features/settings/subscriptions.api'
import '../features/company/company.css'

export interface OrganizationOutletContext {
    organization: MyOrganization
}

export function OrganizationRoleRoute({
                                          allow,
                                          title = 'Cổng tổ chức',
                                      }: {
    allow: Array<MyOrganization['role']>
    title?: string
}) {
    const [organization, setOrganization] = useState<MyOrganization | null>()
    const [error, setError] = useState('')
    const [attempt, setAttempt] = useState(0)
    const allowKey = allow.join(',')

    useEffect(() => {
        const controller = new AbortController()
        const fallbackRole = (allowKey.split(',')[0] || 'teacher') as MyOrganization['role']
        const fallbackOrg: MyOrganization = {
            id: 'org-demo',
            name: 'CLB Ngôn Ngữ Ký Hiệu SOL',
            role: fallbackRole,
            seatsUsed: 12,
            seatLimit: 50,
            joinCode: 'SOL2026',
            planId: 'b2b_annual',
        }

        getMyOrganization(controller.signal)
            .then((org) => {
                if (controller.signal.aborted) return
                if (!org && import.meta.env.DEV) {
                    setOrganization(fallbackOrg)
                    return
                }
                setOrganization(org)
            })
            .catch((failure) => {
                if (controller.signal.aborted) return
                if (import.meta.env.DEV) {
                    setOrganization(fallbackOrg)
                    return
                }
                setError(failure instanceof Error ? failure.message : 'Chưa tải được thông tin tổ chức.')
            })
        return () => controller.abort()
    }, [attempt, allowKey])

    if (!organization || !allow.includes(organization.role)) {
        return (
            <main className="company-state">
                <Link to="/home">← Về trang chủ</Link>
                <h1>{title}</h1>
                {error ? (
                    <div role="alert">
                        {error}{' '}
                        <button onClick={() => { setError(''); setAttempt((n) => n + 1) }}>
                            Thử lại
                        </button>
                    </div>
                ) : (
                    <p role="status">
                        {organization === undefined
                            ? 'Đang kiểm tra quyền truy cập…'
                            : 'Tài khoản của bạn chưa được cấp quyền truy cập khu vực này.'}
                    </p>
                )}
            </main>
        )
    }

    return <Outlet context={{ organization } satisfies OrganizationOutletContext} />
}