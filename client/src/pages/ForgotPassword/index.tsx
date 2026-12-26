import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert, Button, Form, Input, Result } from 'antd'
import { ArrowLeftOutlined, LockOutlined, MailOutlined } from '@ant-design/icons'
import AuthLayout from '../../components/AuthLayout'
import { useForgotPassword, useResetPassword } from '../../hooks/queries/auth'
import { useResendTimer } from '../../hooks/useResendTimer'
import { errorMessage } from '../../services/apiError'

interface ResetForm {
  email_otp: string
  phone_otp: string
  new_password: string
  confirm: string
}

const digitsOnly = (v: string) => v.replace(/\D/g, '')

/** Forgot password: a code by mail and a code by SMS, both needed to set a new password. */
export default function ForgotPassword() {
  const forgot = useForgotPassword()
  const reset = useResetPassword()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [done, setDone] = useState(false)
  const { waitSeconds, start: startTimer } = useResendTimer()

  const askCodes = (to: string) =>
    forgot.mutate(
      { email: to },
      {
        onSuccess: (res) => {
          setEmail(to)
          reset.reset()
          startTimer(res.resend_after_seconds)
        },
      },
    )

  const onReset = (v: ResetForm) => reset.mutate({ email, email_otp: v.email_otp, phone_otp: v.phone_otp, new_password: v.new_password }, { onSuccess: () => setDone(true) })

  if (done) {
    return (
      <AuthLayout title="Password changed" subtitle="You are signed out on every device. Sign in with your new password.">
        <Result status="success" style={{ padding: '8px 0 24px' }} />
        <Button type="primary" block size="large" style={{ height: 50, fontSize: 16 }} onClick={() => navigate('/login', { replace: true })}>
          Go to sign in
        </Button>
      </AuthLayout>
    )
  }

  const step = email ? 'codes' : 'email'
  const error = step === 'codes' ? (reset.error ?? forgot.error) : forgot.error

  return (
    <AuthLayout
      title={step === 'email' ? 'Forgot password' : 'Enter both codes'}
      subtitle={
        step === 'email'
          ? 'Enter your work email. We will send one code to your email and one code to your mobile by SMS.'
          : `If ${email} has an account, we sent a code to that email and a code to its mobile. They work for 10 minutes.`
      }
    >
      {error && <Alert type="error" showIcon title={errorMessage(error)} style={{ marginBottom: 20 }} />}

      {step === 'email' && (
        <Form<{ email: string }> layout="vertical" size="large" requiredMark={false} onFinish={(v) => askCodes(v.email.trim())} disabled={forgot.isPending}>
          <Form.Item label="Work email" name="email" rules={[{ required: true, type: 'email', message: 'Enter a valid email' }]}>
            <Input prefix={<MailOutlined className="faint" />} placeholder="name@michy.in" autoComplete="email" autoFocus />
          </Form.Item>
          <Button type="primary" htmlType="submit" block size="large" loading={forgot.isPending} style={{ height: 50, fontSize: 16 }}>
            Send codes
          </Button>
        </Form>
      )}

      {step === 'codes' && (
        <Form<ResetForm> layout="vertical" size="large" requiredMark={false} onFinish={onReset} disabled={reset.isPending}>
          <Form.Item label="Code from your email" name="email_otp" getValueFromEvent={digitsOnly} rules={[{ required: true, len: 6, message: 'Enter the 6-digit code' }]}>
            <Input.OTP length={6} formatter={digitsOnly} autoFocus />
          </Form.Item>
          <Form.Item label="Code from SMS" name="phone_otp" getValueFromEvent={digitsOnly} rules={[{ required: true, len: 6, message: 'Enter the 6-digit code' }]}>
            <Input.OTP length={6} formatter={digitsOnly} />
          </Form.Item>
          <Form.Item label="New password" name="new_password" rules={[{ required: true, min: 8, message: 'Use at least 8 characters' }]}>
            <Input.Password prefix={<LockOutlined className="faint" />} placeholder="At least 8 characters" autoComplete="new-password" />
          </Form.Item>
          <Form.Item
            label="Confirm new password"
            name="confirm"
            dependencies={['new_password']}
            rules={[
              { required: true, message: 'Type the password again' },
              ({ getFieldValue }) => ({
                validator: (_, value) => (!value || getFieldValue('new_password') === value ? Promise.resolve() : Promise.reject(new Error('Passwords do not match'))),
              }),
            ]}
          >
            <Input.Password prefix={<LockOutlined className="faint" />} placeholder="Type it again" autoComplete="new-password" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block size="large" loading={reset.isPending} style={{ height: 50, fontSize: 16 }}>
            Set new password
          </Button>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between', alignItems: 'center', marginTop: 18 }}>
            <Button type="link" icon={<ArrowLeftOutlined />} style={{ padding: 0 }} onClick={() => setEmail('')} disabled={reset.isPending}>
              Change email
            </Button>
            <Button type="link" style={{ padding: 0 }} onClick={() => askCodes(email)} loading={forgot.isPending} disabled={waitSeconds > 0 || reset.isPending}>
              {waitSeconds > 0 ? `Resend codes in ${waitSeconds}s` : 'Resend codes'}
            </Button>
          </div>
          <p className="muted" style={{ marginTop: 16, fontSize: 13 }}>
            Lost your phone or no codes came? Ask your Super Admin to reset your password.
          </p>
        </Form>
      )}

      <p className="muted" style={{ marginTop: 24, textAlign: 'center' }}>
        Remembered it?{' '}
        <Link to="/login" style={{ fontWeight: 700 }}>
          Sign in
        </Link>
      </p>
    </AuthLayout>
  )
}
