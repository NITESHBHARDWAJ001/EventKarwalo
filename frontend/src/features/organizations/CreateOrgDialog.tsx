import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ORG_TYPES, useCreateOrganization, type OrgType } from './organizations.api';

const selectClass = 'h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

export function CreateOrgDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const navigate = useNavigate();
  const create = useCreateOrganization();
  const [name, setName] = useState('');
  const [type, setType] = useState<OrgType>('COLLEGE');
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return setError('Give your organization a name.');
    create.mutate({ name: name.trim(), type }, {
      onSuccess: (org) => { onOpenChange(false); navigate(`/o/${org.slug}/dashboard`); },
      onError: (err) => setError(err instanceof ApiError ? err.message : 'Could not create the organization.'),
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setError(null); }}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-5" noValidate>
          <DialogHeader>
            <DialogTitle>Create an organization</DialogTitle>
            <DialogDescription>Your college, company, club or NGO. You'll be its admin and can add your team afterwards.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="co-name">Name</Label>
            <Input id="co-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. SIET Engineering College" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="co-type">Type</Label>
            <select id="co-type" className={selectClass} value={type} onChange={(e) => setType(e.target.value as OrgType)}>
              {ORG_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={create.isPending}>{create.isPending ? 'Creating…' : 'Create organization'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
