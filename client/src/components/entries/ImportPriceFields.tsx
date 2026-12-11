import { DatePicker, Form, Input, InputNumber, Select } from 'antd'
import dayjs from 'dayjs'
import { CURRENCIES, type ImportValues } from '../../utils/importPrice'

const row = { columnGap: 16, rowGap: 0 }

/** The Bill of Entry's own details, shared by every grade on it: currency, exchange rate, MAWB and Bill of Entry. */
export function ImportBillFields({ rateFromBill }: { rateFromBill?: boolean }) {
  const form = Form.useFormInstance<ImportValues>()
  const currency: string | undefined = Form.useWatch('currency', form)

  return (
    <>
      <div className="grid grid-2" style={row}>
        <Form.Item label="Currency on the bill" name="currency" rules={[{ required: true, message: 'Choose the currency' }]}>
          <Select showSearch options={CURRENCIES.map((c) => ({ value: c, label: c }))} placeholder="e.g. USD" />
        </Form.Item>
        <Form.Item
          label={`Exchange rate (₹ for 1 ${currency ?? 'unit'})`}
          name="fxRate"
          tooltip="The rate printed on the Bill of Entry, e.g. 1 USD = 94.1 INR. Kept for the record only."
          extra={rateFromBill ? 'From the Bill of Entry.' : undefined}
        >
          <InputNumber<number> style={{ width: '100%' }} min={0} step={0.01} precision={4} prefix="₹" placeholder="e.g. 94.10" />
        </Form.Item>
      </div>
      <div className="grid grid-2" style={row}>
        <Form.Item label="MAWB number" name="mawbNo" tooltip='"MAWB NO" under manifest details on the Bill of Entry.' rules={[{ required: true, whitespace: true, max: 30, message: 'Enter the MAWB number' }]}>
          <Input placeholder="e.g. 279182145" />
        </Form.Item>
        <Form.Item label="Bill of Entry number" name="beNo" rules={[{ required: true, whitespace: true, max: 30, message: 'Enter the Bill of Entry number' }]}>
          <Input placeholder="e.g. 5189281" />
        </Form.Item>
      </div>
      <div className="grid grid-2" style={row}>
        <Form.Item label="Bill of Entry date" name="beDate">
          <DatePicker format="DD MMM YYYY" style={{ width: '100%' }} disabledDate={(d) => d.isAfter(dayjs(), 'day')} />
        </Form.Item>
      </div>
    </>
  )
}

/** The bill's money as printed on the Bill of Entry: invoice amount, total assessable value and duty. */
export function ImportAmountFields() {
  const form = Form.useFormInstance<ImportValues>()
  const currency: string | undefined = Form.useWatch('currency', form)

  return (
    <>
      <div className="grid grid-2" style={row}>
        <Form.Item
          label={`Invoice amount in ${currency ?? 'the currency'}`}
          name="foreignAmount"
          tooltip={`"INV. AMT" on the Bill of Entry, in the supplier's currency.`}
          rules={[{ required: true, type: 'number', min: 0.01, message: 'Enter the invoice amount' }]}
        >
          <InputNumber<number> style={{ width: '100%' }} min={0} step={1} precision={2} prefix={currency} placeholder="e.g. 8,729.70" />
        </Form.Item>
        <Form.Item
          label="Total assessable value"
          name="assessableValue"
          tooltip='"TOT.ASS VAL" on the Bill of Entry, in rupees. This is the purchase cost. Rate per kg = this ÷ weight.'
          rules={[{ required: true, type: 'number', min: 0.01, message: 'Enter the total assessable value' }]}
        >
          <InputNumber<number> style={{ width: '100%' }} min={0} step={1} precision={2} prefix="₹" placeholder="e.g. 8,30,706" />
        </Form.Item>
      </div>
      <div className="grid grid-2" style={row}>
        <Form.Item label="Customs duty paid" name="customsDuty" tooltip="Total duty on the Bill of Entry, in rupees. Kept apart; it is not added to the purchase cost.">
          <InputNumber<number> style={{ width: '100%' }} min={0} step={1} precision={2} prefix="₹" placeholder="e.g. 1,37,482" />
        </Form.Item>
      </div>
    </>
  )
}

/** An import's figures from its Bill of Entry, for a single grade. */
export default function ImportPriceFields({ rateFromBill }: { rateFromBill?: boolean }) {
  return (
    <>
      <ImportBillFields rateFromBill={rateFromBill} />
      <ImportAmountFields />
    </>
  )
}
