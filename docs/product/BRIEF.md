# Product brief

**Status:** Proposed. Nothing here is approved until the Owner records it in `docs/governance/DECISIONS.md`.

## Problem
WhatsApp groups recite salawat every day and add up their counts by hand. There are many such groups, and no shared total across them.

## Goal (the Owner's words, lightly edited)
People sign in, recite salawat and count it. Counts add up for their group and globally. Later, the app encourages other recitation, such as Surah Yasin, and families completing a khatm of the Quran together.

## Proposed releases

### 1. Salawat counting
- Sign in.
- Create a group, or join one from an invite link that can be shared on WhatsApp.
- Add to your count: tap counter, or type in a number recited away from the app.
- Correct a mistake.
- See your own total, the group total and the global total, for today and all time.
- Share the group total to WhatsApp as text.
- Works well on a phone.

### 2. Other recitations
- Count Surah Yasin and other items the Owner approves, with group and global totals.

### 3. Family khatm
- A group starts a khatm; members each take one or more of the 30 parts (juz), mark them done, and see what is left.

## Proposed defaults
| Topic | Default |
|---|---|
| Data held about a person | A sign-in identity, a display name, group memberships and counts. Nothing else |
| Who sees a person's count | Only that person. Groups and the public see totals |
| Trust in counts | Self-reported. No leaderboards or rankings |
| Records | Each addition is kept as its own entry, so totals can be corrected and checked |
| Existing group totals | A group admin can enter an opening total, shown as such |
| Age | [TBD: whether children in families get their own accounts] |

## Privacy
Recitation records linked to a person show their religious belief. Under UK GDPR that is special category data (Article 9), so before real users join it needs a lawful basis, explicit consent, a privacy notice, a way to delete an account, and a data protection impact assessment `[verify]`.

## Out of scope for now
Donations, chat, reminders by WhatsApp message, and showing Quran or other religious text in the app.

## Open questions
1. Is this a Mercy Welfare Trust project or separate? This decides who is responsible for users' data.
2. Sign-in method. Default: Google or an emailed link.
3. Can someone count without signing in? Default: no.
4. Languages at launch. Default: English.
5. Who approves religious names and wording? [TBD]
6. Hosting and stack. To be proposed in an ADR.
