from django.urls import path

from . import api, audit, households

urlpatterns = [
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
