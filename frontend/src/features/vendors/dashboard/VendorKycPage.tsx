import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, CircleDashed, FileText, Lock, ShieldCheck, Trash2, TriangleAlert, Upload } from 'lucide-react';
import { ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { ApiError } from '@/api/client';
import { apiMessage } from '../vendor-ui';
import {
  DOC_HINT, DOC_LABEL, ENTITY_OPTIONS, KYC_STATUS, MAX_DOC_BYTES, openKycDocument, useMyKyc, useRemoveKycDoc, useSaveKyc, useSubmitKyc, useUploadKycDoc,
  type KycDocKind, type KycEntity, type KycInput,
} from '../kyc.api';
import { useSavedFlash } from './vendor-dashboard-ui';

interface Form { entityType: KycEntity | ''; legalName: string; pan: string; gstin: string; addressLine: string; city: string; state: string; pinCode: string; contactName: string; contactPhone: string; contactEmail: string }
const EMPTY: Form = { entityType: '', legalName: '', pan: '', gstin: '', addressLine: '', city: '', state: '', pinCode: '', contactName: '', contactPhone: '', contactEmail: '' };

const size = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function StepHead({ n, title, done, children }: { n: number; title: string; done: boolean; children?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className={cn('mt-0.5 grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold', done ? 'bg-success text-white' : 'bg-muted text-muted-foreground')} aria-hidden>{done ? <Check className="size-4" /> : n}</span>
      <div><h2 className="font-semibold">{title}</h2>{children && <p className="mt-0.5 text-sm text-muted-foreground">{children}</p>}</div>
    </div>
  );
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label>{children}{hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}{error && <p role="alert" className="text-xs text-destructive">{error}</p>}</div>;
}

function DocRow({ kind, doc, editable, onUpload, onRemove, busy }: {
  kind: KycDocKind; doc: { id: string; fileName: string; sizeBytes: number } | undefined; editable: boolean; busy: boolean; onUpload: (kind: KycDocKind, file: File) => void; onRemove: (id: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [opening, setOpening] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <li className="rounded-lg border p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <p className="flex items-center gap-2 text-sm font-medium">{doc ? <Check className="size-4 text-success" aria-hidden /> : <CircleDashed className="size-4 text-muted-foreground" aria-hidden />}{DOC_LABEL[kind]}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{DOC_HINT[kind]}</p>
          {doc && <p className="mt-1.5 flex items-center gap-1.5 text-xs"><FileText className="size-3.5 shrink-0" /><span className="truncate">{doc.fileName}</span><span className="text-muted-foreground">· {size(doc.sizeBytes)}</span></p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {doc && <Button type="button" size="sm" variant="outline" disabled={opening} onClick={async () => { setOpening(true); setErr(null); try { await openKycDocument(`/vendors/me/kyc/documents/${doc.id}`); } catch (e) { setErr(apiMessage(e)); } finally { setOpening(false); } }}>View</Button>}
          {editable && <>
            <input ref={input} type="file" hidden accept="image/jpeg,image/png,application/pdf" aria-label={`Choose a file for ${DOC_LABEL[kind]}`}
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; if (f.size > MAX_DOC_BYTES) { setErr('The file is too large. The limit is 3 MB.'); return; } setErr(null); onUpload(kind, f); }} />
            <Button type="button" size="sm" variant={doc ? 'ghost' : 'default'} disabled={busy} onClick={() => input.current?.click()}><Upload />{doc ? 'Replace' : 'Upload'}</Button>
            {doc && <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${DOC_LABEL[kind]}`} disabled={busy} onClick={() => onRemove(doc.id)}><Trash2 /></Button>}
          </>}
        </div>
      </div>
      {err && <p role="alert" className="mt-2 text-xs text-destructive">{err}</p>}
    </li>
  );
}

export function VendorKycPage() {
  const q = useMyKyc();
  const save = useSaveKyc(); const submit = useSubmitKyc(); const upload = useUploadKycDoc(); const remove = useRemoveKycDoc();
  const [f, setF] = useState<Form>(EMPTY);
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, flash] = useSavedFlash();
  const k = q.data?.kyc ?? null;
  const loadedKey = q.data ? `${q.data.status}:${k?.reviewedAt ?? ''}:${k?.submittedAt ?? ''}` : '';

  useEffect(() => {
    if (!q.data) return;
    setF(k ? { entityType: k.entityType ?? '', legalName: k.legalName ?? '', pan: '', gstin: k.gstin ?? '', addressLine: k.addressLine ?? '', city: k.city ?? '', state: k.state ?? '', pinCode: k.pinCode ?? '', contactName: k.contactName ?? '', contactPhone: k.contactPhone ?? '', contactEmail: k.contactEmail ?? '' } : EMPTY);
  }, [loadedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (q.isPending) return <Skeleton className="h-64 max-w-3xl rounded-xl" />;
  if (q.isError || !q.data) return <ErrorState message="We couldn't load your verification." onRetry={() => void q.refetch()} />;
  const v = q.data;
  const editable = v.editable;
  const set = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setF((p) => ({ ...p, [key]: e.target.value }));
  const status = KYC_STATUS[v.status];
  const detailsMissing = v.missing.filter((m) => !m.startsWith('Upload') && !m.includes('UPI or bank'));
  const docsMissing = v.missing.filter((m) => m.startsWith('Upload'));
  const payoutMissing = v.missing.some((m) => m.includes('UPI or bank'));
  const docFor = (kind: KycDocKind) => k?.documents.find((d) => d.kind === kind);

  const body = (): KycInput => ({
    entityType: f.entityType || null, legalName: f.legalName.trim() || null, ...(f.pan.trim() ? { pan: f.pan.trim().toUpperCase() } : {}), gstin: f.gstin.trim().toUpperCase() || null,
    addressLine: f.addressLine.trim() || null, city: f.city.trim() || null, state: f.state.trim() || null, pinCode: f.pinCode.trim() || null,
    contactName: f.contactName.trim() || null, contactPhone: f.contactPhone.trim() || null, contactEmail: f.contactEmail.trim() || null,
  });
  const fail = (e: unknown) => {
    if (e instanceof ApiError && e.details) setIssues(Object.fromEntries(Object.entries(e.details).map(([key, val]) => [key, Array.isArray(val) ? val[0]! : val])));
    setError(apiMessage(e, 'Could not save.'));
  };
  const saveDetails = async () => { setError(null); setIssues({}); try { await save.mutateAsync(body()); setF((p) => ({ ...p, pan: '' })); flash(); return true; } catch (e) { fail(e); return false; } };
  const send = async () => { if (editable && !(await saveDetails())) return; try { await submit.mutateAsync(); setError(null); } catch (e) { fail(e); } };
  const onUpload = (kind: KycDocKind, file: File) => { setError(null); upload.mutate({ kind, file }, { onError: (e) => setError(apiMessage(e, 'Could not upload that file.')) }); };

  return (
    <div className="max-w-3xl">
      <h1 className="text-3xl font-semibold">Verification</h1>
      <p className="mt-1 text-sm text-muted-foreground">Tell us who is behind your business. You need to be verified to send quotations and to receive payouts. An admin reviews it, usually within a day or two.</p>

      <div className={cn('mt-6 flex flex-wrap items-start gap-3 rounded-xl border p-4', v.status === 'APPROVED' ? 'border-success/40 bg-success/8' : v.status === 'REJECTED' || v.status === 'CHANGES_REQUESTED' ? 'border-warning/40 bg-warning/8' : 'bg-card')}>
        <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', status.cls)}>{status.label}</span>
        <div className="min-w-0 flex-1 basis-60 text-sm">
          {v.status === 'APPROVED' && <p className="flex items-center gap-2"><ShieldCheck className="size-4 text-success" />You are verified. You can send quotations and receive payouts.</p>}
          {v.status === 'SUBMITTED' && <p>Your details are with the Event Karwalo team. You will be notified when they decide. You cannot edit while it is being reviewed.</p>}
          {(v.status === 'CHANGES_REQUESTED' || v.status === 'REJECTED') && <><p className="font-medium">{v.status === 'REJECTED' ? 'Your verification was not approved.' : 'The reviewer asked for changes.'}</p>{k?.reviewNote && <p className="mt-1 whitespace-pre-line">{k.reviewNote}</p>}<p className="mt-1 text-muted-foreground">Fix this below and submit again.</p></>}
          {(v.status === 'NOT_STARTED' || v.status === 'DRAFT') && <p>{v.required ? 'Complete the three steps below, then send it for review.' : 'The platform does not require verification at the moment, but you can still complete it.'}</p>}
        </div>
      </div>

      <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground"><Lock className="size-3.5" />Your PAN and documents are stored encrypted and are only seen by you and the Event Karwalo team. They are never shown to customers.</p>

      {/* ------------------------------------------------ 1 details */}
      <section className="mt-6 rounded-xl border bg-card p-5 shadow-sm">
        <StepHead n={1} title="Business details" done={detailsMissing.length === 0 && v.status !== 'NOT_STARTED'}>Use the names and numbers exactly as they appear on your documents.</StepHead>
        <fieldset disabled={!editable} className="mt-4 space-y-5">
          <div>
            <p id="kyc-entity" className="mb-1.5 text-sm font-medium">What kind of business is it?</p>
            <div role="radiogroup" aria-labelledby="kyc-entity" className="grid gap-2 sm:grid-cols-2">
              {ENTITY_OPTIONS.map((o) => (
                <label key={o.id} className={cn('cursor-pointer rounded-lg border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:disabled]:cursor-default', f.entityType === o.id && 'border-primary')}>
                  <input type="radio" name="kyc-entity" className="sr-only" checked={f.entityType === o.id} onChange={() => setF((p) => ({ ...p, entityType: o.id }))} />
                  <span className="block font-medium">{o.label}</span><span className="block text-xs text-muted-foreground">{o.hint}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="kyc-legal" label="Legal name" hint="The name on the PAN card or registration." error={issues.legalName}><Input id="kyc-legal" maxLength={120} value={f.legalName} onChange={set('legalName')} /></Field>
            <Field id="kyc-pan" label="PAN" hint={k?.panHint ? `Saved as ${k.panHint}. Type a new one only to replace it.` : 'Ten characters, like ABCDE1234F.'} error={issues.pan}>
              <Input id="kyc-pan" maxLength={10} autoComplete="off" spellCheck={false} className="uppercase" value={f.pan} placeholder={k?.panHint ?? ''} onChange={set('pan')} /></Field>
            <Field id="kyc-gst" label="GSTIN (optional)" hint="Only if you are registered for GST. We then ask for the certificate." error={issues.gstin}><Input id="kyc-gst" maxLength={15} autoComplete="off" spellCheck={false} className="uppercase" value={f.gstin} onChange={set('gstin')} /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><Field id="kyc-addr" label="Registered address" error={issues.addressLine}><Input id="kyc-addr" maxLength={200} value={f.addressLine} onChange={set('addressLine')} placeholder="House or shop number, street, area" /></Field></div>
            <Field id="kyc-city" label="City" error={issues.city}><Input id="kyc-city" maxLength={60} value={f.city} onChange={set('city')} /></Field>
            <Field id="kyc-state" label="State" error={issues.state}><Input id="kyc-state" maxLength={60} value={f.state} onChange={set('state')} /></Field>
            <Field id="kyc-pin" label="Pin code" error={issues.pinCode}><Input id="kyc-pin" inputMode="numeric" maxLength={6} value={f.pinCode} onChange={(e) => setF((p) => ({ ...p, pinCode: e.target.value.replace(/\D/g, '') }))} /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="kyc-cname" label="Contact person" error={issues.contactName}><Input id="kyc-cname" maxLength={80} value={f.contactName} onChange={set('contactName')} /></Field>
            <Field id="kyc-cphone" label="Mobile number" hint="Only for the Event Karwalo team." error={issues.contactPhone}><Input id="kyc-cphone" inputMode="tel" maxLength={10} value={f.contactPhone} onChange={(e) => setF((p) => ({ ...p, contactPhone: e.target.value.replace(/\D/g, '') }))} /></Field>
            <Field id="kyc-cmail" label="Email" error={issues.contactEmail}><Input id="kyc-cmail" type="email" maxLength={120} value={f.contactEmail} onChange={set('contactEmail')} /></Field>
          </div>
        </fieldset>
        {editable && <div className="mt-5 flex items-center gap-3"><Button type="button" disabled={save.isPending} onClick={() => void saveDetails()}>{save.isPending ? 'Saving…' : 'Save details'}</Button>{saved && <span role="status" className="text-sm text-success">Saved</span>}</div>}
      </section>

      {/* ------------------------------------------------ 2 documents */}
      <section className="mt-5 rounded-xl border bg-card p-5 shadow-sm">
        <StepHead n={2} title="Documents" done={Boolean(k) && docsMissing.length === 0 && v.requiredDocs.length > 0}>JPG, PNG or PDF, up to 3 MB each. Make sure the text is sharp and nothing is cut off.</StepHead>
        {!k?.entityType ? <p className="mt-4 text-sm text-muted-foreground">Choose your type of business and save the details first. We then show exactly which documents you need.</p> : (
          <ul className="mt-4 space-y-3">
            {v.requiredDocs.map((kind) => <DocRow key={kind} kind={kind} doc={docFor(kind)} editable={editable} busy={upload.isPending || remove.isPending} onUpload={onUpload} onRemove={(id) => remove.mutate(id, { onError: (e) => setError(apiMessage(e)) })} />)}
          </ul>
        )}
        {upload.isPending && <p role="status" className="mt-3 text-sm text-muted-foreground">Uploading…</p>}
      </section>

      {/* ------------------------------------------------ 3 payout */}
      <section className="mt-5 rounded-xl border bg-card p-5 shadow-sm">
        <StepHead n={3} title="Where we send your money" done={!payoutMissing}>Add your UPI id or bank account so we can pay you after each job.</StepHead>
        {payoutMissing && <Button className="mt-4" size="sm" variant="outline" render={<Link to="/vendor/earnings" />} nativeButton={false}>Add payout details</Button>}
      </section>

      {/* ------------------------------------------------ review */}
      {(v.status === 'NOT_STARTED' || v.status === 'DRAFT' || v.status === 'CHANGES_REQUESTED' || v.status === 'REJECTED') && (
        <section className="mt-5 rounded-xl border bg-card p-5 shadow-sm">
          <StepHead n={4} title="Send for review" done={false} />
          {v.missing.length > 0
            ? <div className="mt-3"><p className="flex items-center gap-2 text-sm font-medium"><TriangleAlert className="size-4 text-warning" />Still to do:</p><ul className="mt-1.5 list-disc space-y-0.5 pl-9 text-sm text-muted-foreground">{v.missing.map((m) => <li key={m}>{m}</li>)}</ul></div>
            : <p className="mt-3 text-sm text-muted-foreground">Everything is filled in. Check it once more, then send it. You cannot edit it while it is being reviewed.</p>}
          {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
          <Button className="mt-4" disabled={submit.isPending || save.isPending} onClick={() => void send()}>{submit.isPending ? 'Sending…' : 'Send for review'}</Button>
        </section>
      )}
      {error && v.status !== 'NOT_STARTED' && v.status !== 'DRAFT' && v.status !== 'CHANGES_REQUESTED' && v.status !== 'REJECTED' && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    </div>
  );
}
