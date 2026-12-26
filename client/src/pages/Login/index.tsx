import { useState } from 'react'
import { Link, useLocation, useNavigate, type Location } from 'react-router-dom'
import { Alert, Button, Form, Input } from 'antd'
import { ArrowLeftOutlined, LockOutlined, MailOutlined, MobileOutlined } from '@ant-design/icons'
import AuthLayout from '../../components/AuthLayout'
import { useLogin, useLoginSendCode, useLoginVerify } from '../../hooks/queries/auth'
import { useResendTimer } from '../../hooks/useResendTimer'
import { errorMessage } from '../../services/apiError'
import type { AuthUser, LoginChallenge, LoginRequest } from '../../types/auth'
import { cleanMobile, mobileRules } from '../../utils/mobile'
import { homePath } from '../../utils/navigation'

/** Email + password. For people the SMS code is on for, a second step: the 6-digit code sent by SMS (no mobile yet: add one first). */
export default function Login() {
  const login = useLogin()
  const sendCode = useLoginSendCode()
  const verify = useLoginVerify()
  const navigate = useNavigate()
  const from = (useLocation().state as { from?: Location } | null)?.from?.pathname
  const [challenge, setChallenge] = useState<LoginChallenge | null>(null)
  // The mobile being added, for people who have none yet.
  const [newPhone, setNewPhone] = useState('')
  const [otp, setOtp] = useState('')
  const { waitSeconds, start: startTimer } = useResendTimer()

  const goHome = (user: AuthUser) => navigate(user.must_change_password ? '/change-password' : (from ?? homePath(user)), { replace: true })

  const onPassword = (values: LoginRequest) =>
    login.mutate(values, {
      onSuccess: (res) => {
        if (res.session) return goHome(res.session.user)
        setChallenge(res)
        setOtp('')
        if (!res.needs_phone) startTimer(res.resend_after_seconds)
      },
    })

  const askCode = (phone?: string) =>
    challenge?.ticket &&
    sendCode.mutate(
      { ticket: challenge.ticket, phone },
      {
        onSuccess: (res) => {
          setChallenge(res)
          setOtp('')
          verify.reset()
          startTimer(res.resend_after_seconds)
        },
      },
    )

  const onVerify = () =>
    challenge?.ticket && verify.mutate({ ticket: challenge.ticket, otp, phone: newPhone || undefined }, { onSuccess: ({ user }) => goHome(user) })

  const startOver = () => {
    setChallenge(null)
    setNewPhone('')
    setOtp('')
    sendCode.reset()
    verify.reset()
  }

  const step = !challenge ? 'password' : challenge.needs_phone ? 'phone' : 'code'
  const error = step === 'password' ? login.error : (verify.error ?? sendCode.error)
  const titles = {
    password: ['Welcome back', 'Sign in with your work email to continue.'],
    phone: ['Add your mobile number', 'From now on, every login needs a code sent to your mobile. Enter your number to get the code.'],
    code: ['Enter the SMS code', `We sent a 6-digit code to ${challenge?.phone_masked ?? 'your mobile'}. It works for 10 minutes.`],
  }

  return (
    <AuthLayout title={titles[step][0]} subtitle={titles[step][1]}>
      {error && <Alert type="error" showIcon title={errorMessage(error)} style={{ marginBottom: 20 }} />}

      {step === 'password' && (
        <Form<LoginRequest> layout="vertical" size="large" requiredMark={false} onFinish={onPassword} disabled={login.isPending}>
          <Form.Item label="Work email" name="email" rules={[{ required: true, type: 'email', message: 'Enter a valid email' }]}>
            <Input prefix={<MailOutlined className="faint" />} placeholder="name@michy.in" autoComplete="email" autoFocus />
          </Form.Item>
          <Form.Item label="Password" name="password" rules={[{ required: true, message: 'Enter your password' }]} style={{ marginBottom: 8 }}>
            <Input.Password prefix={<LockOutlined className="faint" />} placeholder="Enter your password" autoComplete="current-password" />
          </Form.Item>
          <div style={{ textAlign: 'right', marginBottom: 20 }}>
            <Link to="/forgot-password" style={{ fontWeight: 600 }}>
              Forgot password?
            </Link>
          </div>
          <Button type="primary" htmlType="submit" block size="large" loading={login.isPending} style={{ height: 50, fontSize: 16 }}>
            Sign in
          </Button>
        </Form>
      )}

      {step === 'phone' && (
        <Form layout="vertical" size="large" requiredMark={false} onFinish={({ phone }: { phone: string }) => askCode(phone)} disabled={sendCode.isPending}>
          <Form.Item label="Mobile number" name="phone" rules={mobileRules} normalize={cleanMobile}>
            <Input
              prefix={<MobileOutlined className="faint" />}
              addonBefore="+91"
              placeholder="10-digit mobile number"
              inputMode="numeric"
              maxLength={10}
              autoComplete="tel-national"
              autoFocus
              onChange={(e) => setNewPhone(cleanMobile(e.target.value))}
            />
          </Form.Item>
          <Button type="primary" htmlType="submit" block size="large" loading={sendCode.isPending} style={{ height: 50, fontSize: 16 }}>
            Send code
          </Button>
        </Form>
      )}

      {step === 'code' && (
        <div>
          <div style={{ fontWeight: 600, marginBottom: 10 }}>Enter the code</div>
          <Input.OTP length={6} size="large" value={otp} onChange={setOtp} disabled={verify.isPending} formatter={(v) => v.replace(/\D/g, '')} autoFocus />
          <Button type="primary" block size="large" disabled={otp.length !== 6} loading={verify.isPending} onClick={onVerify} style={{ height: 50, fontSize: 16, marginTop: 24 }}>
            Verify and sign in
          </Button>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between', alignItems: 'center', marginTop: 18 }}>
            <Button type="link" icon={<ArrowLeftOutlined />} style={{ padding: 0 }} onClick={startOver} disabled={verify.isPending}>
              Back
            </Button>
            <Button type="link" style={{ padding: 0 }} onClick={() => askCode(newPhone || undefined)} loading={sendCode.isPending} disabled={waitSeconds > 0 || verify.isPending}>
              {waitSeconds > 0 ? `Resend code in ${waitSeconds}s` : 'Resend code'}
            </Button>
          </div>
        </div>
      )}

      {step === 'phone' && (
        <Button type="link" icon={<ArrowLeftOutlined />} style={{ padding: 0, marginTop: 18 }} onClick={startOver}>
          Back
        </Button>
      )}
    </AuthLayout>
  )
}
