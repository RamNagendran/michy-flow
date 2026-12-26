import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../services/api'
import { API_ROUTES } from '../../utils/apiRoutes'
import { useAppDispatch, useAppSelector } from '../../statemanager/hooks'
import { sessionStarted } from '../../statemanager/slices/authSlice'
import type {
  AuthUser,
  ChangePasswordRequest,
  ForgotPasswordRequest,
  LoginChallenge,
  LoginRequest,
  LoginSendCodeRequest,
  LoginVerifyRequest,
  ResetPasswordRequest,
  SignupOtpRequest,
  SignupOtpResponse,
  SignupRequest,
  TokenResponse,
} from '../../types/auth'
import { markActivity } from '../useIdleLogout'
import { useNotify } from '../useNotify'

export const authKeys = {
  all: ['auth'] as const,
  me: () => [...authKeys.all, 'me'] as const,
}

export function useMe() {
  const token = useAppSelector((s) => s.auth.accessToken)
  return useQuery({
    queryKey: authKeys.me(),
    queryFn: async () => (await api.get<AuthUser>(API_ROUTES.auth.me)).data,
    enabled: !!token,
    staleTime: 5 * 60_000,
  })
}

function useStartSession() {
  const dispatch = useAppDispatch()
  const qc = useQueryClient()
  return (data: TokenResponse) => {
    markActivity()
    // A new sign-in starts from an empty cache: nothing saved from an earlier session shows.
    qc.clear()
    dispatch(sessionStarted(data))
    qc.setQueryData(authKeys.me(), data.user)
  }
}

/** Step 1 of login: checks the password. Signs in at once unless the SMS code is on for this person; then it sends the code. */
export function useLogin() {
  const startSession = useStartSession()
  return useMutation({
    mutationFn: async (body: LoginRequest) => (await api.post<LoginChallenge>(API_ROUTES.auth.login, body)).data,
    onSuccess: (res) => {
      if (res.session) startSession(res.session)
    },
  })
}

/** Resends the login code, or sends it to the mobile being added (first login without one). */
export function useLoginSendCode() {
  return useMutation({
    mutationFn: async (body: LoginSendCodeRequest) => (await api.post<LoginChallenge>(API_ROUTES.auth.loginSendCode, body)).data,
  })
}

/** Step 2 of login: the SMS code starts the session. */
export function useLoginVerify() {
  const startSession = useStartSession()
  return useMutation({
    mutationFn: async (body: LoginVerifyRequest) => (await api.post<TokenResponse>(API_ROUTES.auth.loginVerify, body)).data,
    onSuccess: startSession,
  })
}

/** Mails one code and sends one by SMS, if the account exists. The answer is the same either way. */
export function useForgotPassword() {
  return useMutation({
    mutationFn: async (body: ForgotPasswordRequest) => (await api.post<SignupOtpResponse>(API_ROUTES.auth.forgotPassword, body)).data,
  })
}

/** Both codes right: sets the new password and signs out every session. */
export function useResetPassword() {
  return useMutation({
    mutationFn: async (body: ResetPasswordRequest) => {
      await api.post(API_ROUTES.auth.resetPassword, body)
    },
  })
}

/** Mails one 6-digit code and sends another by SMS; sign-up needs both. */
export function useSignupOtp() {
  return useMutation({
    mutationFn: async (body: SignupOtpRequest) => (await api.post<SignupOtpResponse>(API_ROUTES.auth.signupOtp, body)).data,
  })
}

export function useSignup() {
  const startSession = useStartSession()
  return useMutation({
    mutationFn: async (body: SignupRequest) => (await api.post<TokenResponse>(API_ROUTES.auth.signup, body)).data,
    onSuccess: startSession,
  })
}

/** Changing the password signs out every other session; the server returns fresh tokens for this one. */
export function useChangePassword() {
  const notify = useNotify()
  const startSession = useStartSession()
  return useMutation({
    mutationFn: async (body: ChangePasswordRequest) => (await api.post<TokenResponse>(API_ROUTES.auth.changePassword, body)).data,
    onSuccess: (data) => {
      startSession(data)
      notify.success('Password changed')
    },
  })
}
