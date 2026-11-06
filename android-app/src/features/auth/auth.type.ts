export interface LoginRequest {
  email: string
  password: string
}

export interface AuthUser {
  role?: string
  id: string
  email: string
  displayName: string | null
  authProvider: string
  emailVerified: boolean
  createdAt: string
}

export interface AuthSession {
  accessToken: string
  refreshToken: string
  tokenType: string
  expiresIn: number
  user: AuthUser
}