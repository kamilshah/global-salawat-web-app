import { useState, type FormEvent } from 'react';
import { api, format, type Group, type Member } from './api.ts';
import { inviteUrl, shareUrl } from './share.ts';

const CONSENT = 'I agree that this group\'s admins can see my name and how much I add to this group.';

export function Consent({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return <label className="consent"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {CONSENT}</label>;
}

export function NewGroup({ onDone }: { onDone: (id: string) => void }) {
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  async function create(event: FormEvent) {
    event.preventDefault();
    try {
      const { id } = await api<{ id: string }>('/api/groups', 'POST', { name, consent });
      setName('');
      setConsent(false);
      onDone(id);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <details>
      <summary>Create a group</summary>
      <form onSubmit={create}>
        <label>Group name<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
        <Consent checked={consent} onChange={setConsent} />
        <button type="submit" disabled={!name.trim() || !consent}>Create</button>
        <p role="alert">{error}</p>
      </form>
    </details>
  );
}

export function GroupCard({ group, onChange }: { group: Group; onChange: () => void }) {
  const [members, setMembers] = useState<Member[] | null>(null);
  const [error, setError] = useState('');

  async function run(action: () => Promise<unknown>) {
    setError('');
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const loadMembers = () => run(async () => setMembers(await api<Member[]>(`/api/groups/${group.id}/members`)));
  const remove = (who: string, question: string) => run(async () => {
    if (!confirm(question)) return;
    await api(`/api/groups/${group.id}/members/${who}`, 'DELETE');
    if (who !== 'me') await loadMembers();
    onChange();
  });

  return (
    <section>
      <h2>{group.name}</h2>
      <p>Group total: {format(group.total)}</p>
      <a className="button" href={shareUrl(group.total)} target="_blank" rel="noreferrer">Share our total on WhatsApp</a>
      {group.invite && <>
        <a className="button" href={inviteUrl(group.name, location.origin, group.invite)} target="_blank" rel="noreferrer">Invite people on WhatsApp</a>
        <button onClick={() => (members ? setMembers(null) : loadMembers())}>{members ? 'Hide members' : 'Members'}</button>
        {members && <>
          <ul>
            {members.map((m) => (
              <li key={m.userId}>
                <strong>{m.name}</strong>{m.role === 'admin' ? ' (admin)' : ''}: {format(m.total)}
                <br />{m.lastDay ? `Last added ${m.lastDay}` : 'Nothing in the last month'}
                {m.role !== 'admin' && <>
                  <button onClick={() => run(async () => {
                    if (!confirm(`Make ${m.name} an admin of ${group.name}? They will see each member's name and count, and can remove members.`)) return;
                    await api(`/api/groups/${group.id}/members/${m.userId}/admin`, 'POST');
                    await loadMembers();
                  })}>Make admin</button>
                  <button onClick={() => remove(m.userId, `Remove ${m.name} from ${group.name}?`)}>Remove</button>
                </>}
              </li>
            ))}
          </ul>
          <button onClick={() => run(async () => {
            if (!confirm('Make a new invite link? The old one will stop working.')) return;
            await api(`/api/groups/${group.id}/invite`, 'POST');
            onChange();
          })}>Reset invite link</button>
        </>}
      </>}
      <button onClick={() => remove('me', `Leave ${group.name}? If you are the only member, the group will be deleted.`)}>Leave group</button>
      <p role="alert">{error}</p>
    </section>
  );
}
