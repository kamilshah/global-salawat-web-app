import { useCallback, useEffect, useState } from 'react';
import { UNREADABLE, inWords } from './Account.jsx';
import { changeGroup, readGroups } from './api.mjs';
import { Ask, Button, focusHeading } from './controls.jsx';
import { Name } from './Groups.jsx';
import { useFresh } from './useGroups.mjs';

/** onDelete(): asks for it, and shows how it ended. If the account is still there, it gives why. */
export function DeleteAccount({ person, totals, device, corrections, onDelete }) {
  const [sure, setSure] = useState(false);
  const [wrong, setWrong] = useState('');
  const [busy, setBusy] = useState(false);
  const offline = device.stopped === 'offline';
  const held = device.notSaved || corrections.notSaved ? [UNREADABLE] : device.view && corrections.items ? inWords(device.view, corrections.items) : [];
  const groups = useFresh(useCallback(() => readGroups(person.account), [person.account]), totals.read);
  const owned = groups.data?.filter((g) => g.onlyOwner) ?? []; // not known: the server refuses it too
  const [asking, setAsking] = useState(null); // the group that is asked about
  const [kept, setKept] = useState(''); // why a group is still there
  /** A group goes first, as the account can't while it would leave one without an owner. */
  const deleteGroup = async (group) => {
    setKept('');
    const answer = await changeGroup(person.account, 'delete', { group: group.id, agreed: true }).catch(() => null);
    setAsking(null);
    if (!answer?.done) setKept('The group has not been deleted, as far as the app can tell. Please try again.');
    totals.read(); // it tells whether the person is signed out
    groups.readAgain();
    focusHeading();
  };
  const go = async () => {
    if (!sure) return setWrong('Tick the box if you want to delete your account.');
    setBusy(true);
    setWrong('');
    const why = await onDelete();
    setBusy(false);
    if (why) groups.readAgain();
    return setWrong(why);
  };
  return (
    <>
      <p><a className="back" href="#account">Back to Account</a></p>
      <p>This permanently removes your account, your history and your lifetime total. It can’t be undone.</p>
      <p>What you have counted stays in the total of everybody, without your account.</p>
      {held.length > 0 && <div className="note warn"><strong>On this device, and lost if you delete your account:</strong><ul>{held.map((words) => <li key={words}>{words}</li>)}</ul></div>}
      {owned.length > 0 && (
        <div className="note warn">
          <strong>You are the only owner of {owned.length > 1 ? 'these groups' : 'a group'}:</strong>
          <ul>{owned.map((g) => <li key={g.id}><a href={`#manage.${g.id}`}><Name>{g.name}</Name></a> <Button className="danger" once onClick={() => setAsking(g)}>Delete the group <Name>{g.name}</Name></Button></li>)}</ul>
          <p>Before you can delete your account, make another member an owner, or delete the group.</p>
          {kept && <p className="error" role="alert">{kept}</p>}
        </div>
      )}
      {asking && (
        <Ask key={asking.id} title={<>Delete <Name>{asking.name}</Name>?</>} yes="Delete group" no="Keep it" onYes={() => deleteGroup(asking)} onNo={() => setAsking(null)}>
          <p>The group, its total and its list go for everybody. Members keep their own totals, and the shared total doesn’t change. This can’t be undone.</p>
        </Ask>
      )}
      <label className="check"><input type="checkbox" checked={sure} onChange={(event) => setSure(event.target.checked)} {...(wrong && !sure && { 'aria-invalid': true, 'aria-describedby': 'delete-wrong' })} /><span>I understand that this can’t be undone.</span></label>
      {wrong && <p id="delete-wrong" className="error" role="alert">{wrong}</p>}
      <div className="row"><Button className="danger wide" off={busy || offline || owned.length > 0} once onClick={go}>Delete my account</Button></div>
      {busy && <p role="status">Deleting your account…</p>}
      {offline && <p>You need to be online to delete your account.</p>}
    </>
  );
}

/** Instead of every other screen, once the server has said that the account is being deleted or is gone. */
export function Ended({ deleted, cleared, onCheck, onLeave }) {
  const title = deleted ? 'Account deleted' : 'Deletion in progress';
  useEffect(() => { document.title = `${title} · Global Salawat`; focusHeading(); }, [title]);
  return (
    <main>
      <h1 tabIndex={-1}>{title}</h1>
      {deleted ? (
        <>
          <p>Your account, your history and your lifetime total are gone. What you had counted stays in the total of everybody, without your account.</p>
          <p>{cleared ? 'This device keeps nothing of it. Copies in backups expire later.' : 'This device couldn’t remove what it still had of it. It tries again when you next open the app.'}</p>
          <Button onClick={onLeave}>Back to the start</Button>
        </>
      ) : (
        <>
          <p>Your account is being deleted, and you are signed out. This is not finished yet, but you don’t have to wait for it.</p>
          <p>What is on this device stays here until it is finished. It can’t be submitted any more.</p>
          <div className="row"><Button onClick={onCheck}>Check again</Button><a className="button" href="/v1/sign-in">Use another account</a></div>
        </>
      )}
    </main>
  );
}
