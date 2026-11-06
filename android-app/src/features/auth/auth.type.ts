export interface LoginRequest {
  email: string
  password: string
}

export interface AuthUser {
  id: string
  email: string
  displayName: string | null
  authProvider: string
  emailVerified: boolean
  accountType?: 'personal' | 'business'
  billingCycle?: 'monthly' | 'yearly'
  organizationName?: string | null
  paidPlanId?: string | null
  createdAt: string
}

export interface AuthSession {
  accessToken: string
  refreshToken: string
  tokenType: string
  expiresIn: number
  user: AuthUser
}
