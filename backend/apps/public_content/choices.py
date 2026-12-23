"""
Choices for the public website's content.
"""

from django.db import models


class PostKindChoices(models.TextChoices):
    """
    News is reporting; an announcement is a notice people must act on
    (a meeting, a deadline, a road closure). They list separately.
    """

    NEWS = "news", "News"
    ANNOUNCEMENT = "announcement", "Announcement"


class EventCategoryChoices(models.TextChoices):
    FESTIVAL = "festival", "Festival"
    CEREMONY = "ceremony", "Ceremony"
    MEETING = "meeting", "Meeting"
    COMMUNITY = "community", "Community programme"
    SPORTS = "sports", "Sports"
    OTHER = "other", "Other"


class ProjectStageChoices(models.TextChoices):
    PLANNED = "planned", "Planned"
    ONGOING = "ongoing", "Ongoing"
    COMPLETED = "completed", "Completed"


class ArchiveKindChoices(models.TextChoices):
    """
    ``satellite`` items are the dated aerial views shown side by side as
    "Ghormu through time"; everything else is the archive proper.
    """

    PHOTO = "photo", "Photo"
    VIDEO = "video", "Song or dance video"
    AUDIO = "audio", "Sound recording"
    DOCUMENT = "document", "Document"
    MAP = "map", "Map"
    SATELLITE = "satellite", "Satellite image"


class ArchiveThemeChoices(models.TextChoices):
    """
    What an item is about, whatever form it takes: a wedding can be a
    photograph, a film or somebody's voice.
    """

    SYABRU = "syabru", "Syabru dance"
    DANCE = "dance", "Other dance"
    SONG = "song", "Song or music"
    STORY = "story", "Story or memory"
    FESTIVAL = "festival", "Festival"
    RITE = "rite", "Rite of passage"
    DAILY_LIFE = "daily_life", "Daily life"
    PLACE = "place", "Place or building"


class CultureSectionChoices(models.TextChoices):
    """The lists on the Customs and festivals page."""

    CEREMONY = "ceremony", "Life ceremony"
    FESTIVAL = "festival", "Festival"
    COMMUNITY = "community", "Community"
    HERITAGE = "heritage", "Living heritage"


class MapPlaceCategoryChoices(models.TextChoices):
    """What a pin on the village map marks; each has its own colour."""

    SACRED = "sacred", "Sacred place"
    SCHOOL = "school", "School"
    WATER = "water", "Water source"
    VIEWPOINT = "viewpoint", "Viewpoint"
    TRAIL = "trail", "Trail or path"
    COMMUNITY = "community", "Community place"
    HEALTH = "health", "Health"
    OTHER = "other", "Other"


class PersonKindChoices(models.TextChoices):
    """Contributors are mostly people, sometimes a group or an organisation."""

    PERSON = "person", "Person"
    ORGANIZATION = "organization", "Organisation or group"


class RecognitionChoices(models.TextChoices):
    """
    How someone asked to be acknowledged. Their choice, recorded once, and
    respected everywhere the site could name them.
    """

    NAMED = "named", "Name and profile page"
    NAME_ONLY = "name_only", "Name only, no profile page"
    ANONYMOUS = "anonymous", "Anonymous: counted, never named"
    PRIVATE = "private", "Private: not shown anywhere"


class CreditRoleChoices(models.TextChoices):
    """What a person did for one contribution."""

    CONTRIBUTOR = "contributor", "Contributor"
    CREATOR = "creator", "Original creator"
    PHOTOGRAPHER = "photographer", "Photographer"
    PERFORMER = "performer", "Performer"
    RECORDER = "recorder", "Recorded it"
    OWNER = "owner", "Owner or copyright holder"
    DONOR = "donor", "Gave it to the archive"
    STORYTELLER = "storyteller", "Told the story"
    RESEARCHER = "researcher", "Researcher"
    TRANSLATOR = "translator", "Translator"


class VillageTopic(models.TextChoices):
    ROAD = "road", "Road and trail"
    TRANSPORT = "transport", "Bus and jeep"
    WATER = "water", "Water"
    POWER = "power", "Electricity"
    NETWORK = "network", "Mobile network"
