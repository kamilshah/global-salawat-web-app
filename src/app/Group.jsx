import { useCallback, useState } from 'react';
import { About, EditAbout } from './About.jsx';
import { changeGroup, readGroup } from './api.mjs';
import { Ask, Button, Problem, focusHeading, number, takeAway } from './controls.jsx';
import { dateIn, dayName, monthName, timeIn } from './days.mjs';
import { AGREE_ABOVE, Daily, Draft, Name, useAsk } from './Groups.jsx';
import { HiddenGroup } from './Notices.jsx';
import { Owners, Published } from './PublicGroups.jsx';
import { useFresh } from './useGroups.mjs';

const AGAIN = 'The app couldn’t be reached. Please try again.';
const CLOSED_TO_ALL = 'Nobody can join this group just now.';
const NOT_OWNER = 'You are not an owner any more, so nothing was changed.';
/** A word of the app itself, which must not look like a name. */
const Tag = ({ children }) => <> <span className="tag">{children}</span></>;
const Tags = ({ of }) => <>{of.you && <Tag>you</Tag>}{of.owner ? <Tag>owner</Tag> : of.mayInvite && <Tag>can invite</Tag>}</>;
const ReportLink = ({ id }) => <a className="button" href={`#report.${id}`}>Report a problem</a>;
const SeeGroups = () => <a className="button primary" href="#groups">See your groups</a>;

/**
 * Reads the group for a screen. other: what to show in place of the group while it can't be shown. keep: once shown, a group that can't
 * be read again stays, with stale above it, so that what a person typed there isn't lost.
 */
export function useGroup(person, id, totals, keep = false) {
  const read = useFresh(useCallback(() => readGroup(person.account, id ?? ''), [person.account, id]), totals.read);
  const again = () => { focusHeading(); read.readAgain(); };
  const hidden = read.data?.hidden;
  const kept = keep && !hidden && read.data;
  const stale = kept && read.state === 'failed' ? <div className="note warn" role="alert"><p>This group couldn’t be read again, so what is shown may be out of date. Nothing has been lost.</p><Button onClick={again}>Try again</Button></div> : null;
  const other = hidden ? <HiddenGroup person={person} totals={totals} id={id} /> : kept ? null : read.state === 'loading' ? <p>Loading this group…</p>
    : read.state === 'failed' ? <><p role="alert">This group can’t be loaded. Nothing has been lost.</p><Button onClick={again}>Try again</Button></>
      : !read.data ? <><p role="status">You’re not in this group, or it has gone.</p><SeeGroups /></> : null;
  return { group: read.data, other, stale, refresh: read.refresh };
}

export function Group({ person, totals, id }) {
  const { group, other, refresh } = useGroup(person, id, totals);
  const [leaving, setLeaving] = useState(false);
  const [told, run] = useAsk();
  const leave = () => {
    takeAway(() => setLeaving(false));
    run(async () => {
      const answer = await changeGroup(person.account, 'leave', { group: id }).catch(() => null);
      if (answer?.done) return { done: group.name };
      await refresh(); // it may have been done before, or the group may have gone
      return answer?.code === 'GROUP_NEEDS_OWNER' ? { problem: 'You haven’t left, as the group would have no owner.' } : answer ? {} : { problem: AGAIN };
    });
  };
  if (told.done) return <><p className="note" role="status">You have left <strong><Name>{told.done}</Name></strong>.</p><SeeGroups /></>;
  if (other) return other;
  const limited = group.public && !group.owner; // told of no total, and of nobody but the owners
  return (
    <>
      <p><a className="back" href="#groups">Back to Groups</a></p>
      {told.problem && <Problem>{told.problem}</Problem>}
      <section className="card">
        <h2><Name>{group.name}</Name></h2>
        <About words={group.about} />
        {group.public && <p className="muted">Public group</p>}
        {limited ? <><p>Run by <Owners names={group.members.filter((m) => m.owner).map((m) => m.name)} /></p>{!group.closed && <><Published units={group.shown} /><p className="muted">You can add at most 10,000 a day to this group.</p></>}</> : (
          <>
            <p className="muted">Group total</p>
            <p className="big">{number(group.total)}</p>
            <p className="muted">Contributions to this group only, also of earlier months and of people who have left or deleted their account. What others add shows here once a day.</p>
          </>
        )}
      </section>
      {group.public && group.owner && <p className="note warn">You are an owner, so your display name is shown to everybody signed in.</p>}
      {group.public
        ? <p className="note">Owners see each member’s display name and one total each for the month, without the days. <Daily /> Other members see only the owners’ names and their own contributions.{limited && ' If an owner makes you an owner, your name is shown to everybody signed in. Everybody signed in sees the group’s total, rounded down to 100. You may have counted most of the first one.'} <Draft /></p>
        : <p className="note">Members see each other’s display names and one total each for the month, without the days. <Daily /> They don’t see lifetime totals or other groups. Nothing about one person is public. <Draft /></p>}
      {group.closed ? <p className="note">This group isn’t taking counts just now.</p> : <a className="button primary wide" href={`#count.${id}`}>Count for this group</a>}
      {!limited && (
        <section className="card">
          <h2>Members</h2>
          <p className="muted">What each has added in {monthName(`${group.month}-01`)}, from A to Z. Yours is up to date, the others are updated once a day. What others add on the last day of a month is only in the group’s total.</p>
          <ul className="list">{group.members.map((m) => <li key={m.ref} className="entry"><span><Name>{m.name}</Name><Tags of={m} /></span><strong className="units">{number(m.units)}</strong></li>)}</ul>
        </section>
      )}
      <section className="card">
        <h2>Your contributions this month</h2>
        <p className="muted">{monthName(`${group.month}-01`)}, newest first</p>
        {group.lines.length ? (
          <ul className="list">
            {group.lines.map(({ date, units }) => <li key={date} className="entry"><span>{dayName(date)}</span><strong className="units">{number(units)}</strong></li>)}
          </ul>
        ) : <p>None yet this month.</p>}
      </section>
      {group.onlyOwner && <p className="muted">You are the only owner. Before you can leave, make another member an owner, or delete the group.</p>}
      <div className="row">
        {(group.mayInvite || group.owner) && <a className="button" href={`#${group.owner ? 'manage' : 'invite'}.${id}`}>{group.owner ? 'Manage group' : 'Invite'}</a>}
        <ReportLink id={id} />
        {!group.onlyOwner && <Button className="danger" once onClick={() => setLeaving(true)}>Leave group</Button>}
      </div>
      {leaving && (
        <Ask title={<>Leave <Name>{group.name}</Name>?</>} yes="Leave" no="Stay" onYes={leave} onNo={() => setLeaving(false)}>
          <p>What you counted stays in your own total and in the group’s. You won’t be listed any more, but others may be able to work out your number. {group.closed ? CLOSED_TO_ALL : group.public ? 'You can join again from the list.' : 'To come back you need a new invitation.'}</p>
        </Ask>
      )}
    </>
  );
}

/** Inviting, for all who may, and what only owners can do. */
export function ManageGroup({ person, totals, id }) {
  const { group, other, stale, refresh } = useGroup(person, id, totals, true);
  const [told, run, setTold] = useAsk(person.consented);
  const [asking, setAsking] = useState(null); // { about: 'member' | 'remove' | 'links', member }
  const [link, setLink] = useState(null); // only here, so that it is gone with the screen

  /** One change. words: what to tell once it is done, or a function that makes them from the group as it is by then. */
  const change = (what, body, words) => {
    takeAway(() => setAsking(null));
    return run(async () => {
      const answer = await changeGroup(person.account, what, { group: id, ...body }).catch(() => null);
      if (answer?.done && what === 'delete') return { done: group.name };
      if (answer?.done && ['remove', 'withdraw'].includes(what)) setLink(null);
      const now = await refresh();
      if (answer?.done) return { note: typeof words === 'function' ? words(now) : words };
      if (answer?.code === 'CONSENT_MISSING') return { problem: AGREE_ABOVE };
      if (answer?.code === 'NOT_ALLOWED') return { problem: NOT_OWNER };
      if (answer?.code === 'NOT_FOUND') return { problem: <><Name>{asking.member.name}</Name> has left the group.</> };
      return answer ? {} : { problem: AGAIN };
    });
  };
  if (told.done) return <><p className="note" role="status"><strong><Name>{told.done}</Name></strong> is deleted. What was counted stays in everybody’s own total and in the shared one.</p><SeeGroups /></>;
  if (other) return <>{told.note && <p className="note" role="status">{told.note}</p>}{other}</>; // who took their consent back is out once they hand it over
  const member = asking?.member;
  const name = member && <Name>{member.name}</Name>;
  // Inviting and becoming an owner send null for the other one, which another owner may have changed since. Who is stopped being an owner loses both.
  const set = (owner, mayInvite, words) => () => change('member', { member: member.ref, owner, may_invite: mayInvite }, (now) => <>{name} {typeof words === 'function' ? words(now?.members.find((m) => m.ref === member.ref)) : words}</>);
  return (
    <>
      <p><a className="back" href={`#group.${id}`}>Back to the group</a></p>
      <p><strong><Name>{group.name}</Name></strong></p>
      {stale}
      {told.problem && <Problem>{told.problem}</Problem>}
      <div role="status">{told.note && <p className="note">{told.note}</p>}</div>
      {group.public && !group.owner && <p>Only owners can manage a public group.</p>}
      {group.closed ? (
        <>
          <p>Nobody can join this group just now.</p>
          {!group.public && group.owner && <div className="row"><Button once onClick={() => setAsking({ about: 'links' })}>Withdraw all links</Button></div>}
        </>
      )
        : group.public ? <p>Anyone signed in can join from the list of public groups.</p>
        : group.mayInvite ? <Invite person={person} id={id} link={link} onLink={setLink} refresh={refresh} onWithdraw={group.owner ? () => setAsking({ about: 'links' }) : null} /> : <p>Only owners, and members they allow, can invite.</p>}
      {group.owner && (
        <>
          {!group.closed && <EditAbout person={person} id={id} about={group.about} open={group.public} refresh={refresh} onRefused={() => setTold({ problem: NOT_OWNER })} />}
          <section className="card">
            <h2>Members</h2>
            <ul className="list">
              {group.members.filter((m) => !m.you).map((m) => (
                <li key={m.ref} className="entry"><span><Name>{m.name}</Name><Tags of={m} /></span><Button aria-label={`Options for ${m.name}`} onClick={() => setAsking({ about: 'member', member: m })}>Options</Button></li>
              ))}
            </ul>
            <p className="muted">Owners can’t change or delete anyone’s contributions.</p>
          </section>
          <DeleteGroup onDelete={() => change('delete', { agreed: true })} />
        </>
      )}
      <div className="row"><ReportLink id={id} /></div>
      {asking?.about === 'links' && (
        <Ask title="Withdraw all links?" yes="Withdraw them" no="Keep them" onYes={() => change('withdraw', {}, group.closed ? 'No link works any more.' : 'No link works any more. You can make a new one.')} onNo={() => setAsking(null)}>
          <p>Nobody can join with the links that were given out, by you or anybody else. Members stay in the group.</p>
        </Ask>
      )}
      {asking?.about === 'member' && (
        <Ask key="member" title={name} no="Cancel" onNo={() => setAsking(null)}
          {...(member.owner ? { yes: 'Stop them being an owner', onYes: set(false, false, group.public ? 'is not an owner any more.' : 'is not an owner and can’t invite any more.') } : { yes: 'Make an owner', onYes: set(true, null, 'is an owner now.') })}
          more={{
            ...(!group.public && !member.owner && (member.mayInvite ? { 'Stop them inviting': set(null, false, (m) => (m?.owner ? 'is an owner now, so they can still invite.' : 'can’t invite any more.')) } : !group.closed && { 'Let them invite': set(null, true, 'can invite now.') })),
            'Remove from the group': () => setAsking({ about: 'remove', member }),
          }}>
          <p>An owner can do all that you can: also remove you, stop you being an owner, and delete the group.</p>
          {group.public && !member.owner && <p>If you make them an owner, their display name is shown to everybody signed in.</p>}
          {member.mayInvite && <p>Links they have already given keep working until you withdraw all links.</p>}
        </Ask>
      )}
      {asking?.about === 'remove' && (
        <Ask key="remove" title={<>Remove {name}?</>} yes="Remove" no="Keep them in" onYes={() => change('remove', { member: member.ref }, <>{name} is not in the group any more. {group.closed ? CLOSED_TO_ALL : group.public ? 'They can join again from the list.' : 'All invitation links have ended.'}</>)} onNo={() => setAsking(null)}
          more={group.public ? { 'Remove and block': () => change('remove', { member: member.ref, block: true }, <>{name} is removed and blocked. They can’t join this group again.</>) } : {}}>
          <p>What they counted stays in the group’s total. They won’t be listed any more. {group.closed && `${CLOSED_TO_ALL} `}{group.public ? group.closed ? 'Removed, they can join again only once it is open. Blocked, they can’t at all, and that can’t be undone.' : 'Removed, they can join again from the list. Blocked, they can’t, and that can’t be undone.' : !group.closed && 'All invitation links end, so that they can’t come straight back. A new link would let them in again.'}</p>
        </Ask>
      )}
    </>
  );
}

const DAYS = { 1: '1 day', 7: '7 days', 30: '30 days' };

/** link: { url, until }, the last one made on this screen, or null. */
function Invite({ person, id, link, onLink, refresh, onWithdraw }) {
  const [days, setDays] = useState('7');
  const [copied, setCopied] = useState('');
  const [told, run] = useAsk(person.consented);
  const make = () => run(async () => {
    setCopied('');
    const answer = await changeGroup(person.account, 'invite', { group: id, days: Number(days) }).catch(() => null);
    if (answer?.done && answer.token) { onLink({ url: `${location.origin}/#join.${answer.token}`, until: Date.parse(answer.ends_at) }); return {}; }
    if (answer?.code === 'GROUP_LIMIT') return { problem: 'There are too many working links. Wait until one ends, or an owner can withdraw all of them.' };
    if (answer?.code === 'CONSENT_MISSING') return { problem: AGREE_ABOVE };
    if (!answer) return { problem: AGAIN };
    await refresh();
    return {};
  });
  const copy = () => navigator.clipboard.writeText(link.url).then(() => setCopied('Copied.'));
  return (
    <section className="card">
      <h2>Invitation link</h2>
      <label htmlFor="days">It works for</label>
      <select id="days" value={days} onChange={(event) => setDays(event.target.value)}>{Object.entries(DAYS).map(([n, words]) => <option key={n} value={n}>{words}</option>)}</select>
      <div className="row"><Button className="primary" once onClick={make}>Make an invitation link</Button>{onWithdraw && <Button once onClick={onWithdraw}>Withdraw all links</Button>}</div>
      {told.problem && <p className="error" role="alert">{told.problem}</p>}
      <div role="status">{link && <p>Your link is ready. It works until {dayName(dateIn(person.zone)(link.until))} at {timeIn(person.zone)(link.until)}. It is shown only now.</p>}</div>
      {link && (
        <>
          <p className="link">{link.url}</p>
          <Button once onClick={() => Promise.resolve().then(copy).catch(() => setCopied('The app couldn’t copy it. Select the link and copy it yourself.'))}>Copy link</Button>
          <p role="status">{copied}</p>
        </>
      )}
      <p className="muted">Anyone who has it and signs in can join, until it ends or is withdrawn.</p>
    </section>
  );
}

function DeleteGroup({ onDelete }) {
  const [sure, setSure] = useState(false);
  const [wrong, setWrong] = useState(false);
  return (
    <section className="card">
      <h2>Delete group</h2>
      <p>The group, its total and its list go for everybody. Members keep their own totals, and the shared total doesn’t change.</p>
      <label className="check"><input type="checkbox" checked={sure} onChange={(event) => { setSure(event.target.checked); setWrong(false); }} {...(wrong && { 'aria-invalid': true, 'aria-describedby': 'delete-wrong' })} /><span>I understand that this can’t be undone.</span></label>
      {wrong && <p id="delete-wrong" className="error" role="alert">Tick the box if you want to delete the group.</p>}
      <div className="row"><Button className="danger" once onClick={() => (sure ? onDelete() : setWrong(true))}>Delete group</Button></div>
    </section>
  );
}
