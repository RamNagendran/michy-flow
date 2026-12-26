import { Alert, Form, Input, Modal } from 'antd'
import { MobileOutlined } from '@ant-design/icons'
import { useUpdateUser } from '../../hooks/queries/users'
import type { ManagedUser } from '../../types/auth'
import { cleanMobile, mobileRules } from '../../utils/mobile'

interface Props {
  user: ManagedUser
  onClose: () => void
}

/** Change a person's mobile number. Login codes go to the new number from now on. */
export default function EditMobileModal({ user, onClose }: Props) {
  const [form] = Form.useForm<{ phone: string }>()
  const update = useUpdateUser()

  const onFinish = ({ phone }: { phone: string }) => (phone === user.phone ? onClose() : update.mutate({ id: user.id, body: { phone } }, { onSuccess: onClose }))

  return (
    <Modal open title={`Mobile number of ${user.full_name}`} okText="Save" onOk={() => form.submit()} onCancel={onClose} confirmLoading={update.isPending} destroyOnHidden>
      {user.login_otp_required && (
        <Alert type="info" showIcon title="SMS code at login is on for this person. Their next login code goes to the new number." style={{ marginBottom: 16 }} />
      )}
      <Form form={form} layout="vertical" requiredMark={false} initialValues={{ phone: user.phone ?? '' }} onFinish={onFinish} style={{ marginTop: 8 }}>
        <Form.Item label="Mobile number" name="phone" rules={mobileRules} normalize={cleanMobile}>
          <Input prefix={<MobileOutlined className="faint" />} addonBefore="+91" placeholder="10-digit mobile number" inputMode="numeric" maxLength={10} autoComplete="off" autoFocus />
        </Form.Item>
      </Form>
    </Modal>
  )
}
