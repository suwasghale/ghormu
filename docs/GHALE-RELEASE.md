# Ghale portal release checklist

Keep a private copy of this checklist for the release owner. Leave real names, contact lists, backups and credentials out of Git. The scope is Ghale first, with email invitations only. Attendance and annual membership are outside this pilot.

## 1. Confirm the candidate

- [ ] Record the candidate SHA with `git rev-parse HEAD`. Check the complete pending release with `git diff --stat origin/main...HEAD`. Earlier local commits may include migrations.
- [ ] Before deploying, finish or reconcile every phone with pending entries. Verify a recent infrastructure backup and a separate encrypted community export. A database dump cannot recover a phone's unsynced queue.
- [ ] Confirm the standalone Linux build and PostgreSQL 17 test job pass for this SHA. The concurrent sync test in `backend/tests/test_offline_contributions.py` needs PostgreSQL. SQLite skips it.

## 2. Verify the deployment

After the planned push and the deployment workflow, run these read-only checks in the deployed project directory on the VPS. Compare the first line with the candidate SHA.

```sh
cat .deployment/current-sha
dc() {
  docker compose --env-file deploy/site.env --env-file backend/.env.production -f docker-compose.prod.yml "$@"
}
dc ps
dc exec -T web python manage.py migrate --check
curl -fsS https://ghormu.com/health/ready/
```

- [ ] Sign in at [the Ghale portal](https://ghormu.com/portal?community=ghale&lang=en). Confirm the owner sees Families and More. If only the personal passbook appears, check the signed-in account and the Ghale community's administrators in Django admin.
- [ ] Check a separate collector account sees only its assigned ceremony and cannot open owner backups or another community. Switch language and confirm the community and ceremony stay selected.
- [ ] If the SHA, health, permissions or migrations are wrong, pause registration and invitations. Follow [deployment recovery](DEPLOYMENT.md#backups-and-recovery) before accepting cash.

## 3. Register households with a second reviewer

1. Open **Families → Family setup, import and checks → Family setup guide**. Confirm the branches and distinguish the two Lhapen lines. Start with the 28 main households. Use **Register related households** for linked homes. Use manual codes only to preserve agreed existing codes.
2. Review one branch at a time. Search by code, Cheli name and representative. Count a couple or a parent and co-resident son sharing one contribution once. Distinguish namesakes by branch and relationship. Confirm exemptions before creating invitations.
3. Review the handover order with each host. For a Bhanja's ceremony, check the maternal uncle and eligible relatives in the agreed order. Verify who will be present. Keep a single household record even when several relatives can verify.
4. Reconcile the current count with the paper register. The historic estimate of 110 is a cross-check. The 41/41 split in the rehearsal is fictional. Resolve missing contacts and duplicates before confirming Sagun.

## 4. Train and approve the first ceremony

Use the [bilingual field guide](CEREMONY-PILOT.md) with two actual phones and test accounts in practice mode or isolated staging. Keep outgoing mail disabled during rehearsal.

- [ ] Both collectors can unlock after an offline restart, search in Nepali, record cash and goods, reconnect and resolve a deliberate overlap. Verify one receipt per household. Keep paper receipts available.
- [ ] The owner can reconcile both phones, deduct the gift once, complete handover with the authorized verifier and check the host confirmation. Verify the encrypted file in an isolated recovery environment.
- [ ] Only after actual Sagun, confirm the Nepali date, host exclusion and email waves in order of Bhanja/Bhanji, Cheli, then main Ghale. Expect 109 other households only if all 110 are eligible including the host. Review missing addresses separately.

Record the date, release SHA, phone models, reviewer and decision privately. If receipts disagree, stop digital closure, preserve the phones and reconcile against numbered paper receipts. Resume only after the owner and verifier agree on the totals.
