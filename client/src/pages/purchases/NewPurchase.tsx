import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from 'antd'
import { ArrowLeftOutlined } from '@ant-design/icons'
import { PageHeader } from '../../components/ui'
import DocumentIntake, { type IntakeStep } from '../../components/DocumentIntake'
import ManualTradeForm from '../../components/entries/ManualTradeForm'
import SavedEntry from '../../components/entries/SavedEntry'
import { useCreateEntry, useCreatePurchaseLines } from '../../hooks/queries/entries'
import { useAccess } from '../../hooks/useAccess'
import type { EntryDraft, EntryDraftLine } from '../../types/documents'
import type { EntryDetail, PurchaseBody } from '../../types/entries'

/** The API body for one purchase: the bill's details with one grade's goods. */
const body = (d: EntryDraft, l: EntryDraftLine = d): PurchaseBody => ({
  entry_date: d.date,
  supplier_id: d.partyId,
  grade: l.grade,
  material: l.item,
  qty: l.qty,
  // An import's ₹ rate is worked out on the server from its assessable value.
  rate: l.imported ? null : l.rate,
  invoice_no: d.invoiceNo,
  document_id: d.documentId,
  bill_company_gstin: d.billCompanyGstin,
  bill_party_gstin: l.imported ? null : d.billPartyGstin,
  debit_note_ids: d.debitNoteIds ?? [],
  vehicle_nos: l.vehicleNos ?? [],
  ...(l.imported && { origin: 'import' as const, ...l.imported }),
})

export default function NewPurchase() {
  const navigate = useNavigate()
  const [step, setStep] = useState<IntakeStep>('choose')
  const create = useCreateEntry('purchase')
  const createLines = useCreatePurchaseLines()
  // Other grades saved with the same bill, shown on the saved screen.
  const [also, setAlso] = useState<EntryDetail[]>([])
  const access = useAccess()

  return (
    <div className="page">
      {step !== 'done' && (
        <PageHeader
          eyebrow="Purchases"
          title={step === 'review' ? 'Check the bill details' : 'Record a purchase'}
          subtitle={
            step === 'review'
              ? 'Compare each value with the bill on the left. Values we are unsure of are marked in amber.'
              : 'Add a raw-material purchase. It goes to the Manager for approval. Stock changes when the Manager approves.'
          }
          extra={
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/purchases')}>
              Back to purchases
            </Button>
          }
        />
      )}
      <DocumentIntake
        // A fresh form whenever the header's company changes.
        key={access.active ?? 0}
        kind="purchase"
        onStepChange={setStep}
        onDiscard={() => navigate('/purchases')}
        save={async (d) => {
          if (!d.extraLines?.length) {
            setAlso([])
            return create.mutateAsync({ companyId: d.companyId, body: body(d) })
          }
          const [first, ...rest] = await createLines.mutateAsync({ companyId: d.companyId, lines: [body(d), ...d.extraLines.map((l) => body(d, l))] })
          setAlso(rest)
          return first
        }}
        renderManual={(onSaved, back, saving) => <ManualTradeForm kind="purchase" saving={saving} onSaved={onSaved} back={back} />}
        renderDone={(entry, again) => <SavedEntry entry={entry} also={also} again={again} />}
      />
    </div>
  )
}
