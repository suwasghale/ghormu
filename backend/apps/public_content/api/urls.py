"""
Routes for the public website's content: public reads and staff admin.
"""

from django.urls import path

from apps.public_content.api import admin_views, people, views
from apps.public_content.emergency import EmergencyDirectoryView
from apps.public_content.finance import FinanceRecorder
from apps.public_content.issues import MyIssues
from apps.public_content.proposals import ProposalBoard, ResidentProposals, Vote
from apps.public_content.push import VillageAlerts
from apps.public_content.today import TodayView
from apps.public_content.transport import TransportView

public_urlpatterns = [
    path("finance-recorder/", FinanceRecorder.as_view(), name="finance-recorder"),
    path("proposals/", ProposalBoard.as_view(), name="village-proposals"),
    path("proposals/mine/", ResidentProposals.as_view(), name="resident-proposals"),
    path("proposals/<uuid:id>/vote/", Vote.as_view(), name="proposal-vote"),
    path("alerts/", VillageAlerts.as_view(), name="village-alerts"),
    path("issues/", MyIssues.as_view(), name="my-village-issues"),
    path("emergency/", EmergencyDirectoryView.as_view(), name="emergency"),
    path("transport/", TransportView.as_view(), name="transport"),
    path("today/", TodayView.as_view(), name="today"),
    path("posts/", views.PostListAPIView.as_view(), name="post-list"),
    path("posts/<slug:slug>/", views.PostDetailAPIView.as_view(), name="post-detail"),
    path("events/", views.EventListAPIView.as_view(), name="event-list"),
    path("projects/", views.ProjectListAPIView.as_view(), name="project-list"),
    path("archive/", views.ArchiveListAPIView.as_view(), name="archive-list"),
    path(
        "archive/<slug:slug>/",
        views.ArchiveDetailAPIView.as_view(),
        name="archive-detail",
    ),
    path("places/", views.MapPlaceListAPIView.as_view(), name="place-list"),
    path("home-photos/", views.HomePhotoListAPIView.as_view(), name="home-photo-list"),
    path(
        "culture/",
        views.CultureEntryListAPIView.as_view(),
        name="culture-list",
    ),
    path("team/", people.TeamAPIView.as_view(), name="team"),
    path(
        "contributors/",
        people.ContributorListAPIView.as_view(),
        name="contributor-list",
    ),
    path(
        "contributors/<slug:slug>/",
        people.ContributorDetailAPIView.as_view(),
        name="contributor-detail",
    ),
]

admin_urlpatterns = [
    path("posts/", admin_views.PostAdminListAPIView.as_view(), name="admin-post-list"),
    path(
        "posts/<uuid:id>/",
        admin_views.PostAdminDetailAPIView.as_view(),
        name="admin-post-detail",
    ),
    path(
        "events/", admin_views.EventAdminListAPIView.as_view(), name="admin-event-list"
    ),
    path(
        "events/<uuid:id>/",
        admin_views.EventAdminDetailAPIView.as_view(),
        name="admin-event-detail",
    ),
    path(
        "project-updates/",
        admin_views.ProjectUpdateListAPIView.as_view(),
        name="admin-project-update-list",
    ),
    path(
        "project-updates/<uuid:id>/",
        admin_views.ProjectUpdateDetailAPIView.as_view(),
        name="admin-project-update-detail",
    ),
    path(
        "project-finances/",
        admin_views.FinanceListAPIView.as_view(),
        name="admin-finance-list",
    ),
    path(
        "project-finances/<uuid:id>/",
        admin_views.FinanceDetailAPIView.as_view(),
        name="admin-finance-detail",
    ),
    path(
        "projects/",
        admin_views.ProjectAdminListAPIView.as_view(),
        name="admin-project-list",
    ),
    path(
        "projects/<uuid:id>/",
        admin_views.ProjectAdminDetailAPIView.as_view(),
        name="admin-project-detail",
    ),
    path(
        "archive/",
        admin_views.ArchiveAdminListAPIView.as_view(),
        name="admin-archive-list",
    ),
    path(
        "archive/<uuid:id>/",
        admin_views.ArchiveAdminDetailAPIView.as_view(),
        name="admin-archive-detail",
    ),
    path(
        "places/",
        admin_views.MapPlaceAdminListAPIView.as_view(),
        name="admin-place-list",
    ),
    path(
        "places/<uuid:id>/",
        admin_views.MapPlaceAdminDetailAPIView.as_view(),
        name="admin-place-detail",
    ),
    path(
        "home-photos/",
        admin_views.HomePhotoAdminListAPIView.as_view(),
        name="admin-home-photo-list",
    ),
    path(
        "home-photos/<uuid:id>/",
        admin_views.HomePhotoAdminDetailAPIView.as_view(),
        name="admin-home-photo-detail",
    ),
    path(
        "culture/",
        admin_views.CultureEntryAdminListAPIView.as_view(),
        name="admin-culture-list",
    ),
    path(
        "culture/<uuid:id>/",
        admin_views.CultureEntryAdminDetailAPIView.as_view(),
        name="admin-culture-detail",
    ),
    path(
        "people/",
        admin_views.PersonAdminListAPIView.as_view(),
        name="admin-person-list",
    ),
    path(
        "people/<uuid:id>/",
        admin_views.PersonAdminDetailAPIView.as_view(),
        name="admin-person-detail",
    ),
    path(
        "team-departments/",
        admin_views.DepartmentAdminListAPIView.as_view(),
        name="admin-department-list",
    ),
    path(
        "team-departments/<uuid:id>/",
        admin_views.DepartmentAdminDetailAPIView.as_view(),
        name="admin-department-detail",
    ),
    path(
        "memberships/",
        admin_views.MembershipAdminListAPIView.as_view(),
        name="admin-membership-list",
    ),
    path(
        "memberships/<uuid:id>/",
        admin_views.MembershipAdminDetailAPIView.as_view(),
        name="admin-membership-detail",
    ),
    path(
        "contribution-categories/",
        admin_views.CategoryAdminListAPIView.as_view(),
        name="admin-category-list",
    ),
    path(
        "contribution-categories/<uuid:id>/",
        admin_views.CategoryAdminDetailAPIView.as_view(),
        name="admin-category-detail",
    ),
    path(
        "contributions/",
        admin_views.ContributionAdminListAPIView.as_view(),
        name="admin-contribution-list",
    ),
    path(
        "contributions/<uuid:id>/",
        admin_views.ContributionAdminDetailAPIView.as_view(),
        name="admin-contribution-detail",
    ),
    path(
        "credits/",
        admin_views.CreditAdminListAPIView.as_view(),
        name="admin-credit-list",
    ),
    path(
        "credits/<uuid:id>/",
        admin_views.CreditAdminDetailAPIView.as_view(),
        name="admin-credit-detail",
    ),
]
