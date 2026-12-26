# Product brief

**Status:** Proposed. Nothing here is approved until the Owner records it in `docs/governance/DECISIONS.md`.

## Problem
WhatsApp groups recite salawat every day and add up their counts by hand. There are many such groups, and no shared total across them.

## Goal (the Owner's words, lightly edited)
People sign in, recite salawat and count it. Counts add up for their group and globally. Later, the app encourages other recitation, such as Surah Yasin, and families completing a khatm of the Quran together.

## Proposed releases

### 1. Salawat counting
- Sign in with Google or an emailed link (G-003).
- Create a group, or join one from an invite link that can be shared on WhatsApp.
- Add to your count: tap counter, or type in a number recited away from the app.
- Belong to several groups; anyone can create one (G-006).
- Choose one group for each count, or keep it personal; the last group used is remembered. It is counted once globally (G-007).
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
| Who sees a person's count (G-013) | That person, and the admins of the group it was given to (name and count). Personal counts and other groups stay hidden. Other members and the public see totals only. The join screen says so and the member must agree |
| Trust in counts | Self-reported. No leaderboards or rankings |
| Records | Each addition is kept as its own entry, so totals can be corrected and checked |
| Retention (G-005) | Individual entries for 31 days, then one total a month for each person, group and recitation. Mistakes can be corrected only within the 31 days |
| Existing group totals | A group admin can enter an opening total, shown as such |
| Minimum age (G-009) | 18 or over |
| Account deletion (G-015, G-017) | Removes the person and their records. Group and global totals keep the counts without a name. A group they alone run passes to its longest-standing member; a group with nobody else is deleted |
| Staying signed in (G-016) | Until the person signs out. A browser forgets after 400 days without opening the app |
| Admins | An admin can make another member an admin. When the last member leaves, the group is deleted and its invite link stops working; personal and global totals keep the counts |
| Lifetime total (G-011) | Each person sees their own all-time total |
| Children (G-008) | No accounts for children; a parent adds what they recite to the parent's own count |

## Privacy
Recitation records linked to a person show their religious belief. Under UK GDPR that is special category data (Article 9), so before real users join it needs a lawful basis, explicit consent, a privacy notice, a way to delete an account, and a data protection impact assessment `[verify]`.

## Out of scope for now
Donations, chat, reminders by WhatsApp message, and showing Quran or other religious text in the app.

## Open questions
1. The Owner is personally responsible for users' data for now (G-004). An organisation may take over later.
2. Can someone count without signing in? Default: no.
3. Languages at launch. Default: English.
4. Who approves religious names and wording? [TBD]
5. Hosting and stack. To be proposed in an ADR.
