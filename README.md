# Ghormu

The website of Ghormu, a hill village in Nepal: [ghormu.com](https://ghormu.com). It tells the village's story in its own words, in Nepali first and English, and keeps its news, photographs and records in one place for the people who live there and for those who have moved far away.

## What the site does

- **Public site in two languages.** Every page lives at `/ne/…` and `/en/…`. Bare `/` sends a visitor to the language they last chose, or to Nepali. Dates on Nepali pages are in Bikram Sambat.
- **About, Explore, Community, Updates and Contact.** The village's story, culture, history and digital archive; tourism, a travel guide with live weather, a photo gallery and a 3D map; the clans and an events calendar; news, notices and development projects; contact, feedback and emergency numbers.
- **Support page** for people who want to help, with the village's projects, their budgets and progress.
- **An admin at `/admin`** where staff publish news, events, projects, archive items and map places, and read the messages sent through the forms. A publish rebuilds the affected pages at once.
- **Built for the hills.** Pages a visitor has opened keep working on a weak or missing signal, and the site can be installed on a phone's home screen. Every page meets WCAG 2.1 AA, checked by a test.
- **Community portal at `/portal`.** Assigned administrators register families and branches, record ceremonies and contributions, and print a handover after deducting the collective gift cost. Nepali is the default language. An open ceremony can be downloaded for offline contribution entry.

Photographs are used with their owners' permission and credited wherever they appear.

## Ghormu Today

Open `/ne/today` or `/en/today`. In `/django-admin/`, staff with Village update permissions can add one report per topic and edit that entry for subsequent checks. Enter the actual confirmation time in Nepal, a short Nepali note, optional English translation and validity of 1–24 hours (default 6). Include the route, direction and confirmed departure in transport notes. Use only public information. Tick Published to share, or clear it to withdraw a report.

The homepage and travel guide show road and transport reports. The full page adds water, electricity, mobile signal and the weather forecast. Visible pages refresh every two minutes. When offline, the site withholds live reports until it reconnects.

### Phase 3 — Following updates and reporting issues

On Ghormu Today, choose **Follow village updates** and select topics. New published reports are flagged until read or expired. Preferences and read status stay in this browser. Alerts appear on this page while it is open or when you return. They do not use background push, email or SMS.

Select **Report an issue or check its status** and sign in. Send a current observation with a landmark and brief description. Leave out personal details. For immediate danger, call the appropriate emergency contact directly. The page shows your 50 most recent submissions and their review status.

For offline use, choose **Enable offline reporting** on a private phone while connected. Bookmark `/recorder/issues.html` and test reopening it without data. A separate passphrase encrypts your reports and pending uploads. Open and unlock this page with the original account to sync on reconnection. Closing the page pauses uploads. Keep your passphrase and browser data until all reports have synced. Remove the saved copy before sharing the device.

Deploy migration `public_content.0010_village_issue`. Give trusted staff view and change access to Village issues in Django admin. Check the observation time and confirm the situation independently. Select pending reports to verify or dismiss them. Mark verified reports resolved when appropriate. Review updates are private. To alert residents, publish a separate summary in Village updates without identifying the reporter.

### Phase 3.4 — Optional Web Push

Sign in, open **Ghormu Today → Follow village updates**, select topics and choose **Enable notifications**. Grant permission on the device. Use **Update notification topics** to apply subsequent changes to background delivery. Choose **Turn off notifications** before handing the device to someone else. Signing out alone leaves public notifications enabled. In-page preferences remain independent.

Deploy the code and migration `public_content.0011_village_alerts`. Once the new code is on the Linux server, run the following once from the checkout as the deploy user. Replace the example address with a monitored email for push service operators.

```bash
python3 scripts/server.py init-push admin@example.org
```

Redeploy through the normal workflow so the frontend, backend, Celery worker and beat pick up the changed environment. The command requires OpenSSL and writes the VAPID private key, contact and internal relay secret into the ignored production environment. Back up that file privately. Changing the VAPID key requires devices to subscribe again. Without configuration, the site continues to offer in-page updates.

The worker checks current published updates every minute. A new subscription can receive current reports immediately. Failed delivery is retried while the report is current. The relay accepts Google FCM, Mozilla and Apple Web Push endpoints. Only published summary text, topic, locale and expiry are sent. Private issue reports, household data and administrator identities are excluded.

After deployment, check that `/api/village-push` returns a nonempty public key. Subscribe a test device and close the tab. Verify the next genuine published update arrives, opens the correct language page and stops after unsubscribe. Network outages and device settings can delay delivery. Expired reports should never be relied on for travel decisions.

## Project financial history (4.2)

Apply the public content migration `0013_project_finance`. In the staff dashboard, open **News → Project finances** and select a development project. Use a unique public reference for each entry within the project. Enter the date, whole rupees, funding source and description. Nepali is required and English is optional.

- **Funding received** records money actually received from a named source.
- **Expenditure** records an individual payment. Split payments across funding sources into separate lines with distinct references.
- **Cumulative spending report** records a published total as of a date. Enter zero only when the source confirms no spending.

Attach a public PDF if available. Remove private details before uploading. A direct file link may work before the entry is published and after it is withdrawn. Save as a draft until reviewed. Both the project and its financial entry must be published before the public development page lists the entry.

Open **Funding, expenses and reports** under the project. The English page groups by Gregorian calendar year and the Nepali page uses Bikram Sambat where supported. Yearly totals include only published payments and receipts. They exclude cumulative reports. The project budget and dated spending summary remain separately maintained figures, so a partial transaction history cannot overwrite the official summary. Archive a project with financial records to remove it from public view.

### Village project finances (4.3)

Open **Updates → Development** in Nepali or English. The dashboard reads every page of published projects. If a page fails, the count changes during loading or a project appears twice, the page withholds the totals. Refresh to try again.

Each total states how many projects supplied the figure. Reported spending uses each project's dated summary with a source. The net balance compares only projects that have both figures. A missing figure stays unknown and an explicit zero counts. An overall surplus can coexist with individual projects running over budget. Completion counts projects marked completed.

The annual table groups the published transactions by calendar year. It uses Bikram Sambat for Nepali and Gregorian years for English, falling back to Gregorian years for the entire comparison if a date is outside the conversion table. These are calendar years, not fiscal years. A dash means no entries of that type were published. Source totals include funding receipts only.

Select a year to inspect funding sources and export the report. **Download Excel** creates a workbook with summary, sources and individual records. **Print or save PDF** opens the browser print dialog for that year. Dates in the exported record list use YYYY-MM-DD (AD) in both languages. Cumulative reports are included for reference and excluded from payment totals.

### Project timelines (4.4)

Deploy the public content migration `0014_project_updates`. In the staff dashboard, open **News → Project updates**, choose the project and record the observation date. Choose progress, milestone, delay or work resumed. Explain what changed in Nepali and optionally add an English translation. For a delay, describe the cause and enter the expected completion date as understood at the time, if known.

The percentage belongs to the observation. Leave it blank when unknown. Update the project's main stage and progress separately when the current position changes. This allows an editor to add older observations without rolling back the current summary.

For a single picture, use a photo taken on the observation date. For a comparison, add a different earlier photo of the same site with its actual date. Obtain permission before uploading. Media addresses can be accessible independently of publication. Confirm permission in the form before publishing any photos.

Only published entries for published projects appear under **Updates → Development → Project timeline**. The timeline shows the newest observation first. Readers can open each image at full size. Archive a project with existing updates instead of deleting it.

## Village priorities

Open /en/updates/development#proposals or /ne/updates/development#proposals.
Anyone can read open and approved proposals. A verified account with active
household access can submit ideas and support each open proposal once across
all linked households. Residents can withdraw support while voting is open.
Equal totals share a rank. Results guide staff decisions without automatically
selecting a winner.

In Django admin, open Project proposals. Check for personal details before
opening a submission for public voting. Staff with change permission can
open pending proposals or decline pending and open ones. Approval also
requires permission to add projects. It closes voting and creates a planned
draft. Check the original wording in the Nepali title and summary fields,
translate as needed and review the project before publishing it separately.

A previously loaded page can show saved public results offline. Submissions
and votes require a connection to confirm eligibility and voting status.
The offline snapshot excludes private submissions and voter identities.

## Offline project finance recorder (4.6)

Apply public_content migration 0016_finance_submission. Use a trusted browser
profile for one staff account. Sign in online, open **Updates → Development**
with at least one published project and reload once with the production service
worker active. Expand **Staff · Record project funding or expenses**. Set a
separate passphrase of at least 12 characters. Before leaving coverage, check
that the page reopens offline. Keep the passphrase safe. Unsynced records
cannot be recovered after browser data loss or a forgotten passphrase.

- Choose an expense or funding received (including donations). Enter whole NPR,
  the Gregorian date and a unique public reference within the project. The
  source and description go into the Nepali fields. Omit private details.
- Optionally attach a receipt photo. The browser resizes it before saving the
  record in encrypted IndexedDB. Wait until it appears under Pending sync or
  the recorder confirms upload. Lock the recorder before leaving the device.
- Sync runs on save, unlock and reconnect while unlocked. With the recorder
  closed, reopen it and unlock to resume. Use the original staff account.
  Retries retain the same submission ID. If a record is rejected, check the
  reference against Project finances and verify the date and project. Keep
  the original receipt until confirmed. Discard only removes the local copy.
- Review drafts under **News → Project finances**. Staff with finance view
  permission in Django admin can download the private photo from the entry.
  It stays in the database and never becomes the public PDF. Include the
  database in access-controlled backups. Archive synced entries to retain
  the receipt and prevent duplicate retries.
- Publishing adds transactions to the annual Excel and printable reports.
  Maintain the official dated spending total separately as described in 4.2.

## Community meetings (4.7)

Apply communities migration 0007_meetings. A community administrator opens
**Portal → Meetings, attendance and decisions**. The meeting register belongs
to the selected community. Household access alone does not grant access.

1. Schedule the meeting online with a venue, Nepal time and agenda. On a trusted
   device, enable offline attendance while online, choose a separate passphrase
   and bookmark the recorder. Refresh after adding meetings or households.
2. Confirm present households in batches of up to 500. Confirmed check-ins are
   additive. Check selections before saving. A check-in is counted once per
   meeting even across retries and devices. Offline attendance is encrypted
   locally. Keep the passphrase and browser data until the queue is empty.
3. Unlock online or use **Sync now** with the original administrator account.
   Check the roll before voting. Record an open household vote, including
   abstentions, and the outcome agreed at the meeting. Individual ballots are
   stored in the database. The register and reports show totals. There is no
   automatic majority or quorum rule. Saved decisions are permanent.
4. Save minutes online. If another editor has updated them, copy your changes,
   refresh and reconcile. Assign a household and deadline when recording a
   decision. **Open follow-ups** lists outstanding assignments by deadline.
   Mark each complete with a note.
5. Print or download the selected meeting as PDF through the print dialog, or
   use the Excel download. Exports contain household names and are private.
   Saved copies can still be unlocked offline after access changes. Remove
   local copies before handing over the device.

## Community treasury (4.8)

Apply communities migration 0008_treasury. Open **Portal → Community treasury
and membership fees** as an assigned administrator. Each community maintains
its own general, savings and emergency funds. The project accounts and
ceremony register remain separate.

- Use Nepal dates, Gregorian calendar years and NPR with up to two decimal
  places. Record opening cash once per fund as income with a unique voucher
  reference and an explanatory note. Each reference is unique across that
  community's entire ledger. Expenses cannot make a fund negative.
- Set the annual fee online after checking the family register. The rate and
  household list are fixed for that year. Later registrations are excluded.
  Partial payments go to the general fund. Annual dues show the current
  outstanding amount for the selected year, even on a monthly statement.
- Monthly and annual statements show opening and closing balances and cash
  movements by fund. Only confirmed entries are included. Reverse an error
  online with a new reference and reason. The opposite movement is recorded
  on today's date and the original remains visible. Record the corrected
  transaction separately. Keep exported Excel and printed reports private.
- Before the first handover all assigned administrators can post. Use
  **Reconcile and hand over** online to check all three counted balances and
  name an assigned administrator as treasurer. Choose yourself to retain
  custody. After handover only the treasurer can write. Other administrators
  can review the audit history. If the treasurer loses access an assigned
  administrator can reconcile and assign a replacement.

### Offline treasury

On a private device, set up online and bookmark the treasury page. Choose a
separate passphrase and keep it safe. The roster, ledger and queue are stored
in encrypted browser storage. Clearing site data or losing the passphrase can
lose unsynced work. A downloaded copy can still be unlocked offline after
account access changes. Remove the copy before giving away the device.

Record income, expenses and fee payments offline. Reconnect with the original
account and unlock, or use **Sync now**. Check pending entries against the
refreshed ledger if a reference, balance or payment is rejected. Discard only
removes the local copy. Verify every device has synced before any handover.
Old custody periods cannot post new entries after reconciliation. If an old
device has outstanding records, reconcile those references with the current
treasurer before re-entering any missing payment.

## Welfare and emergency assistance (4.9)

Apply communities migration 0009_welfare. In **Portal → My household assistance
requests**, verified members with an active household link can request help for
medical care, bereavement, disaster relief or education. Each applicant sees
only their own submissions while the household link remains active. Keep the
description brief and omit diagnoses, banking information and ID numbers.
This workflow records requests and payments. It does not dispatch help or
transfer money.

Under **Portal → Assistance committee and payments**, assigned administrators
can see their community's case history and submit on a household's behalf.
The filing administrator is the applicant for such cases. Administrators
linked to the beneficiary household and the person who filed the request
cannot review or pay it.

1. One eligible administrator records a final decision and a reason shared
   with the applicant. Approval may be partial. A decline records zero.
2. Assign a treasurer through the treasury handover and verify that the
   emergency fund covers the approved amount. An eligible treasurer can
   also be the reviewer. Approval does not reserve funds.
3. Record an actual payment once from the approved case. The treasury entry
   uses an opaque reference and a generic description. Do not enter the same
   expense manually. If a receipt is interrupted, refresh before retrying.
   A treasury reversal marks the case reversed. A replacement payment needs
   a newly reviewed request.

For offline intake, open the appropriate page while signed in, enable offline
requests on a private device and bookmark the page. Household codes and unsent
requests are encrypted locally. Reconnect with the same account, unlock and
check that pending sync reaches zero. Losing the passphrase or clearing site
data can lose unsent requests. Online access is required to view submitted
history, approve assistance and record a disbursement. Protect database access
and backups because they include private case details.

## Family tree and generations (5.1)

Apply communities migration `0011_family_tree`. Assigned community administrators
can open **Portal → Family register → Family tree and generations**. Start with
an existing household and add each person by name. A Gregorian birth year is
optional. Do not guess missing dates or relationships. No one is created
automatically from a household representative or a separated household code.

Select parents on the child's record. Partner links work in both directions.
Select a relative to explore their generations, or search by name or household
code. Siblings share a recorded parent. The tree can connect people across
households within the same community. These links do not grant account access
or move contributions between households.

For offline use, open the tree online on a trusted device, enable the offline
tree and bookmark the page. Keep the passphrase safe. The saved copy includes
the entire selected community's tree and household list. New people can be
queued offline, including children of queued people. Reconnect and unlock
with the original administrator account. Check that pending sync is zero.
Editing existing records requires a connection and an empty queue. Refresh
before correcting a record another administrator has changed.

Losing the passphrase or clearing site data can lose unsynced entries. Access
changes cannot erase a disconnected copy. Remove the saved copy before
transferring the device.

## Household separation and succession (5.2)

Apply communities migration `0012_household_changes`. In **Family tree and
generations**, select a household member and open **Choose representative
or split household**. Existing names remain unlinked until an administrator
selects a person. Appoint a representative for the original code or select
members to move and choose a representative for each resulting household.
At least one registered person must remain in each. The server allocates the
next branch number on sync. For example, GH001-2 follows GH001-1.

Review **Household history** on either household for the date, names and
reason. Kinship links remain intact. Past contributions, ceremonies, assistance
and account permissions stay on the original household. Review access separately
after a change. A former representative may still have account access.

Refresh online once after upgrading. With the encrypted tree enabled, sync
queued people first. One confirmed household change can wait on the device.
Further edits pause until it syncs or is discarded. Reconnect with the tree
open and unlocked, or use **Sync now**. If the household changed elsewhere,
review the updated register before discarding the local request and entering
a new one. Discarding cannot reverse a change already accepted by the server.
The encrypted copy also includes household history and reasons.

## Ancestral branches and permanent codes (5.3)

Apply communities migration 0013. In **Portal → Family register → Family tree
and generations**, open **Ancestral branches and household codes**. Create
branches online in the agreed order. Each community numbers its own branches
from 01, including separate branches within the same clan. Branch names and
numbers are not seeded.

Use **Assign permanent code**. Select the existing household when available.
Its ID, payments, account links and people remain together. Its previous code
stays reserved and searchable. Use **New household** only for a separate
contribution unit. Add people living and contributing together to the same
household via **Add a person**. Search the register by any recorded member.

For example, GH-01-07 means the seventh household registered in branch 01.
Splits receive the next number in the same branch. Succession retains the code.
The code does not determine who can verify a ceremony.

Refresh the encrypted tree online before travelling. One registration can wait
offline on the device. Sync under the original admin account to receive the
permanent number. Concurrent registrations are numbered in server order.
Refresh previously downloaded registers to pick up new codes and names.

## Cheli, Bhanja and Bhanji register (5.4)

Apply communities migration 0014 and refresh **Family tree and generations**
online. Existing people start unclassified and need review. No ceremony
records or amounts are changed. Only assigned administrators can access
the tree and participation decisions.

1. Select a person and open **Edit kinship and participation**. Classify the
   Cheli first. For a Cheli from an older generation, keep the original
   branch and parent links in the tree.
2. On the child's record, add the mother under **Parents** and sync. Choose
   Bhanja or Bhanji and select that Cheli as the linked parent. For their
   children, choose the next-generation role and the Bhanja or Bhanji parent.
3. Choose one independent contributor per household. Mark other residents
   **Shares household**. A married child living separately must have a
   different household from the linked parent to qualify independently.
   Next-generation daughters may participate optionally. Exemption needs a
   reason. Store an exempt relative under an existing family for genealogy
   without assigning a new contribution code.
4. Open **Cheli, Bhanja and Bhanji register** to filter by role, participation,
   person, linked parent or household code. Totals reflect saved profiles,
   not payments. Review moved members after a household split.

One kinship edit can wait in the encrypted tree at a time. Sync new people
and parent links first. Reopen and unlock with the original account to sync.
If someone changed the profile, review the latest record before discarding
the pending request and entering the correction. The private tree includes
exemption reasons. Use a trusted device.

## Shared handover responsibility (5.5)

Apply communities migration 0015. Under **Family tree and generations →
Handover responsibility and priority**, select the host. Choose additional
hosts to give them the same list. Search for each eligible person by name or
code and add them in priority order. Use **Move up** to reorder. Saving
replaces the list for all checked hosts. Uncheck other households to leave
their previous lists unchanged. The list can include two people from one
household. Nobody from a selected host household can be on that shared list.

Priority is advisory. Include permitted alternatives in the list. An assigned
community administrator selects one present verifier and confirms that the
person checked the total. This records the administrator's attestation, not
a separate login or signature from the verifier. A person who changes
households must be assigned again. Completed handovers retain the original
verifier name, household code and priority. Unconfigured hosts retain the
previous administrator-only workflow. No responsibilities are inferred from
household numbers or kinship. Configure new households after a split.

The encrypted family tree can queue one list change while offline. Sync
first, then refresh the ceremony recorder to see the latest list. Final
handover requires an online connection and the current verified total.

## Ceremony delegation and succession (5.6)

Apply communities migration 0016. Refresh **Family tree and generations**.
An assigned administrator records the verifier's authorization after confirming
it with them. This does not grant portal access or collect a digital signature.

- **Delegate for one ceremony** lists open ceremonies with a handover plan.
  Select the ceremony, authorizing verifier and a registered community member
  outside the host household. People already on the list verify directly.
  Record the reason and confirm consent. The original verifier remains eligible.
  Choose the same verifier again to revoke the delegation before closing.
- At handover, choose the delegate shown acting on behalf of the verifier.
  The server checks the ceremony, current plan, household and revocation again.
  The receipt shows the delegate followed by the original verifier. Changing
  a host's priority list invalidates its previous ceremony delegations.
- **Choose representative or split household → Appoint representative** can
  transfer handover duties when the outgoing representative is linked to a
  person. Review the displayed host codes and opt in to replace the predecessor
  across those shared lists. An existing successor keeps the higher priority
  of the two. All delegations on replaced lists need fresh authorization.
  Leaving the option unchecked changes only household representation.

One encrypted change can wait offline. A grant or revocation takes effect
only after server sync. Sync before finalizing and refresh the portal.
Finalization still requires connectivity. Completed records keep the names,
codes and priority recorded at handover.

## Residence and notification contacts (5.7)

Apply communities migration 0017. In **Portal → Family register → Residence
and notification contacts**, open or unlock the private family tree. Select
a household by name or code. The directory filters by Ghormu, Bramrang,
Arukharka or Others. For Others, enter the actual village or town. Changing
residence adds a dated residence entry and keeps the household code, payment
history and contribution eligibility unchanged.

Choose Nepali or English and a preferred method. Email and phone require a
named primary recipient with the corresponding address or number. A recipient
may differ from the household representative. Manual follow-up can be saved
with no email or phone. An optional alternate needs a name and contact method.
To clear old details choose manual follow-up, empty the contact fields and
save. Saving does not send messages or grant account access.

Assigned community administrators can see the directory. Contact details
stay out of the contribution register, receipts and history exports. The
encrypted tree now contains contact details. Refresh online before travel
and use only a private device. Multiple household edits can wait offline,
with the latest local edit per household retained. Reconnect with the tree
unlocked or choose **Sync now**. Under **Notification method → Pending sync**
review conflicts against the current server copy. Discard your local edit
to keep the server version or explicitly confirm the replacement. Refresh
the directory after changing households or representatives. A newly split
household starts without contact details.

## Ceremony notices and sagun (5.8)

Apply communities migration 0018 with the normal deployment. The ceremony list
is now read-only. Existing ledgers stay available. Clients that used POST on
the ceremony list must switch to POST /api/v1/communities/{slug}/tree/sagun/.

Open Ceremonies → Ceremony notices and sagun. On a private phone, enable
the offline tree while online and bookmark the recorder. Select a household,
name the recipient and save a verbal notice as a draft. A draft creates
no ledger. Use the Notice selector to reopen it. The host stays fixed.

After the receiving household acknowledges the sagun, an assigned admin
records the person, item and receipt date, plus the ceremony date, Nepal
time and venue. The recorder uses BS 2000–2090 with AD previews. Dates
are stored as Gregorian calendar days. Receipt may be on the ceremony day
or earlier and cannot be in the future in Nepal. Choose any current member
of the host's handover plan, or a person marked Main family when there is
no plan. The host cannot receive its own sagun. Recording receipt does
not select the eventual handover verifier.

One encrypted household change can wait on the phone at a time. An unsent
draft can be edited offline until the first upload attempt. Reopen and unlock
the tree with the same admin account to sync. After a conflict, check the
server record before discarding a pending change. Confirmation locks the
notice and opens one ledger in the same transaction. Matching host, date,
type and recipient are treated as a duplicate. The admin records receipt
on behalf of the household. No separate household login is required.
See the invitation rules below for newly confirmed ceremonies.

## Ceremony invitations (5.9)

Run migration 0019 and deploy the API, Celery worker and a single Celery Beat
scheduler together. Configure the worker's production SMTP settings and sender
address. Beat checks every minute. Console, dummy and file email backends switch
to manual follow-up to avoid printing private ceremony details. Test on staging
with a mail capture service and fictional addresses.

Confirming a future ceremony schedules one record per independent household
inside the confirmation transaction. No backfill runs for old events. Drafts
and pending offline confirmations send nothing. Resolve pending contact edits
before confirming. The host and other communities are excluded. The first
eligible role sets the household's priority if several roles qualify.

1. Bhanja, Bhanji and next-generation sons start at confirmation.
2. Cheli start after 24 hours.
3. Main households start after 48 hours.

For short notice the interval is one third of the remaining time, capped at
24 hours. Households within a group are staggered over up to 30 minutes.
These are target times, subject to worker availability. Before each email,
the worker checks current participation, the ceremony time and status, and
the household's current primary email preference and language. Only one
address receives each message. No backup address is contacted automatically.

Open an official notice under Ceremony notices and sagun. Sync to refresh
the counts and expand a group for individual results. Email accepted means
the mail backend accepted the message. It does not confirm inbox delivery.
Failed sends retry after 5 and 15 minutes if time permits. Check delivery
means the result was uncertain, including a worker interrupted mid-send.
Verify receipt directly before following up. For phone, missing contacts,
failed or uncertain sends, use Mark contacted after reaching the family.
This action can be queued offline in the encrypted tree.

## Ceremony preparation and attendance (5.10)

Apply communities migration 0020. Select a ceremony in the admin register
and open Preparation and attendance. The roster uses its confirmed sagun
invitation list. Earlier ceremonies without invitations have no roster.
Each invitation counts as one household. An acknowledgement or undecided
reply does not increase expected attendance. A named representative still
counts once. Mark present uses the representative shown on the button.
Use Reply or representative to record a different attendee or an absence.

Verified linked households can open Invitations in the passbook once their
invitation is due or marked contacted. They can acknowledge or change their
own reply until the ceremony starts. Admins can record telephone replies,
actual attendance and checklist completion until handover is finalized.
Attendance grants no handover authority. Area totals use the latest saved
residence. Contribution comparisons use the last synced ledger and never
create or modify a payment.

Before leaving coverage, enable encrypted storage and sync the official
ceremony on each phone. Saved replies and check-ins survive a restart.
Unlock and sync before finalizing handover. A conflict preserves the device
edit for comparison while totals use the server version. Review both values,
discard the local edit, then re-enter the intended change if needed.

## Ceremony settlement (5.11)

Apply communities migration 0021 before deploying the updated recorder.
Refresh saved devices online before leaving coverage. Each household can
give cash, goods, or both on one receipt. Add up to 30 items with a name,
positive quantity (up to three decimal places) and unit. Leave cash blank
for goods alone. Totals group identical names and units. The register never
converts goods to cash. Use a correction with a reason to change an entry.

Open Preparation and attendance and select No contribution recorded to
review invited households. Record manual follow-up or mark a household for
later. A missing record does not imply a fixed debt. Sync all recording
devices before reviewing the totals. Offline edits are encrypted locally.

Configure the host's handover list for sagun ceremonies. A present listed
verifier or authorized delegate must check the collection. Finalization is
online and locks the ledger. Only the collective gift expense reduces cash.
Use the Nepali report button to print or save a PDF.

After finalization, a verified account linked to the host household can
review Handovers in its passbook and confirm receipt by name. A downloaded
settlement can be acknowledged offline and synced after reconnecting.
The server records the account and confirmation time. This is a household
acknowledgement, not a cryptographic signature.

## Family exchanges and statements (5.12)

In the community register, open family contribution history, select the
household whose perspective you want, then choose the other household.
Filter by BS or AD year, ceremony type or a specific ceremony. Linked
members have the same filters in their private household passbook.
Print family statement uses only the matching synced entries. Keep any
saved PDF private. Goods are grouped by item name and unit in each direction.
Received cash is shown before collective expenses. Contributions are voluntary.

Selecting a contributing family shows its earlier exchanges with the host.
In the passbook, expand Previous exchanges with host under an invitation.
The comparison uses strictly earlier calendar dates, since the order of
ceremonies on the same day may be unknown. It never fills in the amount.
For offline use, save the encrypted family history or household passbook
on a private device while online. Refresh it before leaving coverage.
The BS selector covers the recorder calendar range of 2000–2090 BS.

### Import new households

In the portal, select **Family register → Import households**. Create the ancestral branches online first. For offline use, enable the encrypted tree and refresh it before leaving coverage. Choose the CSV template or paste tab-separated spreadsheet cells with the header. Use UTF-8 and one row per new household, up to 200 per batch.

```csv
ref,branch,representative,role,parent,married,separated,area,place
A,01,Example elder,cheli,,yes,yes,ghormu,
B,01,Example child,bhanji,A,yes,yes,bramrang,
C,01,Example grandchild,son,B,yes,yes,other,Kathmandu
```

- Use the displayed branch number. The server assigns permanent codes in sheet order within each branch at sync. The short ref is local to this sheet. References are case-sensitive and may use letters A–Z, digits, underscores and hyphens.
- Leave parent blank for main and cheli. For bhanja or bhanji use a cheli ref. For son or daughter use a bhanja or bhanji ref in this sheet and branch. Descendants require yes for both married and separated. Daughters in the next generation are optional.
- Use ghormu, bramrang, arukharka or other. Supply place for other. Each row creates a representative and a manual contact. Set up email separately. Add relatives sharing one contribution in the family tree.
- Review the names and links before confirming. A matching representative name in the same branch or an unnumbered household requires manual review. Register genuine namesakes individually. Use the existing tree for parents already registered or exempt households.
- Only confirmed batches are queued. Keep the original sheet private until sync succeeds. When a conflict blocks the batch, refresh and check the register before discarding and correcting the local request. Discarding a local request cannot undo a completed import.

### Household verification

Open **Family register → Household verification** after importing or updating households. Refresh the encrypted tree online before a village meeting. The review runs on the same device after an offline restart and unlock. It uses the last synced records. Sync pending edits before relying on the counts.

Each branch shows households with no flags divided by registered households. Select a branch, narrow the review by issue, or search by representative, current code or legacy code. Both Nepali and Western digits work. The checks cover branch assignments, linked representatives, member classification, parent relationships, contribution eligibility, residence, contact preferences and a handover verifier outside the host household.

- A manual contact with a named recipient can be complete without email or phone. Shared members do not add contribution obligations. A recorded exemption with a reason and an optional next-generation daughter are valid.
- The same representative name within a branch or a shared primary phone or email across households prompts comparison. Compare the household codes before changing anything. No records are merged automatically.
- Use the person, contact and handover shortcuts to investigate issues in the existing editors. After syncing, reopen the review to see the updated counts. No flags means the automatic checks passed. It does not record a village official's approval.

**Print checklist** prints the filtered households with codes, representatives, branches, issue categories and space for handwritten notes. It omits contact values, exemption reasons and the rest of the family tree. Keep the printed names private.

### Household identity and duplicate review

Open **Family tree → Household verification**. Select **All households** to search beyond flagged records. Search by current or former code, representative, former representative, member, linked parent or partner. English and Nepali digits work in family codes. The name check handles spacing, punctuation and simple spelling mistakes in the same script. It does not transliterate or decide that two people are the same.

Use **Compare two households** to check any two codes or select **Compare with** beside a potential match. Check the branch, people, relatives, earlier splits and contribution classifications. Owners can see which ceremony IDs have a contribution from both codes in the last synced tree. Amounts and correction notes stay out of the comparison. If history is unavailable or the copy is out of date, refresh as an owner before deciding. The initial comparison is read-only. Shared names, phones, emails or ceremonies never trigger an automatic merge.

When assigning a new permanent code, check the names shown before confirming. The server rechecks exact representative names within the branch during sync. If another phone registered a namesake, review the refreshed record and discard the pending request. Submit a new registration only if these are separate households. The spreadsheet importer retains its stricter exact-match checks. Register confirmed namesakes individually.

### Bilingual names

Apply community migration `0031_bilingual_names` and reopen the recorder online before offline use. Enter a representative or family member in either script. For example, `Suwas Ghale` suggests `सुवास घले`. Check the second field before saving, especially for local names with several possible spellings. Suggestions run on the device. Spreadsheet imports also allow edits during review.

Both spellings belong to one record. Search by either spelling or the household code. For an existing linked representative, edit the person in the family tree to confirm or correct the second spelling. Older single-script records are left intact. Refresh each phone after changes.

### Ceremony pilot

Start with the [Ghale release checklist](docs/GHALE-RELEASE.md) for deployment, household registration and pilot approval. Use the [Nepali and English ceremony field guide](docs/CEREMONY-PILOT.md) for phone setup, offline collection, duplicate review, handover and recovery. It also includes commands for repeating the fictional 110-household rehearsal.

### Household participation and exchange history

Apply migration **0028_ceremony_households** before deploying the API. Refresh the encrypted family history online after upgrading. In the portal, open **View or save family contribution history offline** and select a household. Choose **Other household** for a two-way comparison. The year, ceremony type and event filters apply to both contributions and participation. Cash and goods stay separate. The latest exchange in either direction is a reference only.

- **Ceremony participation** distinguishes hosting, synced contributions, pending entries, conflicts, upcoming invitations, open invitations without entries, closed ceremonies without entries, exemptions and optional participation. Dates are relative to the last snapshot in Nepal time. The participation dropdown narrows this panel only. A missing receipt never creates a debt.
- Confirmation of a new Sagun preserves invited households, the host, and unambiguous optional or exempt households. Shared members are not counted separately. Older ceremonies use existing receipts, invitations and attendance evidence only. Present-day classifications are never backdated.
- Owners can search former representatives, review family separations, and see the role and representative at confirmation. Treasurers and auditors receive participation categories without the historical identities or visits. Exemption reasons and change notes are excluded from the history snapshot.
- **Print family statement** includes a participation summary for a single household across the selected period. Two-household statements show their exchanges only. Neither includes the private relationship timeline or attendance details.

### Settling a ceremony

Apply the communities migration **0027_ceremony_cash_counts** before serving the updated portal. Refresh open portal tabs. Previously finalized ceremonies stay closed and do not acquire invented cash counts.

1. On each recorder open **End-of-day cash check → Count notes and coins**. Save the worksheet on the phone if you need it after locking. It is encrypted with the register. It stays local and is removed with the device copy.
2. Sync all phones, resolve conflicts and finish recording. An owner, treasurer or assigned verifier can save permanent counts online. Auditors can read them. Combine all cash collected by each recording account across phones and online entries, before deducting the gift. A recording account may represent several people using the same login.
3. Enter note quantities plus any other cash, or leave quantities empty and enter the whole amount under other cash. Explain any shortage or excess. Every recount needs a reason. The original amounts, note counts, explanation, actor and timestamp remain in **Count history**. A corrected or new receipt on that account requires a fresh count.
4. Each account must balance independently. Goods-only accounts need no cash count unless an earlier count needs reconciliation. The owner or assigned verifier still checks physical cash, goods, devices, host requests and verifier presence before finalizing. A discrepancy never changes the ledger.
5. Print the bilingual handover sheet after closing. The host confirms through their linked household account. Refresh reconciliation and reprint to include confirmation. Keep printed copies private.

### Collecting contributions on a phone

Download the ceremony online before travelling. Reopen the recorder and unlock it offline to confirm that this phone has the right register.

- **Households remaining** groups the official invitation list by residence at last sync. Tap a remaining household and use its representative's name only if that person handed over the contribution. Record actual cash or goods. A manual ceremony without an invitation list has no expected count.
- **Recent households and receipt lookup** shows the last five uncontested entries on this phone. Search all available receipts by name, code or reference. A provisional slip is valid only as a local record until upload succeeds.
- **End-of-day cash check** compares counted cash with this phone's entries or the whole register since the ceremony began. It includes pending cash once, excludes disputed local duplicates and uses confirmed corrections. Typed cash stays on screen only unless you explicitly save a denomination worksheet. This check does not close the ceremony or change the ledger.
- Keep the encrypted register until uploads and corrections are resolved. After reconnecting, sync every phone, review the server and local details for each conflict, then refresh the register used for the final count. An offline phone cannot see other phones' new entries. Finish all phones before handover.

### Preparing for a first ceremony

Owners and secretaries can open **Family register → Launch checklist and practice ceremony**. Enable the offline tree while connected, then unlock it in airplane mode to rehearse. The checklist reads the last synced tree. Sync any outstanding household edits before relying on the counts.

- Ghale uses 28 main households and about 110 registered households as planning estimates. Other communities see their own counts without these estimates.
- The breakdown counts independent households once, before removing a host. For an eligible host among 110 independent households, a real confirmation would target 109. The area totals include all registered households, including exempt ones. A clear record has no automated flags and still needs local confirmation.
- Select a flag to open the corresponding household review. Check the branch, parent links, contacts and handover plan before confirming a real Sagun.
- In the practice ceremony, A hosts. Enter cash or goods for B, C and D, simulate sync and check the totals before handover. The exercise uses temporary sample records and sends no invitations. Reset, refresh or tree sync discards the exercise. Test real device connectivity separately.

### Owner approval for household merges

Apply migration 0026_household_merges before serving the updated API. Compare offline if needed. Approval and reversal require the owner account online. Sync all devices first, including older offline copies. Registered recording sessions must be finished. The server cannot detect unregistered offline changes.

1. In **Family tree → Household verification → Compare two households**, select the household to keep first and the duplicate second. Verify that the records describe one contributing household. Two people with the same name may still represent separate households.
2. Choose **Check merge online**. Check the direction, member names and payment count. The first household keeps its representative and contact details. The duplicate contact stays with the archived registration. Review the retained contact manually. The second household’s current and legacy codes remain reserved and searchable.
3. Type the second code and give a reason. Approval expires after ten minutes or a relevant change. People keep their IDs and relationship links. Both people remain in the tree even when names match. If both households have contribution profiles, the duplicate profile changes to shared. Eligible payment records move with their original IDs, amounts and correction history.
4. Refresh downloaded registers. Use **Household merge history** to check an interrupted approval before retrying. To undo, provide the original code and a reason. Reversal requires unchanged records, including the related ceremonies, ledger and access history. Both actions are logged. Community backups include archived households and merge records.

A merge is blocked for overlapping ceremony payments, a host contributing to itself, protected lineage, different assigned branches or dependent records that cannot be reassigned safely. These include the duplicate’s invitations, accounts, hosted ceremonies, handover roles, meeting records and financial obligations. Keep those registrations separate. Never delete historical records to bypass a block.

### Household succession and separation

In **Family tree → Choose representative or split household**, select the effective date in BS. Check the AD preview, names and household code before confirming. Offline changes remain in the encrypted tree until the original account reconnects. A stale household or roster needs review. Dates document when a change happened. Updates take effect on sync and leave past contributions and existing invitation lists intact.

- **Appoint representative** changes the name used for the household. It leaves contribution eligibility unchanged.
- **Succession after death** requires a linked, independent representative. Select the actual date of death. A Cheli’s linked son (Bhanja) or linked partner with an unclassified role can continue her household. For a Bhanja or Bhanji, the linked next-generation son can continue it. A main household uses another main member. The successor must live in the same household. Continuing an existing household does not require marriage or a split. The previous person stays in the tree and is excluded from new handovers. Only an owner can transfer priority lists.
- **Split household** assigns the new code at sync. Select the moving members and both representatives. To activate an eligible married representative immediately, confirm separate residence. Linked children must live apart from their lineage parent. Otherwise review participation after the split. Next-generation daughters remain optional.

Review household login access, contacts and outstanding delegations separately. Neither action moves previous payments or account access to a new household. Apply migration 0025_household_succession before serving this update.

### Recording phones and handover

Apply migration 0024_recording_devices and refresh the recorder online before using this workflow. Assign a collector to the ceremony under **Community roles and access**. Each collector signs in with their own account, opens the ceremony recorder and downloads the register while connected. Give the phone a short label such as “Entrance” or “Kitchen”. Owners and treasurers can also record. Check that each phone has a number in **Recording phones** before travelling offline.

A registration represents one encrypted browser register for one ceremony. Reopening it uses the same registration. A separate browser, new download or second phone has its own registration. A recorder first opened from saved history without internet is invisible to the server until it connects. Check those phones and older copies manually. A sync time only describes the last successful upload check. It cannot tell you about entries added since the phone disconnected.

1. Reconnect each phone and resolve conflicts and pending corrections. Select **Sync and finish recording** on each phone. If the connection drops during confirmation, unlock the original copy and sync again.
2. Refresh the phones and reconciliation views. Every registered phone must be finished before the server accepts handover. Finished copies are read-only. Remove the local copy only after checking the receipts.
3. For an unavailable phone, reconstruct any missing entries from receipts before the owner selects **Release unavailable phone**. This records the owner, time and reason. Release prevents that register from uploading and cannot recover or erase offline entries. It does not revoke the account. Revoke a lost phone’s account access separately if necessary.

### Ceremony reconciliation

Open a ceremony in the community portal or unlock its downloaded register. The expected household count comes from the invitation list saved at sagun confirmation, excluding the host. A gift of goods alone counts. Expand **Still to record** or **Outside the invitation list** to review names and codes. These lists are for follow-up. They impose no fixed payment or requirement that every household contribute. An older ceremony without a notice has no confirmed expected count.

The offline register shows the most recent synced figures and provisional totals for this phone. A pending entry already represented in the downloaded receipts is counted once. Conflicts and unconfirmed corrections require review. Attendance is tracked separately from contributions. An accepted email does not confirm that anyone read it.

Before handover, sync each recording phone, resolve conflicts and family requests, then select **Refresh reconciliation** online. The server cannot see unsent data on other devices. Count the full cash before deducting the gift cost, check goods by unit and confirm the eligible verifier present. The portal checks the physical count locally. The API independently checks the ledger total, revisions, item entries, pending requests and verifier eligibility when closing the ceremony.

### Community roles and access

Existing community administrators are owners. In **Community portal → Community roles and access**, an owner enters a verified account email, selects one role and confirms. Collector and verifier assignments also require an open ceremony. A person can have one active assignment per community. Revoke the current assignment before changing their role or ceremony. Each community manages its own grants independently.

| Role | Responsibilities |
| --- | --- |
| Owner | Full administration, including role changes, backups, household accounts and handover eligibility |
| Secretary | Households, contacts, imports, sagun, invitations, attendance and meetings |
| Treasurer | Contributions, corrections, reports, treasury and assistance, subject to existing custody and approval checks |
| Collector | View and record contributions for one ceremony, including encrypted offline entry |
| Verifier | Review and finalize one ceremony online, respecting the existing handover and presence rules |
| Auditor | Read contribution history, reports and audit records |
| Household representative | Separate household account access to their own records |

For example, assign a collector to Sagar’s ceremony and a verifier to the same ceremony. The verifier still records the eligible person present for handover. The role itself does not add anyone to the family’s handover list.

Sync pending entries before a planned role change. Revocation blocks subsequent server requests under that grant, including sync. It cannot erase an encrypted register already downloaded to a disconnected phone. Keep the device protected and clear local copies after checking the synced records. Community exports exclude access assignments. Apply migration 0023_community_assignments before serving the updated API.

### Community backup and recovery

An assigned administrator can open **Community portal → Backup and recovery** online. The backup includes synced records for the selected community, including private contacts, family links, contributions and corrections, invitations, handovers, open-vote ballots, meeting decisions, treasury and welfare data. It excludes user accounts, authentication secrets, administrator assignments, backup activity logs, site media and unsynced device queues. The existing production database scheduler covers the wider database. See [Backups and recovery](docs/DEPLOYMENT.md#backups-and-recovery).

1. Sync every device that holds pending entries. Check the community name. Choose a unique passphrase of at least 12 characters and download the encrypted `.ghormu` file. Keep a second copy away from the phone and store the passphrase separately. Lost passphrases cannot be reset.
2. Select the downloaded file, enter the passphrase and choose **Verify and preview**. This checks the file, community, server signature and linked records without inserting household data. Compare the displayed counts with the register. An occupied register blocks restoration even when the file is valid.
3. Only for a genuinely empty register on the original installation, review the preview and type the exact community slug within 10 minutes. The server checks the target again and inserts all records in one transaction. Existing records are never replaced. Never delete a register just to enable restoration. If the request times out, check the activity and register before retrying.
4. Verify balances, family relationships, open ceremonies, handover authority and decisions. Review household access before granting it again. Restored access links are revoked and unsent or in-flight invitations move to manual follow-up. Check whether partially sent invitations were already delivered.
5. **Last 50 backup actions** shows server activity, including actor and archive references. Issuance means the server prepared the archive. Verify the downloaded copy to confirm it reached the device. Wrong passphrases fail locally and do not create server activity.

**If a phone is lost**, revoke its sessions and secure the original account. On a trusted replacement, sign in and download fresh encrypted copies of the register and history. If the server still has the data, skip restoration. Changes present only on a missing device cannot be recovered from a server backup. After a server recovery, reconcile any remaining device queues with the restored records before reconnecting them.

### Annual community reports

Select **Family register → Annual reports and comparison** in the administrator portal. Choose online viewing or unlock the encrypted family history on a trusted device. If the history was saved before annual reports were added, select **Sync now** online once. Return to the history screen and expand **Annual reports** to work offline.

Choose the fiscal year starting on Shrawan 1, the BS calendar year starting on Baisakh 1, or the AD year starting on January 1. The comparison shows the selected period and the preceding full period as recorded in the snapshot. A dash in the previous column means no records for that period. Use AD for dates outside the bundled BS table.

- Ceremony date determines the contribution period. Cash collected includes open ceremonies. Only finalized ceremonies count towards gift expenditure and net handover. Goods are grouped by item and unit without assigning prices.
- Household totals include gross cash and goods given and received. Assistance is shown separately using the posting dates of emergency welfare payments and reversals. Applications, reasons and internal notes are excluded.
- Follow-ups list invited households without a contribution for an open ceremony through the snapshot date in Nepal. Giving goods alone counts. Hosts are excluded. Follow-ups are voluntary and do not represent debts.
- Sync before exporting. The six-sheet Excel workbook and print or PDF view use the same synced figures. They include household names and assistance amounts. Keep these files private because the device passphrase does not protect exported copies.

### Community overview

Open the portal and select the community you administer. The overview groups independent households by role and residence using the invitation rules. A household with multiple eligible people counts once. Missing contact records appear under Unknown.

Draft notices stay separate until sagun is confirmed. The calendar uses Bikram Sambat dates and Nepal time. Open a ceremony to check invitations, attendance, contributions, handover and host acknowledgement. Collection progress counts invited households that gave cash or goods, excluding the host. Contributions from outside the invitation list appear separately. There is no fixed contribution target.

Before going offline, open **Open offline overview** and download or refresh the encrypted family tree. Unlock it on the same device to see the last synced figures. Pending local changes are excluded. After reconnecting, sync the recorder and refresh the family tree to update the snapshot.

## Buses and jeeps

Open /ne/explore/transport or /en/explore/transport. In Django admin, add one Transport service per departure and direction. Enter the other endpoint, boarding point, operating days and operator. Use Nepal time and the one-way fare per seat in NPR. Leave the time or fare blank if unconfirmed. Keep private numbers out of public text. Confirm permission again on each save to display a phone number.

Tick Published only after checking with the operator. Listings expire after 30 Nepal calendar days including the verification date. Clear Published to withdraw one sooner. For temporary disruptions, also post a transport report in Ghormu Today.

## Emergency contacts

Open /ne/contact/emergency or /en/contact/emergency. National numbers and the Rasuwa District Police office line live in frontend/content/contact.ts with source links. Check them yearly and whenever a correction arrives. The service worker attempts to save both language pages during installation. The offline fallback also includes the three primary call links. Calls still require phone service.

In Django admin, use Emergency contacts for village listings. Enter a public name, area served, hours, phone number and date checked in Nepal. Confirm permission each time you publish. To remove an entry clear Published. Listings expire after 90 calendar days including the verification day. The API and service worker do not cache these local contacts. A visible directory refreshes every five minutes and when the device reconnects.

## Start here

Install Docker Desktop with Linux containers and Python 3.14, then run from this directory:

```sh
python scripts/tasks.py bootstrap
python scripts/tasks.py dev
```

The first build installs the locked dependencies. Subsequent starts reuse Docker layers and volumes.

| Service | Local address |
| --- | --- |
| Website (Nepali and English) | http://localhost:3010 |
| Site admin | http://localhost:3010/admin |
| Django admin | http://localhost:8010/django-admin/ |
| API documentation | http://localhost:8010/api/schema/swagger-ui/ |
| Readiness | http://localhost:8010/health/ready/ |
| Captured development email | http://localhost:8030 |
| PostgreSQL / Redis | localhost:5440 / localhost:6390 |

Create your administrator interactively:

```sh
python scripts/tasks.py superuser
```

There is no shared or default administrator password. Bootstrap keeps existing configuration and creates fresh secrets for new copies.

The community migrations create Ghale with the family-code prefix `GH`. To grant access, a site superuser opens **Communities** in Django admin, selects Ghale and assigns an existing account under **Administrators**. Community administrators can use ordinary website accounts. New communities use the same register with their own name, Nepali name, slug, code prefix and administrator assignments. Root codes run from `GH001` to `GH100`. A separated household can use a branch such as `GH001-1` linked to its parent.

### Family contribution history and offline use

An assigned administrator opens /portal, selects their community, then chooses a household or the family history link. **View online only** reads the register without saving a history archive. The history shows actual cash contributions, host and contributor, recipient, date, type, and totals. Separated households keep independent records. Filter by Gregorian year or the other household to compare exchanges. A blank amount means no entry was recorded. Gift expenses and net handovers belong to the complete hosted ceremony and appear with the other-household filter cleared. Use **Print or save PDF** for a confidential, watermarked copy. Keep exported files private.

1. On a trusted device with a connection, open the register, install it from the browser menu if supported, and use **Download history**. In an existing ceremony register, unlock and use **Save family history offline**. This downloads the whole assigned community, encrypted in IndexedDB using the device passphrase. Keep it private. A previously downloaded archive can still be read offline after server access changes.
2. Switch off data and reopen /recorder/index.html on that same device and browser. Confirm you can unlock it before going to the ceremony. A history download lets you select an already registered open ceremony offline. Use a single active ceremony per device. New families, new ceremonies and final handover still require a connection.
3. Record only the actual amount. Local pending or disputed amounts are separate from the synced totals. The device keeps its encrypted queue through reloads. When connected, open and unlock with the original account. The app retries pending uploads while open. Use **Sync now** to refresh the full archive and check other devices before final handover. Closing the app pauses sync.
4. Lock the register after use. Removing the device register also removes the history archive. Do this before passing the device to another person, after all entries have synced. Clearing site data, browser eviction or losing the passphrase can lose unsynced entries. A printed or exported copy is outside the encrypted register.

### Household accounts (2.4)

Apply the communities migration `0006_family_accounts` with the backend. Existing accounts start without household access. Each member uses their own verified Ghormu login.

1. Confirm membership directly with the household. In **/portal → Family accounts and requests**, an assigned administrator selects the exact household code, enters the member's verified email and confirms **Grant access**. Check the representative and code, especially for separated households. Each branch requires its own approval.
2. The member signs in, opens **My household passbook** and selects **View online**. Choose a linked household and filter by the other household, year, ceremony or person. Totals show the filtered cash amounts. Use **Receipt → Print or save PDF** for a personal copy.
3. For an open ceremony, members can select **Request correction** under **Ceremony history** and supply a proposed name or amount and a reason. The original stays in force until an assigned administrator approves it. In **Family accounts and requests**, refresh and review all pending requests before handover. Decline outdated requests and ask the member to check the current record. Approvals go into the ceremony audit log.
4. On a private device, use **Save for offline use** with a passphrase of at least ten characters. Bookmark or install `/recorder/family.html`. Test **Unlock saved copy** with data off. The encrypted copy contains all linked households for that login and is separate from the administrator archive. Keep the same login to refresh on reconnect. Use **Lock** after reading and **Remove saved copy** before sharing the device.
5. **Revoke access** ends server access to that household and cancels its pending requests. A successful refresh of the unlocked copy with the original account drops revoked households. A disconnected phone may retain readable records until it refreshes. Exported receipts remain outside the app.

### Household passbook (4.10)

Apply communities migrations 0009_welfare and 0010_passbook in order. The
existing household bookmark and encrypted copy still work. Refresh online
once to add assistance payments to an older copy.

- **Ceremony history** shows payments given and received. The filters and
  totals apply only to ceremony contributions.
- **Assistance received** lists the linked household's payment dates, amounts,
  references and reversals. Reversed payments are excluded from the total.
  Case descriptions, categories and committee notes stay out of the passbook.
- **Correction requests** tracks proposed corrections to ceremony payments.
  An unlocked encrypted copy can queue a request without connectivity.
  Reconnect on the original account or select Refresh. Check requests flagged
  as changed or closed before discarding the local copy. Requests are matched
  by submission ID so retries cannot reopen an already reviewed correction.
  The recorded payment changes only after approval.

The passbook contains no annual dues. Revoked links and their local requests
are removed on the next successful refresh. Keep the passphrase and device
data until queued corrections are confirmed.

### Contribution corrections and audit log (2.3)

Assigned administrators can open a ceremony in the portal and select **Correct** beside a contribution. Check the family code, change the contributor name or amount and enter a reason. The household, ceremony and receipt reference stay fixed. Use **Ceremony audit log** online to review the original entry, each change with its author, time and reason, and the final handover. Older handovers may have no recorded author or time. Reasons remain private to the register and are excluded from receipts and Excel exports.

In the downloaded register, use **Correct contribution**. The phone encrypts the proposed change with the register. For a new offline entry, the original uploads first. Confirmed amounts and receipts update after the server accepts the correction. If another phone changed the same entry or handover has closed, compare the proposal with the server record. **Keep server entry** discards the local proposal. If a change is still needed, start a new correction against the current entry while the ceremony is open.

Before handover, unlock and sync **every recording device**. The portal cannot see another phone's unsent changes. Refresh and review any new revisions, even when the total stayed the same. Finalizing closes the ceremony to corrections. Reissue any affected receipts from the synced register.

Deploy the communities migration 0005 with the backend. On devices with an older recorder, reopen online, reload after the worker updates and use **Sync now** before going offline again.

### Receipts and exports

In the portal, open a ceremony and select **Receipt** beside a synced contribution. The recorder offers the same receipts under **Confirmed receipts** and beside synced family history entries. The reference combines community slug, ceremony ID and household ID, matching the one-contribution-per-household rule. Pending entries can produce only a provisional slip with a device reference. A disputed local entry cannot produce a receipt. The receipt shows the actual contribution before any collective gift deduction.

Use **Print or save PDF** and choose Save as PDF in a supported browser. Check the print preview before sharing. A receipt is for one household. Full registers and history exports are private administrative records. Excel downloads are real .xlsx workbooks with numeric NPR amounts, a summary and a separate handover sheet where applicable. Household exports respect the selected year and counterpart. A filtered exchange never allocates a collective gift cost. Only synced entries go into Excel and ceremony printouts. History printouts mark any pending rows separately.

Offline exports use the last downloaded records. Sync all devices before issuing a final handover. For registers downloaded before the export update, unlock online and select **Sync now** once to retrieve ceremony details. Keep exported files private because they are outside the encrypted register. No upload or external document service is used to create them.

**Using a phone at a ceremony.** While signed in and online, open the ceremony, select **Open offline recorder on this device**, and set a device passphrase. Wait for the ready message. Bookmark `/recorder/index.html` to reopen the downloaded ceremony without a connection. Each browser holds one encrypted ceremony at a time. Keep the passphrase and browser data until all entries are synced. A lost passphrase cannot unlock pending entries.

Entries save on the phone before upload. Reopen and unlock the recorder with a connection to resume syncing, or select **Sync now**. Uploads require the original administrator account and current community access. If two devices enter the same family, compare the local and server entries before discarding a reviewed local entry. Check every device before finalizing handover. A closed ceremony refuses new entries. After all entries are reconciled, remove the device copy to prepare another ceremony.

Optional settings, all in the environment files that bootstrap writes:

- `GOOGLE_MAPS_API_KEY` (frontend): shows Google's 3D view on the map page. Without it the map uses free open data.
- `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` (backend): "Continue with Google" on sign-in.
- `ADMIN_EMAIL` (backend): where contact and support messages are emailed.

## Built with

- **Frontend:** Next.js 16, React 19, TypeScript and Tailwind. MapLibre and CesiumJS for the map, a service worker for offline use, Playwright and axe for browser and accessibility tests.
- **Backend:** Django 6 and Django REST Framework on PostgreSQL, Celery and Redis for background work, an OpenAPI contract in `contracts/openapi`.
- **Accounts:** email registration and verification, password reset, sessions, two-factor sign-in with recovery codes, account deletion and optional Google sign-in. Tokens stay in HttpOnly cookies.
- **Running it:** Docker stacks for development and production, Nginx with TLS, health checks, backups and CI.

## Common commands

```sh
python scripts/tasks.py test
python scripts/tasks.py lint
python scripts/tasks.py migrate
python scripts/tasks.py schema
python scripts/tasks.py logs
python scripts/tasks.py backup
python scripts/tasks.py down
python scripts/tasks.py validate-production
```

`down` preserves database and media volumes. Equivalent `make` targets are included. Production backup uses `python scripts/tasks.py backup --production`.

When you add or replace a photograph in `frontend/public/images/ghormu`, run `node scripts/photo-assets.mjs` from `frontend/` to make its loading placeholder and share card.

Production validation needs the frontend dependencies and Playwright Chromium (`pnpm exec playwright install chromium` in `frontend`). Follow [deployment setup](docs/DEPLOYMENT.md) for the server, TLS, GitHub release settings and backups.

## Structure

```text
backend/apps/public_content/  News, events, projects, archive and map places
backend/apps/contact/         Messages from the contact and feedback forms
backend/apps/users/           Accounts, sign-in and account security
backend/apps/profiles/        Profiles and addresses
backend/core/                 API primitives, languages, security and storage
backend/config/               Settings and routes
frontend/app/[locale]/        The public site, in Nepali and English
frontend/app/(app)/           Sign-in, profile and the site admin
frontend/content/             Page copy in both languages, and the photo list
frontend/components/site/     The public site's components
frontend/lib/                 API clients, languages, dates and helpers
frontend/public/              Photographs, share cards, icons, service worker
infra/                        Docker, Nginx and backups
scripts/                      Bootstrap and the task runner
contracts/openapi/            Generated API contract
docs/                         Architecture, deployment, testing and operations
```

Read [architecture](docs/ARCHITECTURE.md) for how the pieces fit, and [deployment](docs/DEPLOYMENT.md), [testing](docs/TESTING.md) and [operations](docs/OPERATIONS.md) for running it. The [contribution guide](CONTRIBUTING.md) and [security policy](SECURITY.md) apply to anyone working on the code.

The project began from a reusable Next.js and Django starter; [source provenance](docs/PROVENANCE.md) records where its modules came from.
