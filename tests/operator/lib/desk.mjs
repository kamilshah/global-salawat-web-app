// An operator with a report to answer, for the tests of the operator's page (#165 part 6). Made-up people only.
import { people } from '../../groups/lib/people.mjs';

export const CODE = 'made-up-operator-code-for-tests';

/** One is the operator. Two owns "Blue Garden" with three in it, who has reported two. */
export async function desk(t, { code = CODE, listed = true } = {}) {
  const operator = { accounts: [], code };
  const logs = [];
  const s = await people(t, 3, { operator, log: (line) => logs.push(line) });
  const [one, two, three] = s.everybody;
  if (listed) operator.accounts.push(one.account);
  const { body: { group } } = await two.post('create', { key: crypto.randomUUID(), name: 'Blue Garden', about: 'Made-up purpose', agreed: true });
  await three.join(await two.link(group));
  const member = (await three.page(group)).members.find((m) => !m.you).member;
  const report = (body = {}) => three.post('report', { group, key: crypto.randomUUID(), subject: 'MEMBER', member, reason: 'ABUSE', words: 'Secret made-up words', ...body });
  await report();
  const ask = (p, method, name, body, headers = {}) => p.ask(`${method} /v1/operator/${name}`, { headers: { 'x-account': p.account, ...headers }, body });
  const enter = (p = one, given = CODE) => ask(p, 'POST', 'enter', { code: given });
  const read = async () => (await ask(one, 'GET', 'reports')).body.reports;
  const deal = (id, why = 'Made-up reason') => ask(one, 'POST', 'deal', { report: id, why });
  const about = async ({ member: who = '', group: which = '', why = 'Made-up reason', report: id } = {}) => ({ report: id ?? (await read())[0].report, member: who, group: which, why });
  const act = async (kind, more) => ask(one, 'POST', 'act', { kind, ...await about(more) });
  const deleteGroup = async (more) => ask(one, 'POST', 'delete-group', await about(more));
  const lift = (measure, why = 'Made-up change of mind') => ask(one, 'POST', 'lift', { measure, why });
  return { ...s, logs, operator, one, two, three, group, member, report, ask, enter, read, deal, act, lift, deleteGroup };
}
