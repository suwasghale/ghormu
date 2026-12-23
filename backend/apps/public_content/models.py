"""
Content shown on the public website: news and notices, events,
development projects, the digital archive, and the people behind it all
(the team and contributors).

Translatable text is stored as paired columns (``title_ne`` / ``title_en``),
read through ``core.i18n.localized`` so an English visitor sees the Nepali
text rather than nothing when a translation is missing. Nepali is required;
English is optional.

Images are URLs, not files: the admin uploads through
``/api/v1/admin/media/`` and writes the returned address here, so every
model shares one upload path.
"""

from __future__ import annotations

import re
import uuid
from datetime import timedelta
from urllib.parse import parse_qs, urlsplit
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator, RegexValidator
from django.db import models
from django.utils import timezone
from django.utils.text import slugify

from apps.public_content.choices import (
    ArchiveKindChoices,
    ArchiveThemeChoices,
    CreditRoleChoices,
    CultureSectionChoices,
    EventCategoryChoices,
    MapPlaceCategoryChoices,
    PersonKindChoices,
    PostKindChoices,
    ProjectStageChoices,
    RecognitionChoices,
    VillageTopic,
)
from core.content import plain_text, sanitize_html, strip_html
from core.models import PublishableModel, TimeStampedModel, UUIDModel

#: Post slugs that would collide with fixed pages under /updates/.
RESERVED_POST_SLUGS = frozenset({"announcements", "development"})


def validate_media_url(value: str) -> None:
    """
    An uploaded file's address: absolute https, or the site's own
    ``/api/media/`` path that development uploads come back as.
    """

    if not value:
        return

    if value.startswith(("https://", "http://", "/api/media/")):
        return

    raise ValidationError("Enter an https:// address or upload a file.")


_YOUTUBE_ID = re.compile(r"[A-Za-z0-9_-]{11}")


def youtube_id(url: str) -> str:
    """
    The video id in any address YouTube hands out (a watch page, a share
    link, a Short or an embed), or ``""`` when it is not a YouTube video.
    """

    parts = urlsplit(url.strip())
    host = (parts.hostname or "").removeprefix("www.").removeprefix("m.")
    segments = [segment for segment in parts.path.split("/") if segment]
    candidate = ""

    if host == "youtu.be" and segments:
        candidate = segments[0]
    elif host in ("youtube.com", "music.youtube.com", "youtube-nocookie.com"):
        if segments[:1] == ["watch"]:
            candidate = parse_qs(parts.query).get("v", [""])[0]
        elif len(segments) > 1 and segments[0] in ("shorts", "embed", "live"):
            candidate = segments[1]

    return candidate if _YOUTUBE_ID.fullmatch(candidate) else ""


def media_url_field(verbose_name: str = "Image") -> models.CharField:
    return models.CharField(
        max_length=500,
        blank=True,
        validators=[validate_media_url],
        verbose_name=verbose_name,
    )


def unique_slug(instance: models.Model, *sources: str, fallback: str) -> str:
    """
    A slug from the first source that has Latin letters, made unique.

    Nepali titles slugify to nothing, so an untranslated row falls back to
    ``<fallback>-<random>``; an editor can still set a readable one.
    """

    base = next(
        (slugify(source)[:70] for source in sources if slugify(source or "")), ""
    )
    base = base or f"{fallback}-{uuid.uuid4().hex[:8]}"

    model = type(instance)
    candidate = base
    suffix = 2

    while (
        model._default_manager.filter(slug=candidate).exclude(pk=instance.pk).exists()
    ):
        candidate = f"{base}-{suffix}"
        suffix += 1

    return candidate


class ContentModel(UUIDModel, TimeStampedModel, PublishableModel):
    """
    Common columns: identity, timestamps and the publication lifecycle.
    """

    class Meta:
        abstract = True


# =============================================================================
# News and announcements
# =============================================================================


class Post(ContentModel):
    kind = models.CharField(
        max_length=20,
        choices=PostKindChoices.choices,
        default=PostKindChoices.NEWS,
        db_index=True,
        verbose_name="Kind",
    )

    slug = models.SlugField(
        max_length=80,
        unique=True,
        blank=True,
        help_text=(
            "Part of the address: /updates/<slug>. "
            "Filled in from the English title when left empty."
        ),
        verbose_name="Slug",
    )

    title_ne = models.CharField(max_length=200, verbose_name="Title (Nepali)")
    title_en = models.CharField(
        max_length=200, blank=True, verbose_name="Title (English)"
    )

    summary_ne = models.TextField(
        max_length=400, blank=True, verbose_name="Summary (Nepali)"
    )
    summary_en = models.TextField(
        max_length=400, blank=True, verbose_name="Summary (English)"
    )

    body_ne = models.TextField(blank=True, verbose_name="Body (Nepali)")
    body_en = models.TextField(blank=True, verbose_name="Body (English)")

    image_url = media_url_field()

    #: A PDF to download, such as meeting minutes.
    attachment_url = media_url_field("Attachment")

    is_pinned = models.BooleanField(
        default=False,
        help_text="Pinned posts stay at the top of their list.",
        verbose_name="Pinned",
    )

    class Meta:
        ordering = ("-is_pinned", "-published_at")
        verbose_name = "post"
        verbose_name_plural = "posts"

    def __str__(self) -> str:
        return self.title_en or self.title_ne

    @property
    def detail_path(self) -> str:
        return f"/updates/{self.slug}"

    def clean(self) -> None:
        super().clean()

        if self.slug in RESERVED_POST_SLUGS:
            raise ValidationError(
                {
                    "slug": (
                        "This address is used by another page. Choose a different slug."
                    )
                }
            )

    def save(self, *args, **kwargs):
        # Stored clean, so no consumer can serve a script an editor pasted.
        self.body_ne = sanitize_html(self.body_ne)
        self.body_en = sanitize_html(self.body_en)
        self.summary_ne = strip_html(self.summary_ne)
        self.summary_en = strip_html(self.summary_en)

        if not self.slug or self.slug in RESERVED_POST_SLUGS:
            self.slug = unique_slug(self, self.slug, self.title_en, fallback="post")

        super().save(*args, **kwargs)


# =============================================================================
# Events
# =============================================================================


class Event(ContentModel):
    category = models.CharField(
        max_length=20,
        choices=EventCategoryChoices.choices,
        default=EventCategoryChoices.COMMUNITY,
        db_index=True,
        verbose_name="Category",
    )

    title_ne = models.CharField(max_length=200, verbose_name="Title (Nepali)")
    title_en = models.CharField(
        max_length=200, blank=True, verbose_name="Title (English)"
    )

    description_ne = models.TextField(
        max_length=2000, blank=True, verbose_name="Description (Nepali)"
    )
    description_en = models.TextField(
        max_length=2000, blank=True, verbose_name="Description (English)"
    )

    location_ne = models.CharField(
        max_length=200, blank=True, verbose_name="Place (Nepali)"
    )
    location_en = models.CharField(
        max_length=200, blank=True, verbose_name="Place (English)"
    )

    starts_on = models.DateField(db_index=True, verbose_name="Starts on")
    ends_on = models.DateField(
        null=True,
        blank=True,
        help_text="Leave empty for a one-day event.",
        verbose_name="Ends on",
    )

    image_url = media_url_field()

    class Meta:
        ordering = ("starts_on",)
        verbose_name = "event"
        verbose_name_plural = "events"

    def __str__(self) -> str:
        return self.title_en or self.title_ne

    @property
    def last_day(self):
        return self.ends_on or self.starts_on

    def clean(self) -> None:
        super().clean()

        if self.ends_on and self.starts_on and self.ends_on < self.starts_on:
            raise ValidationError({"ends_on": "An event cannot end before it starts."})

    def save(self, *args, **kwargs):
        self.description_ne = plain_text(self.description_ne)
        self.description_en = plain_text(self.description_en)
        super().save(*args, **kwargs)


# =============================================================================
# Development projects
# =============================================================================


class Project(ContentModel):
    stage = models.CharField(
        max_length=20,
        choices=ProjectStageChoices.choices,
        default=ProjectStageChoices.PLANNED,
        db_index=True,
        verbose_name="Stage",
    )

    title_ne = models.CharField(max_length=200, verbose_name="Title (Nepali)")
    title_en = models.CharField(
        max_length=200, blank=True, verbose_name="Title (English)"
    )

    summary_ne = models.TextField(
        max_length=2000, blank=True, verbose_name="Summary (Nepali)"
    )
    summary_en = models.TextField(
        max_length=2000, blank=True, verbose_name="Summary (English)"
    )

    funding_ne = models.CharField(
        max_length=200,
        blank=True,
        help_text="Who pays for it, e.g. the rural municipality or the community.",
        verbose_name="Funding (Nepali)",
    )
    funding_en = models.CharField(
        max_length=200, blank=True, verbose_name="Funding (English)"
    )

    budget_npr = models.PositiveBigIntegerField(
        null=True,
        blank=True,
        help_text="Total budget in rupees. Leave empty if not public.",
        verbose_name="Budget (NPR)",
    )

    spent_npr = models.PositiveBigIntegerField(
        blank=True,
        null=True,
        verbose_name="Cumulative spending (NPR)",
        validators=[MaxValueValidator(9007199254740991)],
    )
    spending_as_of = models.DateField(blank=True, null=True)
    spending_source = models.CharField(
        max_length=200,
        blank=True,
        help_text=(
            "Public reference, such as a dated municipal report. No private details."
        ),
    )

    def clean(self):
        super().clean()
        self.spending_source = self.spending_source.strip()
        if self.spent_npr is None:
            if self.spending_as_of or self.spending_source:
                raise ValidationError(
                    {"spent_npr": "Enter spending, or clear the date and source."}
                )
            return
        errors = {}
        if not self.spending_source:
            errors["spending_source"] = "Provide the public source for this amount."
        if not self.spending_as_of or self.spending_as_of > nepal_today():
            errors["spending_as_of"] = (
                "Enter a reporting date no later than today in Nepal."
            )
        if errors:
            raise ValidationError(errors)

    progress = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(0), MaxValueValidator(100)],
        help_text="Percent complete, 0–100.",
        verbose_name="Progress",
    )

    started_on = models.DateField(null=True, blank=True, verbose_name="Started on")
    completed_on = models.DateField(null=True, blank=True, verbose_name="Completed on")

    image_url = media_url_field()

    class Meta:
        ordering = ("stage", "-started_on")
        verbose_name = "project"
        verbose_name_plural = "projects"

    def __str__(self) -> str:
        return self.title_en or self.title_ne

    def save(self, *args, **kwargs):
        self.summary_ne = plain_text(self.summary_ne)
        self.summary_en = plain_text(self.summary_en)

        if self.stage == ProjectStageChoices.COMPLETED and self.progress is None:
            self.progress = 100

        super().save(*args, **kwargs)


# =============================================================================
# Digital archive
# =============================================================================


class ArchiveItem(ContentModel):
    """
    One photograph, film, sound recording, document, map or satellite view.

    A film stays on YouTube, where whoever made it published it; the item
    holds its address. Recordings and documents are uploaded files.

    A date is often only approximately known, so it is stored twice: a
    ``year`` to sort and group by decade, and a free-text label to show
    ("around 2045 BS", "1990s").

    People appear in old photographs who never agreed to be on a website.
    ``consent_confirmed`` must be ticked before an item can be published.
    """

    kind = models.CharField(
        max_length=20,
        choices=ArchiveKindChoices.choices,
        default=ArchiveKindChoices.PHOTO,
        db_index=True,
        verbose_name="Kind",
    )

    theme = models.CharField(
        max_length=20,
        choices=ArchiveThemeChoices.choices,
        blank=True,
        help_text="What it is about. Sorts songs and dances on the songs page.",
        verbose_name="About",
    )

    slug = models.SlugField(
        max_length=80,
        unique=True,
        blank=True,
        help_text="Part of the address: /about/archive/<slug>.",
        verbose_name="Slug",
    )

    title_ne = models.CharField(max_length=200, verbose_name="Title (Nepali)")
    title_en = models.CharField(
        max_length=200, blank=True, verbose_name="Title (English)"
    )

    description_ne = models.TextField(
        max_length=4000, blank=True, verbose_name="Story (Nepali)"
    )
    description_en = models.TextField(
        max_length=4000, blank=True, verbose_name="Story (English)"
    )

    year = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1800), MaxValueValidator(2200)],
        help_text="Gregorian year, exact or best guess. Used for sorting and decades.",
        verbose_name="Year (AD)",
    )

    date_label_ne = models.CharField(
        max_length=100,
        blank=True,
        help_text='How to show the date, e.g. "करिब २०४५ साल".',
        verbose_name="Date shown (Nepali)",
    )
    date_label_en = models.CharField(
        max_length=100, blank=True, verbose_name="Date shown (English)"
    )

    place_ne = models.CharField(
        max_length=200, blank=True, verbose_name="Place (Nepali)"
    )
    place_en = models.CharField(
        max_length=200, blank=True, verbose_name="Place (English)"
    )

    credit = models.CharField(
        max_length=300,
        blank=True,
        help_text=(
            "Who gave or took it, or the required credit line, e.g. "
            '"Imagery: Google, Maxar Technologies".'
        ),
        verbose_name="Credit",
    )

    image_url = media_url_field()

    video_url = models.URLField(
        max_length=300,
        blank=True,
        help_text="The film's YouTube address.",
        verbose_name="YouTube link",
    )

    file_url = media_url_field("Recording or PDF")

    consent_confirmed = models.BooleanField(
        default=False,
        help_text="The owner, and anyone recognisable in it, agreed to publication.",
        verbose_name="Permission confirmed",
    )

    class Meta:
        ordering = ("year", "created_at")
        verbose_name = "archive item"
        verbose_name_plural = "archive items"

    def __str__(self) -> str:
        return self.title_en or self.title_ne

    @property
    def detail_path(self) -> str:
        return f"/about/archive/{self.slug}"

    def clean(self) -> None:
        super().clean()

        errors = {}

        if self.status == "published" and not self.consent_confirmed:
            errors["consent_confirmed"] = "Confirm permission before publishing."

        if self.video_url and not youtube_id(self.video_url):
            errors["video_url"] = "Paste the address of one YouTube video."

        # A draft may still be waiting for its film or its recording.
        if self.status == "published":
            if self.kind == ArchiveKindChoices.VIDEO and not self.video_url:
                errors["video_url"] = "Add the YouTube link before publishing."

            if self.kind == ArchiveKindChoices.AUDIO and not self.file_url:
                errors["file_url"] = "Upload the recording before publishing."

        if self.kind == ArchiveKindChoices.SATELLITE and not self.credit:
            errors["credit"] = "Satellite images must carry their credit line."

        if self.kind == ArchiveKindChoices.SATELLITE and not self.year:
            errors["year"] = "Satellite images need the year they were captured."

        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        self.description_ne = plain_text(self.description_ne)
        self.description_en = plain_text(self.description_en)

        if not self.slug:
            self.slug = unique_slug(self, self.title_en, fallback="item")

        super().save(*args, **kwargs)


# =============================================================================
# Village map
# =============================================================================

#: A box of about 10 km around the village centre. A point outside it is
#: almost always a typing mistake or latitude and longitude swapped.
VILLAGE_BOUNDS = {"latitude": (27.97, 28.06), "longitude": (85.20, 85.31)}


class MapPlace(ContentModel):
    """
    A public place pinned on the 3D village map: a gompa, the school, a
    water tap, a viewpoint. Never a private home.

    Coordinates are WGS84 decimal degrees, as Google Maps copies them;
    six decimals is about 10 cm, finer than any phone's GPS.
    """

    category = models.CharField(
        max_length=20,
        choices=MapPlaceCategoryChoices.choices,
        default=MapPlaceCategoryChoices.OTHER,
        db_index=True,
        verbose_name="Category",
    )

    name_ne = models.CharField(max_length=120, verbose_name="Name (Nepali)")
    name_en = models.CharField(
        max_length=120, blank=True, verbose_name="Name (English)"
    )

    description_ne = models.TextField(
        max_length=600, blank=True, verbose_name="Description (Nepali)"
    )
    description_en = models.TextField(
        max_length=600, blank=True, verbose_name="Description (English)"
    )

    latitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        help_text="The first number Google Maps copies, e.g. 28.010270.",
        verbose_name="Latitude",
    )
    longitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        help_text="The second number, e.g. 85.254317.",
        verbose_name="Longitude",
    )

    image_url = media_url_field()

    sort_order = models.PositiveSmallIntegerField(
        default=0,
        help_text="Lower numbers come first in the list beside the map.",
        verbose_name="Order",
    )

    class Meta:
        ordering = ("sort_order", "name_ne")
        verbose_name = "map place"
        verbose_name_plural = "map places"

    def __str__(self) -> str:
        return self.name_en or self.name_ne

    def clean(self) -> None:
        super().clean()

        errors = {}

        for axis in ("latitude", "longitude"):
            value = getattr(self, axis)
            low, high = VILLAGE_BOUNDS[axis]

            if value is not None and not low <= value <= high:
                errors[axis] = (
                    f"This is not near Ghormu ({low}–{high}). "
                    "Check the number, and that latitude and longitude are not swapped."
                )

        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        self.description_ne = plain_text(self.description_ne)
        self.description_en = plain_text(self.description_en)
        super().save(*args, **kwargs)


# =============================================================================
# Home page photos
# =============================================================================


class HomePhoto(ContentModel):
    """
    A photograph at the top of the home page.

    While at least one is published they are shown, in order, instead of the
    photographs that came with the site.
    """

    image_url = media_url_field("Photo")

    alt_ne = models.CharField(
        max_length=200,
        help_text="What the photo shows, read aloud to people who cannot see it.",
        verbose_name="What it shows (Nepali)",
    )
    alt_en = models.CharField(
        max_length=200, blank=True, verbose_name="What it shows (English)"
    )

    credit = models.CharField(
        max_length=120,
        help_text="Who took or gave the photo. Shown on it.",
        verbose_name="Credit",
    )

    sort_order = models.PositiveSmallIntegerField(
        default=0,
        help_text="The lowest number is the photo visitors see first.",
        verbose_name="Order",
    )

    class Meta:
        ordering = ("sort_order", "created_at")
        verbose_name = "home page photo"
        verbose_name_plural = "home page photos"

    def __str__(self) -> str:
        return self.alt_en or self.alt_ne

    def clean(self) -> None:
        super().clean()

        if self.status == "published" and not self.image_url:
            raise ValidationError({"image_url": "Add the photo before publishing."})


class CultureEntry(ContentModel):
    """
    One item on the Customs and festivals page: a life ceremony, a festival,
    a community or a piece of living heritage.
    """

    section = models.CharField(
        max_length=20,
        choices=CultureSectionChoices.choices,
        db_index=True,
        help_text="Which list on the page it belongs to.",
        verbose_name="Section",
    )

    name_ne = models.CharField(max_length=120, verbose_name="Name (Nepali)")
    name_en = models.CharField(
        max_length=120, blank=True, verbose_name="Name (English)"
    )
    name_tamang = models.CharField(
        max_length=120,
        blank=True,
        help_text="What it is called in Tamang. Shown in both languages.",
        verbose_name="Name in Tamang",
    )

    description_ne = models.TextField(
        max_length=1000, verbose_name="Description (Nepali)"
    )
    description_en = models.TextField(
        max_length=1000, blank=True, verbose_name="Description (English)"
    )

    sort_order = models.PositiveSmallIntegerField(
        default=0,
        help_text="Lower numbers come first.",
        verbose_name="Order",
    )

    class Meta:
        ordering = ("sort_order", "created_at")
        verbose_name = "culture page entry"
        verbose_name_plural = "culture page entries"

    def __str__(self) -> str:
        return self.name_en or self.name_ne


# =============================================================================
# People: the team, and everyone who contributed
# =============================================================================


def _order_field(
    help_text: str = "Lower numbers come first.",
) -> models.PositiveSmallIntegerField:
    return models.PositiveSmallIntegerField(
        default=0, help_text=help_text, verbose_name="Order"
    )


class Person(ContentModel):
    """
    Someone the site thanks or introduces: a team member, a contributor, or
    both. Not a login account; nobody has to register to be credited.

    ``recognition`` is the person's own choice of how to be acknowledged, and
    every public query honours it (see selectors). Naming someone publicly
    also needs ``consent_confirmed``.
    """

    slug = models.SlugField(
        max_length=80,
        unique=True,
        blank=True,
        help_text="Part of the address: /about/contributors/<slug>.",
        verbose_name="Slug",
    )

    kind = models.CharField(
        max_length=20,
        choices=PersonKindChoices.choices,
        default=PersonKindChoices.PERSON,
        verbose_name="Kind",
    )

    name_ne = models.CharField(max_length=150, verbose_name="Name (Nepali)")
    name_en = models.CharField(
        max_length=150, blank=True, verbose_name="Name (English)"
    )

    photo_url = media_url_field("Photo")

    bio_ne = models.TextField(
        max_length=2000, blank=True, verbose_name="About (Nepali)"
    )
    bio_en = models.TextField(
        max_length=2000, blank=True, verbose_name="About (English)"
    )

    website_url = models.URLField(blank=True, verbose_name="Website")
    facebook_url = models.URLField(blank=True, verbose_name="Facebook")
    youtube_url = models.URLField(blank=True, verbose_name="YouTube")

    recognition = models.CharField(
        max_length=20,
        choices=RecognitionChoices.choices,
        default=RecognitionChoices.NAMED,
        help_text="How this person asked to be acknowledged.",
        verbose_name="Recognition",
    )

    consent_confirmed = models.BooleanField(
        default=False,
        help_text=(
            "They agreed to be named on the website, with this photo and these links."
        ),
        verbose_name="Permission confirmed",
    )

    sort_order = _order_field()

    class Meta:
        ordering = ("sort_order", "name_ne")
        verbose_name = "person"
        verbose_name_plural = "people"

    def __str__(self) -> str:
        return self.name_en or self.name_ne

    @property
    def is_named(self) -> bool:
        return self.recognition in (
            RecognitionChoices.NAMED,
            RecognitionChoices.NAME_ONLY,
        )

    def clean(self) -> None:
        super().clean()

        if self.status == "published" and self.is_named and not self.consent_confirmed:
            raise ValidationError(
                {
                    "consent_confirmed": (
                        "Confirm they agreed to be named before publishing."
                    )
                }
            )

    def save(self, *args, **kwargs):
        self.bio_ne = plain_text(self.bio_ne)
        self.bio_en = plain_text(self.bio_en)

        if not self.slug:
            self.slug = unique_slug(self, self.name_en, fallback="person")

        super().save(*args, **kwargs)


class TeamDepartment(UUIDModel, TimeStampedModel):
    """A group within the team. One with no current member is not shown."""

    slug = models.SlugField(max_length=60, unique=True, verbose_name="Slug")
    name_ne = models.CharField(max_length=120, verbose_name="Name (Nepali)")
    name_en = models.CharField(
        max_length=120, blank=True, verbose_name="Name (English)"
    )
    sort_order = _order_field()

    class Meta:
        ordering = ("sort_order", "name_ne")
        verbose_name = "team department"
        verbose_name_plural = "team departments"

    def __str__(self) -> str:
        return self.name_en or self.name_ne


class TeamMembership(UUIDModel, TimeStampedModel):
    """
    One role one person holds in one department. A person can hold several;
    with an end date the role shows among former members.
    """

    person = models.ForeignKey(
        Person,
        on_delete=models.CASCADE,
        related_name="memberships",
        verbose_name="Person",
    )
    department = models.ForeignKey(
        TeamDepartment,
        on_delete=models.PROTECT,
        related_name="memberships",
        verbose_name="Department",
    )

    title_ne = models.CharField(max_length=150, verbose_name="Role (Nepali)")
    title_en = models.CharField(
        max_length=150, blank=True, verbose_name="Role (English)"
    )

    duties_ne = models.TextField(
        max_length=1000, blank=True, verbose_name="What they do (Nepali)"
    )
    duties_en = models.TextField(
        max_length=1000, blank=True, verbose_name="What they do (English)"
    )

    started_on = models.DateField(verbose_name="Started on")
    ended_on = models.DateField(
        null=True,
        blank=True,
        help_text="Leave empty while they are in this role.",
        verbose_name="Ended on",
    )

    is_public = models.BooleanField(default=True, verbose_name="Show on the team page")

    sort_order = _order_field()

    class Meta:
        ordering = ("department__sort_order", "sort_order", "started_on")
        verbose_name = "team membership"
        verbose_name_plural = "team memberships"

    def __str__(self) -> str:
        return f"{self.person} · {self.title_en or self.title_ne}"

    def clean(self) -> None:
        super().clean()

        if self.ended_on and self.started_on and self.ended_on < self.started_on:
            raise ValidationError(
                {"ended_on": "The end date is before the start date."}
            )

    def save(self, *args, **kwargs):
        self.duties_ne = plain_text(self.duties_ne)
        self.duties_en = plain_text(self.duties_en)
        super().save(*args, **kwargs)


class ContributionCategory(UUIDModel, TimeStampedModel):
    """A kind of contribution: photographs, songs, money, time. Editable."""

    slug = models.SlugField(max_length=60, unique=True, verbose_name="Slug")
    name_ne = models.CharField(max_length=120, verbose_name="Name (Nepali)")
    name_en = models.CharField(
        max_length=120, blank=True, verbose_name="Name (English)"
    )
    sort_order = _order_field()

    class Meta:
        ordering = ("sort_order", "name_ne")
        verbose_name = "contribution category"
        verbose_name_plural = "contribution categories"

    def __str__(self) -> str:
        return self.name_en or self.name_ne


class Contribution(ContentModel):
    """
    Something given to Ghormu's record: a set of photographs, a recording,
    a story, help with the work. Its people are credited through
    ``ContributionCredit``, each in their own role.
    """

    title_ne = models.CharField(max_length=200, verbose_name="Title (Nepali)")
    title_en = models.CharField(
        max_length=200, blank=True, verbose_name="Title (English)"
    )

    description_ne = models.TextField(
        max_length=2000, blank=True, verbose_name="Description (Nepali)"
    )
    description_en = models.TextField(
        max_length=2000, blank=True, verbose_name="Description (English)"
    )

    category = models.ForeignKey(
        ContributionCategory,
        on_delete=models.PROTECT,
        related_name="contributions",
        verbose_name="Category",
    )

    year = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1800), MaxValueValidator(2200)],
        help_text="Gregorian year it was given, exact or best guess.",
        verbose_name="Year (AD)",
    )
    date_label_ne = models.CharField(
        max_length=100, blank=True, verbose_name="Date shown (Nepali)"
    )
    date_label_en = models.CharField(
        max_length=100, blank=True, verbose_name="Date shown (English)"
    )

    archive_item = models.ForeignKey(
        ArchiveItem,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="contributions",
        help_text=(
            "The archive item this became, if any: its page will credit these people."
        ),
        verbose_name="Archive item",
    )

    class Meta:
        ordering = ("-year", "-created_at")
        verbose_name = "contribution"
        verbose_name_plural = "contributions"

    def __str__(self) -> str:
        return self.title_en or self.title_ne

    def save(self, *args, **kwargs):
        self.description_ne = plain_text(self.description_ne)
        self.description_en = plain_text(self.description_en)
        super().save(*args, **kwargs)


class ContributionCredit(UUIDModel, TimeStampedModel):
    """One person's part in one contribution."""

    contribution = models.ForeignKey(
        Contribution,
        on_delete=models.CASCADE,
        related_name="credits",
        verbose_name="Contribution",
    )
    person = models.ForeignKey(
        Person, on_delete=models.CASCADE, related_name="credits", verbose_name="Person"
    )
    role = models.CharField(
        max_length=20,
        choices=CreditRoleChoices.choices,
        default=CreditRoleChoices.CONTRIBUTOR,
        verbose_name="Role",
    )
    show_publicly = models.BooleanField(
        default=True,
        help_text="Untick to record the credit without showing it.",
        verbose_name="Show publicly",
    )
    sort_order = _order_field()

    class Meta:
        ordering = ("sort_order", "created_at")
        constraints = [
            models.UniqueConstraint(
                fields=("contribution", "person", "role"), name="unique_credit_per_role"
            )
        ]
        verbose_name = "credit"
        verbose_name_plural = "credits"

    def __str__(self) -> str:
        return f"{self.person} · {self.get_role_display()} · {self.contribution}"


class VillageUpdate(models.Model):
    class Level(models.TextChoices):
        NORMAL = "normal", "Open / operating"
        LIMITED = "limited", "Caution / limited"
        STOPPED = "stopped", "Blocked / unavailable"

    topic = models.CharField(max_length=12, choices=VillageTopic, unique=True)
    level = models.CharField(max_length=10, choices=Level)
    note_ne = models.CharField("Public details in Nepali", max_length=320)
    note_en = models.CharField("Public details in English", max_length=320, blank=True)
    checked_at = models.DateTimeField(
        help_text="When confirmed in Nepal local time. Recheck before extending."
    )
    valid_hours = models.PositiveSmallIntegerField(
        default=6, validators=[MinValueValidator(1), MaxValueValidator(24)]
    )
    published = models.BooleanField(default=False)

    class Meta:
        ordering = ("topic",)

    def __str__(self):
        return self.get_topic_display()

    @property
    def expires_at(self):
        return self.checked_at + timedelta(hours=self.valid_hours)


def nepal_today():
    return timezone.localdate(timezone=ZoneInfo("Asia/Kathmandu"))


class TransportService(models.Model):
    """One recurring departure in one direction. Times are Nepal wall time."""

    class Direction(models.TextChoices):
        TO = "to", "To Ghormu"
        FROM = "from", "From Ghormu"

    class Vehicle(models.TextChoices):
        BUS = "bus", "Bus"
        JEEP = "jeep", "Jeep"

    operator = models.CharField(max_length=100)
    vehicle = models.CharField(max_length=5, choices=Vehicle)
    direction = models.CharField(max_length=4, choices=Direction)
    stop_ne = models.CharField("Other endpoint (Nepali)", max_length=120)
    stop_en = models.CharField("Other endpoint (English)", max_length=120, blank=True)
    pickup_ne = models.CharField("Boarding point (Nepali)", max_length=160)
    pickup_en = models.CharField("Boarding point (English)", max_length=160, blank=True)
    departure = models.TimeField(
        blank=True,
        null=True,
        help_text="Nepal time. Leave blank for flexible departures.",
    )
    weekdays = models.CharField(
        max_length=7, default="0123456", validators=[RegexValidator(r"^[0-6]+\Z")]
    )
    fare_npr = models.PositiveIntegerField(
        null=True,
        blank=True,
        help_text="One-way fare per seat in NPR. Leave blank if unknown.",
    )
    phone = models.CharField(
        blank=True,
        max_length=16,
        validators=[
            RegexValidator(
                r"^\+?[0-9]{7,15}\Z", "Use digits with an optional leading +."
            )
        ],
    )
    phone_consent = models.BooleanField(
        default=False, help_text="Operator authorizes publication of this number."
    )
    verified_on = models.DateField(
        help_text=(
            "Date confirmed with the operator. "
            "Published for 30 days including this day."
        )
    )
    published = models.BooleanField(default=False)

    class Meta:
        ordering = (
            "direction",
            models.F("departure").asc(nulls_last=True),
            "operator",
            "pk",
        )

    def __str__(self):
        return f"{self.operator} · {self.get_direction_display()} · {self.stop_ne}"

    def clean(self):
        super().clean()
        if self.verified_on and self.verified_on > nepal_today():
            raise ValidationError({"verified_on": "Choose today or an earlier date."})
        if self.phone_consent and not self.phone:
            raise ValidationError(
                {"phone": "Enter the approved number or clear consent."}
            )


class EmergencyContact(models.Model):
    """Local listings are separate from the permanent national helplines."""

    class Service(models.TextChoices):
        HEALTH = "health", "Health post or hospital"
        AMBULANCE = "ambulance", "Ambulance"
        RESCUE = "rescue", "Rescue or disaster response"
        POLICE = "police", "Police"
        WARD = "ward", "Ward office"
        COMMUNITY = "community", "Community contact"

    service = models.CharField(max_length=12, choices=Service)
    name_ne = models.CharField("Public name (Nepali)", max_length=120)
    name_en = models.CharField("Public name (English)", max_length=120, blank=True)
    details_ne = models.CharField("Area and hours (Nepali)", max_length=180)
    details_en = models.CharField(
        "Area and hours (English)", max_length=180, blank=True
    )
    phone = models.CharField(
        max_length=16,
        validators=[
            RegexValidator(
                r"^\+?[0-9]{7,15}\Z", "Use digits with an optional leading +."
            )
        ],
    )
    verified_on = models.DateField(
        help_text="Confirm again after 90 days, including this date."
    )
    permission_confirmed = models.BooleanField(default=False)
    published = models.BooleanField(default=False)

    class Meta:
        ordering = ("service", "name_ne", "pk")

    def __str__(self):
        return self.name_ne

    def clean(self):
        super().clean()
        if self.verified_on and self.verified_on > nepal_today():
            raise ValidationError(
                {"verified_on": "Verification cannot be in the future."}
            )
        if self.published and not self.permission_confirmed:
            raise ValidationError(
                {"permission_confirmed": "Confirm permission before publishing."}
            )


class VillageIssue(models.Model):
    class Review(models.TextChoices):
        PENDING = "pending", "Awaiting review"
        VERIFIED = "verified", "Verified"
        DISMISSED = "dismissed", "Dismissed"
        RESOLVED = "resolved", "Resolved"

    reporter = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    submission_id = models.UUIDField()
    topic = models.CharField(max_length=12, choices=VillageTopic)
    location = models.CharField(max_length=120)
    details = models.CharField(max_length=600)
    observed_at = models.DateTimeField()
    submitted_at = models.DateTimeField(auto_now_add=True)
    review = models.CharField(max_length=10, choices=Review, default=Review.PENDING)
    reviewed_at = models.DateTimeField(null=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, related_name="+", on_delete=models.SET_NULL
    )

    class Meta:
        ordering = ["-submitted_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["reporter", "submission_id"], name="unique_village_issue"
            )
        ]

    def __str__(self):
        return f"{self.get_topic_display()} · {self.location}"


class VillageSubscription(models.Model):
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    endpoint = models.CharField(max_length=1500, unique=True)
    p256dh = models.CharField(max_length=87)
    auth = models.CharField(max_length=22)
    locale = models.CharField(max_length=2)
    topics = models.JSONField(default=list)
    delivered = models.JSONField(default=dict)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Village alerts #{self.pk}"


class ProjectFinance(ContentModel):
    class EntryType(models.TextChoices):
        FUNDING = "funding", "Funding received"
        EXPENSE = "expense", "Expenditure"
        REPORT = "report", "Cumulative spending report"

    project = models.ForeignKey(
        Project, on_delete=models.PROTECT, related_name="finance_entries"
    )
    entry_type = models.CharField(max_length=12, choices=EntryType)
    recorded_on = models.DateField()
    reference = models.CharField(max_length=100)
    description_ne = models.CharField(max_length=300)
    description_en = models.CharField(max_length=300, blank=True)
    source_ne = models.CharField(max_length=200)
    source_en = models.CharField(max_length=200, blank=True)
    amount_npr = models.PositiveBigIntegerField(
        validators=[MaxValueValidator(9007199254740991)]
    )
    document_url = media_url_field("Public PDF")

    class Meta:
        ordering = ("-recorded_on", "reference")
        constraints = [
            models.UniqueConstraint(
                fields=["project", "reference"], name="project_finance_reference"
            ),
            models.CheckConstraint(
                condition=models.Q(amount_npr__gt=0) | models.Q(entry_type="report"),
                name="positive_project_transaction",
            ),
        ]

    def __str__(self):
        return f"{self.reference} · {self.description_ne}"

    def clean(self):
        super().clean()
        errors = {}
        if self.recorded_on and self.recorded_on > nepal_today():
            errors["recorded_on"] = "Use a date no later than today in Nepal."
        if self.amount_npr == 0 and self.entry_type != self.EntryType.REPORT:
            errors["amount_npr"] = "Transactions must be above zero."
        if self.document_url:
            try:
                parts = urlsplit(self.document_url)
                permitted = (
                    parts.scheme == "https" and parts.hostname and not parts.username
                ) or self.document_url.startswith("/api/media/")
                if not permitted or not parts.path.lower().endswith(".pdf"):
                    errors["document_url"] = (
                        "Use a public HTTPS PDF or an uploaded PDF."
                    )
            except ValueError:
                errors["document_url"] = "Enter a valid PDF address."
        if errors:
            raise ValidationError(errors)


class ProjectUpdate(ContentModel):
    class UpdateType(models.TextChoices):
        PROGRESS = "progress", "Progress"
        MILESTONE = "milestone", "Milestone"
        DELAY = "delay", "Delay"
        RESUMED = "resumed", "Work resumed"

    project = models.ForeignKey(
        Project, on_delete=models.PROTECT, related_name="updates"
    )
    update_type = models.CharField(max_length=12, choices=UpdateType)
    recorded_on = models.DateField()
    title_ne = models.CharField(max_length=160)
    title_en = models.CharField(max_length=160, blank=True)
    details_ne = models.TextField(max_length=1500)
    details_en = models.TextField(max_length=1500, blank=True)
    progress = models.PositiveSmallIntegerField(
        null=True, blank=True, validators=[MaxValueValidator(100)]
    )
    target_date = models.DateField(null=True, blank=True)
    photo_url = media_url_field("Photo on the update date")
    before_url = media_url_field("Earlier comparison photo")
    before_date = models.DateField(null=True, blank=True)
    consent_confirmed = models.BooleanField(default=False)

    class Meta:
        ordering = ("-recorded_on", "-created_at", "pk")

    def __str__(self):
        return f"{self.recorded_on} · {self.title_ne}"

    def clean(self):
        super().clean()
        errors = {}
        if self.recorded_on and self.recorded_on > nepal_today():
            errors["recorded_on"] = (
                "Use the date work was observed, no later than today."
            )
        if (
            self.recorded_on
            and self.target_date
            and self.target_date < self.recorded_on
        ):
            errors["target_date"] = (
                "The expected completion cannot precede this update."
            )
        if self.before_url:
            if not self.photo_url or self.photo_url == self.before_url:
                errors["photo_url"] = "Choose a different photo for the update date."
            if not self.before_date or (
                self.recorded_on and self.before_date >= self.recorded_on
            ):
                errors["before_date"] = "Enter a date earlier than the update."
        elif self.before_date:
            errors["before_date"] = "Attach an earlier photo or clear this date."
        if (
            self.status == "published"
            and (self.photo_url or self.before_url)
            and not self.consent_confirmed
        ):
            errors["consent_confirmed"] = "Confirm permission before publishing photos."
        if errors:
            raise ValidationError(errors)


class ProjectProposal(UUIDModel, TimeStampedModel):
    class Decision(models.TextChoices):
        PENDING = "pending", "Awaiting review"
        OPEN = "open", "Open for voting"
        APPROVED = "approved", "Approved"
        DECLINED = "declined", "Declined"

    author = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL
    )
    submission_id = models.UUIDField()
    title = models.CharField(max_length=160)
    location = models.CharField(max_length=140)
    description = models.TextField(max_length=1200)
    decision = models.CharField(
        max_length=12, choices=Decision, default=Decision.PENDING
    )
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, related_name="+", on_delete=models.SET_NULL
    )
    reviewed_at = models.DateTimeField(null=True)
    project = models.OneToOneField(Project, null=True, on_delete=models.PROTECT)

    class Meta:
        ordering = ("-created_at",)
        constraints = [
            models.UniqueConstraint(
                fields=["author", "submission_id"], name="resident_submission"
            )
        ]

    def __str__(self):
        return self.title


class ProposalVote(models.Model):
    proposal = models.ForeignKey(
        ProjectProposal, related_name="votes", on_delete=models.CASCADE
    )
    voter = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["proposal", "voter"], name="one_resident_vote"
            )
        ]

    def __str__(self):
        return f"Vote on {self.proposal_id}"


class FinanceSubmission(UUIDModel, TimeStampedModel):
    """Private proof and retry identity, separate from public finance fields."""

    entry = models.OneToOneField(ProjectFinance, on_delete=models.PROTECT)
    recorder = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL
    )
    submission_id = models.UUIDField()
    fingerprint = models.CharField(max_length=64)
    receipt = models.BinaryField(blank=True, default=bytes)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["recorder", "submission_id"], name="unique_finance_upload"
            )
        ]
