from django.urls import path

from . import (
    api,
    attendance,
    audit,
    branches,
    contacts,
    dashboard,
    devices,
    genealogy,
    households,
    invitations,
    meetings,
    merges,
    onboarding,
    recovery,
    roles,
    sagun,
    settlements,
    treasury,
    welfare,
)

urlpatterns = [
    path(
        "<slug:slug>/ceremonies/<int:event>/cash-counts/",
        settlements.CashSettlement.as_view(),
    ),
    path("<slug:slug>/tree/merges/", merges.HouseholdMerges.as_view()),
    path("<slug:slug>/ceremonies/<int:event>/devices/", devices.Recorders.as_view()),
    path("<slug:slug>/roles/", roles.Assignments.as_view()),
    path(
        "<slug:slug>/roles/<int:assignment>/revoke/", roles.RevokeAssignment.as_view()
    ),
    path("<slug:slug>/backups/", recovery.Recovery.as_view()),
    path("<slug:slug>/tree/import/", onboarding.ImportHouseholds.as_view()),
    path("<slug:slug>/dashboard/", dashboard.Dashboard.as_view()),
    path(
        "my/households/<int:link>/settlements/<int:event>/acknowledge/",
        households.Acknowledge.as_view(),
    ),
    path("<slug:slug>/tree/attendance/", attendance.Attendance.as_view()),
    path("my/households/<int:link>/reply/", households.Reply.as_view()),
    path("<slug:slug>/tree/contacted/", invitations.Contacted.as_view()),
    path("<slug:slug>/tree/sagun/", sagun.SagunUpdate.as_view()),
    path("<slug:slug>/tree/contacts/", contacts.ContactUpdate.as_view()),
    path("<slug:slug>/tree/delegations/", genealogy.Delegations.as_view()),
    path("<slug:slug>/tree/priorities/", genealogy.HandoverPriorities.as_view()),
    path("<slug:slug>/tree/kinship/", genealogy.Kinship.as_view()),
    path("<slug:slug>/tree/branches/", branches.BranchCreate.as_view()),
    path("<slug:slug>/tree/register/", branches.RegisterHousehold.as_view()),
    path("<slug:slug>/tree/changes/", genealogy.HouseholdChanges.as_view()),
    path("<slug:slug>/tree/", genealogy.FamilyTree.as_view()),
    path("my/welfare/", welfare.MyWelfare.as_view()),
    path("<slug:slug>/welfare/", welfare.Committee.as_view()),
    path("<slug:slug>/welfare/<int:case>/review/", welfare.Review.as_view()),
    path("<slug:slug>/welfare/<int:case>/pay/", welfare.Pay.as_view()),
    path("<slug:slug>/treasury/", treasury.Treasury.as_view()),
    path("<slug:slug>/treasury/fees/", treasury.SetFee.as_view()),
    path("<slug:slug>/treasury/entries/", treasury.PostEntry.as_view()),
    path("<slug:slug>/treasury/handover/", treasury.Reconcile.as_view()),
    path("<slug:slug>/meetings/", meetings.Meetings.as_view()),
    path("<slug:slug>/meetings/<int:meeting>/attendance/", meetings.CheckIn.as_view()),
    path("<slug:slug>/meetings/<int:meeting>/minutes/", meetings.Minutes.as_view()),
    path("<slug:slug>/meetings/<int:meeting>/resolutions/", meetings.Decide.as_view()),
    path(
        "<slug:slug>/meetings/<int:meeting>/resolutions/<int:resolution>/complete/",
        meetings.Complete.as_view(),
    ),
    path("my/households/", households.MyHouseholds.as_view()),
    path(
        "my/households/<int:link>/entries/<int:entry>/requests/",
        households.SubmitProposal.as_view(),
    ),
    path("<slug:slug>/accounts/", households.ManageHouseholds.as_view()),
    path(
        "<slug:slug>/accounts/<int:link>/revoke/", households.RevokeHousehold.as_view()
    ),
    path(
        "<slug:slug>/requests/<int:proposal>/review/",
        households.ReviewProposal.as_view(),
    ),
    path("", api.AssignedCommunities.as_view()),
    path("<slug:slug>/history/", api.CommunityHistory.as_view()),
    path("<slug:slug>/families/", api.Families.as_view()),
    path("<slug:slug>/ceremonies/", api.Ceremonies.as_view()),
    path(
        "<slug:slug>/ceremonies/<int:event>/contributions/", api.Contributions.as_view()
    ),
    path("<slug:slug>/ceremonies/<int:event>/audit/", audit.CeremonyAudit.as_view()),
    path(
        "<slug:slug>/ceremonies/<int:event>/contributions/<int:entry>/corrections/",
        audit.CorrectContribution.as_view(),
    ),
    path("<slug:slug>/ceremonies/<int:event>/handover/", api.Handover.as_view()),
]
