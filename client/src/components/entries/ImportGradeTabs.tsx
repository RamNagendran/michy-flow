import { Form, InputNumber, Select, Tabs } from 'antd'
import { gradeInfo, itemsFor } from '../../data/grades'
import { formatINR, formatRateIn, qtyInputProps } from '../../utils/format'
import { rupeeRate, splitBill, totalQty, usedLines, type ImportLine } from '../../utils/importPrice'
import VehicleNumbersInput from './VehicleNumbersInput'

type Company = Parameters<typeof itemsFor>[2]

interface Props {
  company?: Company
  /** Index of the open tab. */
  active: number
  onActive: (i: number) => void
}

/**
 * Grade A and Grade C tabs, each with its own containers and quantity. Bills never show grades: the company splits
 * them. Everything starts in Grade A; a tab left without a quantity is not saved. The bill's money is shared by
 * quantity, so every grade has the same rate per kg. Each grade goes to its own stock.
 */
export default function ImportGradeTabs({ company, active, onActive }: Props) {
  const form = Form.useFormInstance()
  const lines: ImportLine[] = Form.useWatch('lines', form) ?? []
  const foreignAmount: number | undefined = Form.useWatch('foreignAmount', form)
  const assessableValue: number | undefined = Form.useWatch('assessableValue', form)
  const customsDuty: number | undefined = Form.useWatch('customsDuty', form)
  const byGrade = new Map(splitBill({ foreignAmount, assessableValue, customsDuty }, usedLines(lines)).map((l) => [l.grade, l]))
  const rate = rupeeRate(assessableValue, totalQty(lines))

  const all = (): ImportLine[] => form.getFieldValue('lines') ?? []
  const inUse = (i: number) => (all()[i]?.qty ?? 0) > 0
  const qtyRule = (i: number) => ({
    validator: async (_: unknown, v?: number) => {
      if (v !== undefined && v !== null && v < 0) throw new Error('Enter the weight in kg')
      if (!v && !all().some((l, j) => j !== i && (l?.qty ?? 0) > 0)) throw new Error('Enter the weight in kg')
    },
  })
  const itemRule = (i: number) => ({
    validator: async (_: unknown, v?: string) => {
      if (inUse(i) && !v) throw new Error('Choose one')
    },
  })
  // A container carries one grade's goods.
  const containerRule = (i: number) => ({
    validator: async (_: unknown, v?: string[]) => {
      if (!inUse(i)) return
      if (!v?.length) throw new Error('Enter the container number')
      for (const [j, l] of all().entries()) {
        const twice = j !== i && (l?.qty ?? 0) > 0 && v.find((c) => l.vehicleNos?.includes(c))
        if (twice) throw new Error(`${twice} is also in ${gradeInfo(l.grade).name}. Remove it from one.`)
      }
    },
  })

  return (
    <Form.List name="lines">
      {(fields) => (
        <Tabs
          type="card"
          activeKey={String(Math.min(active, fields.length - 1))}
          onChange={(k) => onActive(Number(k))}
          items={fields.map((f, i) => {
            const grade = lines[i]?.grade ?? 'A'
            const name = gradeInfo(grade).name
            const part = byGrade.get(grade)
            return {
              key: String(i),
              label: (
                <span style={{ fontWeight: 700 }}>
                  {name}
                  {!part && (
                    <span className="faint" style={{ fontWeight: 500 }}>
                      {' '}
                      · empty
                    </span>
                  )}
                </span>
              ),
              forceRender: true,
              children: (
                <div style={{ paddingTop: 4 }}>
                  <Form.Item name={[f.name, 'grade']} hidden>
                    <Select />
                  </Form.Item>
                  {i > 0 && !part && (
                    <div className="faint" style={{ fontSize: 13, marginBottom: 12 }}>
                      Leave empty if all the goods are {gradeInfo(lines[0]?.grade ?? 'A').name}. To move some here, enter their quantity and containers, then take them off {gradeInfo(lines[0]?.grade ?? 'A').name}.
                    </div>
                  )}
                  <Form.Item label={grade === 'C' ? 'Item' : 'Raw material'} name={[f.name, 'item']} rules={[itemRule(i)]} dependencies={[['lines', i, 'qty']]}>
                    <Select
                      allowClear
                      placeholder={company ? 'Choose' : 'Choose the company first'}
                      disabled={!company}
                      options={(company ? itemsFor('purchase', grade, company) : []).map((m) => ({ value: m.id as string, label: `${m.name} — ${m.description}` }))}
                    />
                  </Form.Item>
                  <Form.Item
                    label={`${name} container or vehicle numbers`}
                    name={[f.name, 'vehicleNos']}
                    tooltip={`The containers on the Bill of Entry that carry the ${name} goods, or the lorries that brought them.`}
                    rules={[containerRule(i)]}
                    dependencies={[['lines', i, 'qty'], ...fields.filter((o) => o.name !== f.name).map((o) => ['lines', o.name, 'vehicleNos'])]}
                  >
                    <VehicleNumbersInput />
                  </Form.Item>
                  <div className="grid grid-2" style={{ columnGap: 16, rowGap: 0 }}>
                    <Form.Item label={`${name} quantity (kg)`} name={[f.name, 'qty']} rules={[qtyRule(i)]}>
                      <InputNumber<number> style={{ width: '100%' }} placeholder={i > 0 ? 'Leave empty if none' : 'e.g. 20,000'} {...qtyInputProps('kg')} />
                    </Form.Item>
                    <Form.Item label={`${name} amount`} tooltip="Quantity × the bill's rate per kg. Worked out for you.">
                      <div className="num strong" style={{ fontSize: 16, padding: '8px 0' }}>
                        {formatINR(part?.assessableValue ?? 0)}
                        <span className="faint" style={{ fontSize: 12.5, fontWeight: 600 }}>
                          {' '}
                          at {formatRateIn(rate, 'kg')}
                        </span>
                      </div>
                    </Form.Item>
                  </div>
                </div>
              ),
            }
          })}
        />
      )}
    </Form.List>
  )
}
