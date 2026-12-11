import { Tooltip } from 'antd'
import { LinkOutlined } from '@ant-design/icons'

/** On an entry whose bill's other grades are not on this page (another page, or filtered out). */
export default function BillChip({ of }: { of: number }) {
  return (
    <Tooltip title={`This bill was saved as ${of} entries, one per grade. Search the bill number to see them together.`}>
      <span className="bill-chip">
        <LinkOutlined /> 1 of {of} grades on this bill
      </span>
    </Tooltip>
  )
}
