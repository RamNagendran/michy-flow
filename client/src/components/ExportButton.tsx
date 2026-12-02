import { Button } from 'antd'
import { DownloadOutlined } from '@ant-design/icons'
import { useExport, type ExportSpec } from '../hooks/useExport'

interface Props extends ExportSpec {
  /** Figures still loading: exporting now would miss them or mix old ones in. */
  loading?: boolean
  size?: 'small' | 'middle' | 'large'
}

/** The one "Export" button used everywhere. In-charges never see it. */
export default function ExportButton({ loading, size, ...spec }: Props) {
  const { allowed, busy, run } = useExport(spec)
  if (!allowed) return null
  return (
    <Button size={size} icon={<DownloadOutlined />} loading={busy} disabled={loading} onClick={() => void run()}>
      Export
    </Button>
  )
}
