import { Wallet, Archive, BadgeCheck, Building2, CalendarDays, Construction, HandHeart, Images, Inbox, LayoutDashboard, MapPin, Network, Newspaper, ScrollText, Tags, UserRound, Users, type LucideIcon } from "lucide-react"

export type FieldType =
  | "text"
  | "textarea"
  | "html"
  | "select"
  | "boolean"
  | "number"
  | "url"
  | "image"
  // An uploaded PDF or sound recording, kept as its address.
  | "file"
  | "email"
  | "datetime"
  // A day with no time. Django's DateField wants "YYYY-MM-DD"; sending
  // the datetime-local value would append a time it then rejects.
  | "date"
  // One record from another admin list, chosen by name; saved as its id.
  | "relation"

export interface Option {
  value: string
  label: string
}

export interface FieldDef {
  name: string
  label: string
  type: FieldType
  options?: Option[]
  required?: boolean
  help?: string
  placeholder?: string
  rows?: number

  /** Which fieldset the input belongs to. */
  group?: string

  /** Shown, never submitted. */
  readOnly?: boolean
  /** Only asked for while another field has one of these values. */
  showWhen?: { field: string; in: string[] }
  /** For `relation`: the admin list to choose from, and the fields that name a row. */
  relation?: { resource: string; labelFields: string[] }
}

export type ColumnType =
  | "text"
  | "status"
  | "boolean"
  | "date"
  | "image"
  | "badge"
  | "number"

export interface ColumnDef {
  name: string
  label: string
  type?: ColumnType

  /** Tailwind width class, when the default distribution reads badly. */
  className?: string
}

export interface FilterDef {
  name: string
  label: string
  options: Option[]
}

export interface ResourceDef {
  /** URL segment under /admin and the API path segment. They match. */
  key: string

  label: string
  labelSingular: string
  icon: LucideIcon

  /** Sentence under the page title. */
  description: string

  columns: ColumnDef[]
  fields: FieldDef[]
  filters: FilterDef[]

  searchPlaceholder: string

  /** Field rendered as the row's name in headings and delete prompts. */
  titleField: string

  /** Where a published row can be seen, from its address. */
  publicPath?: (slug: string) => string

  /** Resources that exist but cannot be created from the UI. */
  canCreate?: boolean
  canDelete?: boolean

  /** Label for the destructive action, when it is not a hard delete. */
  deleteLabel?: string
}

// ----------------------------------------------------------------------------
// Shared option sets
//
// Mirrors the backend TextChoices. Kept in one place so a value added in
// Django is a one-line change here, and so two resources cannot disagree
// about what "published" is called.
// ----------------------------------------------------------------------------

const STATUS_OPTIONS: Option[] = [
  { value: "draft", label: "Draft" },
  { value: "published", label: "Published" },
  { value: "archived", label: "Archived" },
]

const POST_KINDS: Option[] = [
  { value: "news", label: "News" },
  { value: "announcement", label: "Announcement" },
]

const CULTURE_SECTIONS: Option[] = [
  { value: "ceremony", label: "Life ceremony" },
  { value: "festival", label: "Festival" },
  { value: "community", label: "Community" },
  { value: "heritage", label: "Living heritage" },
]

const EVENT_CATEGORIES: Option[] = [
  { value: "festival", label: "Festival" },
  { value: "ceremony", label: "Ceremony" },
  { value: "meeting", label: "Meeting" },
  { value: "community", label: "Community programme" },
  { value: "sports", label: "Sports" },
  { value: "other", label: "Other" },
]

const PROJECT_STAGES: Option[] = [
  { value: "planned", label: "Planned" },
  { value: "ongoing", label: "Ongoing" },
  { value: "completed", label: "Completed" },
]

const ARCHIVE_KINDS: Option[] = [
  { value: "photo", label: "Photo" },
  { value: "video", label: "Song or dance video" },
  { value: "audio", label: "Sound recording" },
  { value: "document", label: "Document" },
  { value: "map", label: "Map" },
  { value: "satellite", label: "Satellite image (through time)" },
]

const ARCHIVE_THEMES: Option[] = [
  { value: "syabru", label: "Syabru dance" },
  { value: "dance", label: "Other dance" },
  { value: "song", label: "Song or music" },
  { value: "story", label: "Story or memory" },
  { value: "festival", label: "Festival" },
  { value: "rite", label: "Rite of passage" },
  { value: "daily_life", label: "Daily life" },
  { value: "place", label: "Place or building" },
]

const PLACE_CATEGORIES: Option[] = [
  { value: "sacred", label: "Sacred place" },
  { value: "school", label: "School" },
  { value: "water", label: "Water source" },
  { value: "viewpoint", label: "Viewpoint" },
  { value: "trail", label: "Trail or path" },
  { value: "community", label: "Community place" },
  { value: "health", label: "Health" },
  { value: "other", label: "Other" },
]

const MESSAGE_TOPICS: Option[] = [
  { value: "general", label: "General question" },
  { value: "feedback", label: "Feedback" },
  { value: "correction", label: "Correction" },
  { value: "archive", label: "Photos & stories" },
  { value: "travel", label: "Visiting" },
  { value: "support", label: "Supporting Ghormu" },
]

/** Publication fields every public content type shares. */
const PUBLISHING: FieldDef[] = [
  { name: "status", label: "Status", type: "select", options: STATUS_OPTIONS, required: true, group: "Publishing" },
  {
    name: "published_at",
    label: "Publish at",
    type: "datetime",
    group: "Publishing",
    help: "Leave empty to publish now. A future time schedules it.",
  },
]

const STATUS_FILTER: FilterDef = { name: "status", label: "Status", options: STATUS_OPTIONS }

// People. Mirrors PersonKindChoices, RecognitionChoices and CreditRoleChoices.
const PERSON_KINDS: Option[] = [
  { value: "person", label: "Person" },
  { value: "organization", label: "Organisation or group" },
]

const RECOGNITION: Option[] = [
  { value: "named", label: "Name and profile page" },
  { value: "name_only", label: "Name only, no profile page" },
  { value: "anonymous", label: "Anonymous: counted, never named" },
  { value: "private", label: "Private: not shown anywhere" },
]

const CREDIT_ROLES: Option[] = [
  { value: "contributor", label: "Contributor" },
  { value: "creator", label: "Original creator" },
  { value: "photographer", label: "Photographer" },
  { value: "performer", label: "Performer" },
  { value: "recorder", label: "Recorded it" },
  { value: "owner", label: "Owner or copyright holder" },
  { value: "donor", label: "Gave it to the archive" },
  { value: "storyteller", label: "Told the story" },
  { value: "researcher", label: "Researcher" },
  { value: "translator", label: "Translator" },
]

export const RESOURCES: Record<string, ResourceDef> = {
  posts: {
    key: "posts",
    label: "News & notices",
    labelSingular: "Post",
    icon: Newspaper,
    description: "News stories and announcements shown under Updates.",
    titleField: "title_ne",
    publicPath: (slug) => `/ne/updates/${slug}`,
    searchPlaceholder: "Search by title…",
    columns: [
      { name: "image_url", label: "", type: "image", className: "w-16" },
      { name: "title_ne", label: "Title" },
      { name: "kind", label: "Kind", type: "badge", className: "w-36" },
      { name: "is_pinned", label: "Pinned", type: "boolean", className: "w-24" },
      { name: "status", label: "Status", type: "status", className: "w-32" },
      { name: "published_at", label: "Published", type: "date", className: "w-44" },
    ],
    filters: [{ name: "kind", label: "Kind", options: POST_KINDS }, STATUS_FILTER],
    fields: [
      { name: "kind", label: "Kind", type: "select", options: POST_KINDS, required: true, group: "Post" },
      { name: "title_ne", label: "Title (Nepali)", type: "text", required: true, group: "Nepali" },
      { name: "summary_ne", label: "Summary (Nepali)", type: "textarea", rows: 3, group: "Nepali", help: "One or two sentences shown in lists." },
      { name: "body_ne", label: "Body (Nepali)", type: "html", group: "Nepali" },
      { name: "title_en", label: "Title (English)", type: "text", group: "English", help: "Optional. Without it, English visitors see the Nepali text." },
      { name: "summary_en", label: "Summary (English)", type: "textarea", rows: 3, group: "English" },
      { name: "body_en", label: "Body (English)", type: "html", group: "English" },
      { name: "image_url", label: "Cover image", type: "image", group: "Media" },
      { name: "attachment_url", label: "PDF to download", type: "file", group: "Media", help: "Such as meeting minutes or a public notice." },
      { name: "slug", label: "Address", type: "text", group: "Publishing", help: "ghormu.com/ne/updates/<address>. Filled in automatically when empty." },
      { name: "is_pinned", label: "Pin to top", type: "boolean", group: "Publishing" },
      ...PUBLISHING,
    ],
  },

  events: {
    key: "events",
    label: "Events",
    labelSingular: "Event",
    icon: CalendarDays,
    description: "Festivals, meetings and programmes on the public events calendar.",
    titleField: "title_ne",
    searchPlaceholder: "Search by title or place…",
    columns: [
      { name: "title_ne", label: "Title" },
      { name: "category", label: "Category", type: "badge", className: "w-40" },
      { name: "starts_on", label: "Starts", type: "date", className: "w-40" },
      { name: "status", label: "Status", type: "status", className: "w-32" },
    ],
    filters: [{ name: "category", label: "Category", options: EVENT_CATEGORIES }, STATUS_FILTER],
    fields: [
      { name: "category", label: "Category", type: "select", options: EVENT_CATEGORIES, required: true, group: "Event" },
      { name: "starts_on", label: "Starts on", type: "date", required: true, group: "Event" },
      { name: "ends_on", label: "Ends on", type: "date", group: "Event", help: "Leave empty for a one-day event." },
      { name: "title_ne", label: "Title (Nepali)", type: "text", required: true, group: "Nepali" },
      { name: "location_ne", label: "Place (Nepali)", type: "text", group: "Nepali" },
      { name: "description_ne", label: "Description (Nepali)", type: "textarea", rows: 4, group: "Nepali" },
      { name: "title_en", label: "Title (English)", type: "text", group: "English" },
      { name: "location_en", label: "Place (English)", type: "text", group: "English" },
      { name: "description_en", label: "Description (English)", type: "textarea", rows: 4, group: "English" },
      { name: "image_url", label: "Image", type: "image", group: "Media" },
      ...PUBLISHING,
    ],
  },

  projects: {
    key: "projects",
    label: "Development",
    labelSingular: "Project",
    icon: Construction,
    description: "Roads, water, school and other village projects, with progress and budget.",
    titleField: "title_ne",
    searchPlaceholder: "Search by title…",
    columns: [
      { name: "image_url", label: "", type: "image", className: "w-16" },
      { name: "title_ne", label: "Title" },
      { name: "stage", label: "Stage", type: "badge", className: "w-32" },
      { name: "progress", label: "Progress %", type: "number", className: "w-28" },
      { name: "status", label: "Status", type: "status", className: "w-32" },
    ],
    filters: [{ name: "stage", label: "Stage", options: PROJECT_STAGES }, STATUS_FILTER],
    fields: [
      { name: "stage", label: "Stage", type: "select", options: PROJECT_STAGES, required: true, group: "Project" },
      { name: "progress", label: "Progress (%)", type: "number", group: "Project", help: "0–100. Completed projects show 100." },
      { name: "spent_npr", label: "Spent to date (NPR)", type: "number", group: "Project", help: "Public cumulative total. Leave blank for unknown spending. Zero means no spending." },
      { name: "spending_as_of", label: "Spending as of", type: "date", group: "Project" },
      { name: "spending_source", label: "Public spending source", type: "text", group: "Project", help: "Report title or public document reference. Exclude personal details." },
      { name: "budget_npr", label: "Budget (NPR)", type: "number", group: "Project", help: "Leave empty if it is not public." },
      { name: "started_on", label: "Started on", type: "date", group: "Project" },
      { name: "completed_on", label: "Completed on", type: "date", group: "Project" },
      { name: "title_ne", label: "Title (Nepali)", type: "text", required: true, group: "Nepali" },
      { name: "summary_ne", label: "Summary (Nepali)", type: "textarea", rows: 4, group: "Nepali" },
      { name: "funding_ne", label: "Funding (Nepali)", type: "text", group: "Nepali", help: "Who pays, e.g. the rural municipality or the community." },
      { name: "title_en", label: "Title (English)", type: "text", group: "English" },
      { name: "summary_en", label: "Summary (English)", type: "textarea", rows: 4, group: "English" },
      { name: "funding_en", label: "Funding (English)", type: "text", group: "English" },
      { name: "image_url", label: "Image", type: "image", group: "Media" },
      ...PUBLISHING,
    ],
  },

  "project-updates": {
    key: "project-updates",
    label: "Project updates",
    labelSingular: "Project update",
    icon: CalendarDays,
    description: "Add dated observations, milestones and delays. Update the current project summary separately.",
    titleField: "title_ne",
    searchPlaceholder: "Search by project or update title.",
    columns: [
      { name: "title_ne", label: "Update" },
      { name: "project_label", label: "Project" },
      { name: "recorded_on", label: "Observed", type: "date" },
      { name: "update_type", label: "Type", type: "badge" },
      { name: "status", label: "Status", type: "status" },
    ],
    filters: [STATUS_FILTER],
    fields: [
      { name: "project", label: "Project", type: "relation", relation: { resource: "projects", labelFields: ["title_ne", "title_en"] }, required: true, group: "Observation" },
      { name: "update_type", label: "Update type", type: "select", options: [
        { value: "progress", label: "Progress" }, { value: "milestone", label: "Milestone" },
        { value: "delay", label: "Delay" }, { value: "resumed", label: "Work resumed" },
      ], required: true, group: "Observation" },
      { name: "recorded_on", label: "Observation date", type: "date", required: true, group: "Observation" },
      { name: "progress", label: "Completion on this date (%)", type: "number", group: "Observation", help: "Leave blank if unknown." },
      { name: "target_date", label: "Expected completion at the time", type: "date", group: "Observation" },
      { name: "title_ne", label: "Title (Nepali)", type: "text", required: true, group: "Nepali" },
      { name: "details_ne", label: "What changed or caused the delay (Nepali)", type: "textarea", required: true, group: "Nepali" },
      { name: "title_en", label: "Title (English)", type: "text", group: "English" },
      { name: "details_en", label: "What changed or caused the delay (English)", type: "textarea", group: "English" },
      { name: "photo_url", label: "Photo taken on the observation date", type: "image", group: "Photographs", help: "Obtain permission before uploading. Uploaded files may have public addresses even in drafts." },
      { name: "before_url", label: "Earlier photo of the same site", type: "image", group: "Photographs" },
      { name: "before_date", label: "Earlier photo date", type: "date", group: "Photographs" },
      { name: "consent_confirmed", label: "I have permission to publish these photographs", type: "boolean", group: "Photographs" },
      ...PUBLISHING,
    ],
  },

  "project-finances": {
    key: "project-finances",
    label: "Project finances",
    labelSingular: "Financial record",
    icon: Wallet,
    description: "Record money received, payments and dated reports. Published entries appear under the project.",
    titleField: "reference",
    searchPlaceholder: "Search by project, description or reference.",
    columns: [
      { name: "reference", label: "Reference" },
      { name: "project_label", label: "Project" },
      { name: "recorded_on", label: "Date", type: "date" },
      { name: "entry_type", label: "Type", type: "badge" },
      { name: "amount_npr", label: "NPR", type: "number" },
      { name: "status", label: "Status", type: "status" },
    ],
    filters: [STATUS_FILTER],
    fields: [
      { name: "project", label: "Project", type: "relation", relation: { resource: "projects", labelFields: ["title_ne", "title_en"] }, required: true, group: "Record" },
      { name: "entry_type", label: "Record type", type: "select", options: [
        { value: "funding", label: "Funding received" },
        { value: "expense", label: "Expenditure" },
        { value: "report", label: "Cumulative spending report" },
      ], required: true, group: "Record" },
      { name: "reference", label: "Public reference", type: "text", required: true, group: "Record", help: "Unique within this project. Use a separate reference for each line." },
      { name: "recorded_on", label: "Payment or reporting date", type: "date", required: true, group: "Record" },
      { name: "amount_npr", label: "Amount (NPR)", type: "number", required: true, group: "Record", help: "Whole rupees. Cumulative reports are excluded from transaction totals." },
      { name: "description_ne", label: "Description (Nepali)", type: "text", required: true, group: "Nepali" },
      { name: "source_ne", label: "Funding source (Nepali)", type: "text", required: true, group: "Nepali" },
      { name: "description_en", label: "Description (English)", type: "text", group: "English" },
      { name: "source_en", label: "Funding source (English)", type: "text", group: "English" },
      { name: "document_url", label: "Supporting PDF", type: "file", group: "Evidence", help: "Upload only a redacted public PDF. Files can be accessed directly even while this record is a draft." },
      ...PUBLISHING,
    ],
  },

  archive: {
    key: "archive",
    label: "Village collection",
    labelSingular: "Collection item",
    icon: Archive,
    description: "Songs, dances, photos, recordings, documents and maps kept for the village.",
    titleField: "title_ne",
    publicPath: (slug) => `/ne/about/archive/${slug}`,
    searchPlaceholder: "Search by title, place or credit…",
    columns: [
      { name: "image_url", label: "", type: "image", className: "w-16" },
      { name: "title_ne", label: "Title" },
      { name: "kind", label: "Kind", type: "badge", className: "w-40" },
      { name: "year", label: "Year", type: "number", className: "w-24" },
      { name: "consent_confirmed", label: "Permission", type: "boolean", className: "w-28" },
      { name: "status", label: "Status", type: "status", className: "w-32" },
    ],
    filters: [
      { name: "kind", label: "Kind", options: ARCHIVE_KINDS },
      { name: "theme", label: "About", options: ARCHIVE_THEMES },
      STATUS_FILTER,
      {
        name: "consent_confirmed",
        label: "Permission",
        options: [
          { value: "true", label: "Confirmed" },
          { value: "false", label: "Not yet" },
        ],
      },
    ],
    fields: [
      { name: "kind", label: "Kind", type: "select", options: ARCHIVE_KINDS, required: true, group: "Item" },
      { name: "theme", label: "What it is about", type: "select", options: ARCHIVE_THEMES, group: "Item", help: "Songs and dances are sorted by this on the songs page." },
      {
        name: "video_url",
        label: "YouTube link",
        type: "url",
        group: "Item",
        showWhen: { field: "kind", in: ["video"] },
        placeholder: "https://www.youtube.com/watch?v=...",
        help: "Upload the video to YouTube first, then paste its address here. The picture comes from YouTube.",
      },
      {
        name: "file_url",
        label: "Recording or PDF",
        type: "file",
        group: "Item",
        showWhen: { field: "kind", in: ["audio", "document", "map"] },
        help: "A PDF, or a sound recording as MP3, M4A or a WhatsApp voice note. Up to 19 MB.",
      },
      {
        name: "image_url",
        label: "Picture",
        type: "image",
        group: "Item",
        showWhen: { field: "kind", in: ["photo", "document", "map", "satellite", "audio"] },
        help: "The photo itself, a scan of the paper, or a picture of the person speaking.",
      },
      { name: "year", label: "Year (AD)", type: "number", group: "Item", help: "Exact or best guess, e.g. 1995. Used to sort and group by decade." },
      {
        name: "credit",
        label: "Credit",
        type: "text",
        group: "Item",
        help: "Who gave it or took it. Satellite images: the exact credit line, e.g. Imagery: Google, Maxar Technologies.",
      },
      {
        name: "consent_confirmed",
        label: "Permission confirmed",
        type: "boolean",
        group: "Item",
        help: "The owner, and anyone recognisable in it, agreed to publication. Required to publish.",
      },
      { name: "title_ne", label: "Title (Nepali)", type: "text", required: true, group: "Nepali" },
      { name: "date_label_ne", label: "Date shown (Nepali)", type: "text", group: "Nepali", placeholder: "करिब २०४५ साल" },
      { name: "place_ne", label: "Place (Nepali)", type: "text", group: "Nepali" },
      { name: "description_ne", label: "Story (Nepali)", type: "textarea", rows: 5, group: "Nepali" },
      { name: "title_en", label: "Title (English)", type: "text", group: "English" },
      { name: "date_label_en", label: "Date shown (English)", type: "text", group: "English", placeholder: "around 1988" },
      { name: "place_en", label: "Place (English)", type: "text", group: "English" },
      { name: "description_en", label: "Story (English)", type: "textarea", rows: 5, group: "English" },
      { name: "slug", label: "Address", type: "text", group: "Publishing", help: "ghormu.com/ne/about/archive/<address>. Filled in automatically when empty." },
      ...PUBLISHING,
    ],
  },

  places: {
    key: "places",
    label: "Map places",
    labelSingular: "Map place",
    icon: MapPin,
    description: "Public places pinned on the 3D village map. Never private homes.",
    titleField: "name_ne",
    searchPlaceholder: "Search by name…",
    columns: [
      { name: "name_ne", label: "Name" },
      { name: "category", label: "Category", type: "badge", className: "w-40" },
      { name: "sort_order", label: "Order", type: "number", className: "w-24" },
      { name: "status", label: "Status", type: "status", className: "w-32" },
    ],
    filters: [{ name: "category", label: "Category", options: PLACE_CATEGORIES }, STATUS_FILTER],
    fields: [
      { name: "category", label: "Category", type: "select", options: PLACE_CATEGORIES, required: true, group: "Place" },
      {
        name: "latitude",
        label: "Latitude",
        // Text, not a number input: browsers refuse decimals without a step.
        type: "text",
        required: true,
        group: "Place",
        placeholder: "28.010270",
        help: "In Google Maps, right-click the exact spot and click the two numbers at the top to copy them. The first is the latitude.",
      },
      { name: "longitude", label: "Longitude", type: "text", required: true, group: "Place", placeholder: "85.254317", help: "The second number." },
      { name: "sort_order", label: "Order", type: "number", group: "Place", help: "Lower numbers come first in the list beside the map." },
      { name: "name_ne", label: "Name (Nepali)", type: "text", required: true, group: "Nepali" },
      { name: "description_ne", label: "Description (Nepali)", type: "textarea", rows: 3, group: "Nepali" },
      { name: "name_en", label: "Name (English)", type: "text", group: "English" },
      { name: "description_en", label: "Description (English)", type: "textarea", rows: 3, group: "English" },
      { name: "image_url", label: "Photo", type: "image", group: "Media" },
      ...PUBLISHING,
    ],
  },

  "home-photos": {
    key: "home-photos",
    label: "Home page photos",
    labelSingular: "Home page photo",
    icon: Images,
    description: "The large photo at the top of the home page. With more than one, visitors can turn through them. While none is published, the site shows its own village photos.",
    titleField: "alt_ne",
    searchPlaceholder: "Search by description or credit…",
    columns: [
      { name: "image_url", label: "", type: "image", className: "w-16" },
      { name: "alt_ne", label: "What it shows" },
      { name: "credit", label: "Credit" },
      { name: "sort_order", label: "Order", type: "number", className: "w-24" },
      { name: "status", label: "Status", type: "status", className: "w-32" },
    ],
    filters: [STATUS_FILTER],
    fields: [
      { name: "image_url", label: "Photo", type: "image", required: true, group: "Photo", help: "A wide photo, at least 1600 pixels across, looks sharp on a big screen. Send the original file, not a copy from Facebook or Messenger." },
      { name: "credit", label: "Credit", type: "text", required: true, group: "Photo", help: "Who took or gave the photo. Shown on it." },
      { name: "sort_order", label: "Order", type: "number", group: "Photo", help: "The lowest number is the photo visitors see first. The first six are shown." },
      { name: "alt_ne", label: "What it shows (Nepali)", type: "text", required: true, group: "Description", help: "One short sentence, read aloud to people who cannot see the photo." },
      { name: "alt_en", label: "What it shows (English)", type: "text", group: "Description" },
      ...PUBLISHING,
    ],
  },

  culture: {
    key: "culture",
    label: "Customs and festivals",
    labelSingular: "Entry",
    icon: ScrollText,
    description: "The communities, festivals, life ceremonies and living heritage on the Customs and festivals page.",
    titleField: "name_ne",
    searchPlaceholder: "Search by name…",
    columns: [
      { name: "name_ne", label: "Name" },
      { name: "name_en", label: "English name" },
      { name: "section", label: "Section", type: "badge", className: "w-40" },
      { name: "sort_order", label: "Order", type: "number", className: "w-24" },
      { name: "status", label: "Status", type: "status", className: "w-32" },
    ],
    filters: [{ name: "section", label: "Section", options: CULTURE_SECTIONS }, STATUS_FILTER],
    fields: [
      { name: "section", label: "Section", type: "select", options: CULTURE_SECTIONS, required: true, group: "Name", help: "Which list on the page it belongs to." },
      { name: "name_ne", label: "Name (Nepali)", type: "text", required: true, group: "Name" },
      { name: "name_en", label: "Name (English)", type: "text", group: "Name" },
      { name: "name_tamang", label: "Name in Tamang", type: "text", group: "Name", showWhen: { field: "section", in: ["ceremony", "festival"] }, help: "Shown under the name in both languages. Leave empty if it has no separate name." },
      { name: "sort_order", label: "Order", type: "number", group: "Name", help: "Lower numbers come first within the section. They go up in tens, so a new one fits between." },
      { name: "description_ne", label: "Description (Nepali)", type: "textarea", rows: 4, required: true, group: "Description" },
      { name: "description_en", label: "Description (English)", type: "textarea", rows: 4, group: "Description", help: "Without it, English visitors see the Nepali text." },
      ...PUBLISHING,
    ],
  },

  messages: {
    key: "messages",
    label: "Messages",
    labelSingular: "Message",
    icon: Inbox,
    description: "What visitors sent through the contact and feedback forms.",
    titleField: "name",
    searchPlaceholder: "Search by name, email, phone or text…",
    canCreate: false,
    columns: [
      { name: "name", label: "From" },
      { name: "topic", label: "Topic", type: "badge", className: "w-40" },
      { name: "handled", label: "Handled", type: "boolean", className: "w-24" },
      { name: "created_at", label: "Received", type: "date", className: "w-44" },
    ],
    filters: [
      { name: "topic", label: "Topic", options: MESSAGE_TOPICS },
      {
        name: "handled",
        label: "Handled",
        options: [
          { value: "false", label: "Open" },
          { value: "true", label: "Handled" },
        ],
      },
    ],
    fields: [
      { name: "name", label: "Name", type: "text", readOnly: true, group: "Message" },
      { name: "email", label: "Email", type: "email", readOnly: true, group: "Message" },
      { name: "phone", label: "Phone", type: "text", readOnly: true, group: "Message" },
      { name: "topic", label: "Topic", type: "select", options: MESSAGE_TOPICS, readOnly: true, group: "Message" },
      { name: "language", label: "Written on", type: "text", options: [{ value: "ne", label: "The Nepali site" }, { value: "en", label: "The English site" }], readOnly: true, group: "Message" },
      { name: "message", label: "Message", type: "textarea", rows: 8, readOnly: true, group: "Message" },
      { name: "handled", label: "Handled", type: "boolean", group: "Follow-up" },
      { name: "staff_note", label: "Staff note", type: "textarea", rows: 3, group: "Follow-up", help: "Only staff see this." },
      { name: "created_at", label: "Received", type: "datetime", readOnly: true, group: "Follow-up" },
    ],
  },

  users: {
    key: "users",
    label: "Users",
    labelSingular: "User",
    icon: Users,
    description: "Accounts that can sign in to the site and this area.",
    titleField: "email",
    searchPlaceholder: "Search by email or name…",

    // Accounts are created by registration or invitation, never here —
    // an account with no password and no verification email is a
    // half-account. The API refuses the POST; the UI does not offer it.
    canCreate: false,
    deleteLabel: "Deactivate",

    columns: [
      { name: "email", label: "Email" },
      { name: "full_name", label: "Name" },
      { name: "is_staff", label: "Staff", type: "boolean", className: "w-24" },
      { name: "is_active", label: "Active", type: "boolean", className: "w-24" },
      { name: "is_verified", label: "Verified", type: "boolean", className: "w-24" },
      { name: "last_login", label: "Last sign-in", type: "date", className: "w-44" },
    ],

    filters: [
      {
        name: "is_active",
        label: "Active",
        options: [
          { value: "true", label: "Active" },
          { value: "false", label: "Deactivated" },
        ],
      },
      {
        name: "is_staff",
        label: "Staff",
        options: [
          { value: "true", label: "Staff" },
          { value: "false", label: "Non-staff" },
        ],
      },
      {
        name: "is_verified",
        label: "Verified",
        options: [
          { value: "true", label: "Verified" },
          { value: "false", label: "Unverified" },
        ],
      },
    ],

    fields: [
      { name: "email", label: "Email", type: "email", required: true, group: "Identity" },
      { name: "first_name", label: "First name", type: "text", group: "Identity" },
      { name: "last_name", label: "Last name", type: "text", group: "Identity" },

      {
        name: "is_active",
        label: "Account active",
        type: "boolean",
        group: "Access",
        help: "An inactive account can no longer sign in.",
      },
      {
        name: "is_verified",
        label: "Email verified",
        type: "boolean",
        group: "Access",
      },
      {
        name: "is_staff",
        label: "Admin access",
        type: "boolean",
        group: "Access",
        help: "Superusers only.",
      },
      {
        name: "is_superuser",
        label: "Superuser",
        type: "boolean",
        group: "Access",
        help: "All permissions. Superusers only.",
      },

      { name: "last_login", label: "Last sign-in", type: "datetime", group: "History", readOnly: true },
      { name: "date_joined", label: "Joined", type: "datetime", group: "History", readOnly: true },
    ],
  },

  // --------------------------------------------------------------------------
  // People: the team and contributors
  //
  // A person is entered once and can then hold team roles and be credited on
  // contributions. Their own choice of how to be acknowledged (Recognition)
  // and the permission box decide what the public site shows.
  // --------------------------------------------------------------------------

  people: {
    key: "people",
    label: "People",
    labelSingular: "Person",
    icon: UserRound,
    description: "Team members and contributors. Nobody needs an account to be credited.",
    titleField: "name_ne",
    searchPlaceholder: "Search by name…",
    columns: [
      { name: "photo_url", label: "", type: "image", className: "w-16" },
      { name: "name_ne", label: "Name" },
      { name: "name_en", label: "English" },
      { name: "recognition", label: "Recognition", type: "badge", className: "w-44" },
      { name: "consent_confirmed", label: "Permission", type: "boolean", className: "w-28" },
      { name: "status", label: "Status", type: "status", className: "w-32" },
    ],
    filters: [
      { name: "recognition", label: "Recognition", options: RECOGNITION },
      { name: "kind", label: "Kind", options: PERSON_KINDS },
      STATUS_FILTER,
    ],
    fields: [
      { name: "kind", label: "Kind", type: "select", options: PERSON_KINDS, required: true, group: "Person" },
      {
        name: "recognition",
        label: "How they want to be acknowledged",
        type: "select",
        options: RECOGNITION,
        required: true,
        group: "Person",
        help: "Ask them. Anonymous people are counted but never named; private ones are not shown at all.",
      },
      {
        name: "consent_confirmed",
        label: "They agreed to be named, with this photo and these links",
        type: "boolean",
        group: "Person",
      },
      { name: "sort_order", label: "Order", type: "number", group: "Person", help: "Lower numbers come first." },
      { name: "name_ne", label: "Name (Nepali)", type: "text", required: true, group: "Nepali" },
      { name: "bio_ne", label: "About them (Nepali)", type: "textarea", rows: 4, group: "Nepali" },
      { name: "name_en", label: "Name (English)", type: "text", group: "English", help: "Also makes the profile address." },
      { name: "bio_en", label: "About them (English)", type: "textarea", rows: 4, group: "English" },
      { name: "photo_url", label: "Photo", type: "image", group: "Photo and links", help: "Only shown with a profile page." },
      { name: "website_url", label: "Website", type: "url", group: "Photo and links" },
      { name: "facebook_url", label: "Facebook", type: "url", group: "Photo and links" },
      { name: "youtube_url", label: "YouTube", type: "url", group: "Photo and links" },
      { name: "slug", label: "Address", type: "text", group: "Photo and links", help: "/about/contributors/<address>. Leave empty to make one from the English name." },
      ...PUBLISHING,
    ],
  },

  memberships: {
    key: "memberships",
    label: "Team roles",
    labelSingular: "Team role",
    icon: Network,
    description: "Who does what in the team. One person can hold several roles; an end date moves a role to former members.",
    titleField: "title_ne",
    searchPlaceholder: "Search by role or name…",
    columns: [
      { name: "person_label", label: "Person" },
      { name: "title_ne", label: "Role" },
      { name: "department_label", label: "Department" },
      { name: "started_on", label: "Since", type: "date", className: "w-36" },
      { name: "ended_on", label: "Until", type: "date", className: "w-36" },
      { name: "is_public", label: "Shown", type: "boolean", className: "w-24" },
    ],
    filters: [
      {
        name: "is_public",
        label: "Shown",
        options: [
          { value: "true", label: "Shown" },
          { value: "false", label: "Hidden" },
        ],
      },
    ],
    fields: [
      { name: "person", label: "Person", type: "relation", relation: { resource: "people", labelFields: ["name_ne", "name_en"] }, required: true, group: "Role" },
      { name: "department", label: "Department", type: "relation", relation: { resource: "team-departments", labelFields: ["name_ne", "name_en"] }, required: true, group: "Role" },
      { name: "started_on", label: "Started on", type: "date", required: true, group: "Role" },
      { name: "ended_on", label: "Ended on", type: "date", group: "Role", help: "Leave empty while they are in this role." },
      { name: "is_public", label: "Show on the team page", type: "boolean", group: "Role" },
      { name: "sort_order", label: "Order", type: "number", group: "Role", help: "Lower numbers come first within the department." },
      { name: "title_ne", label: "Role (Nepali)", type: "text", required: true, group: "Nepali", placeholder: "संस्थापक" },
      { name: "duties_ne", label: "What they do (Nepali)", type: "textarea", rows: 3, group: "Nepali" },
      { name: "title_en", label: "Role (English)", type: "text", group: "English", placeholder: "Founder" },
      { name: "duties_en", label: "What they do (English)", type: "textarea", rows: 3, group: "English" },
    ],
  },

  "team-departments": {
    key: "team-departments",
    label: "Team departments",
    labelSingular: "Department",
    icon: Building2,
    description: "Groups on the team page. One with nobody in it is not shown.",
    titleField: "name_ne",
    searchPlaceholder: "Search by name…",
    columns: [
      { name: "name_ne", label: "Name" },
      { name: "name_en", label: "English" },
      { name: "sort_order", label: "Order", type: "number", className: "w-24" },
    ],
    filters: [],
    fields: [
      { name: "name_ne", label: "Name (Nepali)", type: "text", required: true, group: "Department" },
      { name: "name_en", label: "Name (English)", type: "text", group: "Department" },
      { name: "slug", label: "Short name", type: "text", required: true, group: "Department", help: "Lowercase letters and hyphens, e.g. media." },
      { name: "sort_order", label: "Order", type: "number", group: "Department", help: "Lower numbers come first." },
    ],
  },

  contributions: {
    key: "contributions",
    label: "Contributions",
    labelSingular: "Contribution",
    icon: HandHeart,
    description: "What people gave: photographs, recordings, stories, help. Credit the people under Credits.",
    titleField: "title_ne",
    searchPlaceholder: "Search by title…",
    columns: [
      { name: "title_ne", label: "Title" },
      { name: "category_label", label: "Category" },
      { name: "year", label: "Year", type: "number", className: "w-24" },
      { name: "status", label: "Status", type: "status", className: "w-32" },
    ],
    filters: [STATUS_FILTER],
    fields: [
      { name: "category", label: "Category", type: "relation", relation: { resource: "contribution-categories", labelFields: ["name_ne", "name_en"] }, required: true, group: "Contribution" },
      { name: "year", label: "Year (AD)", type: "number", group: "Contribution", help: "When it was given, exact or best guess." },
      {
        name: "archive_item",
        label: "Archive item",
        type: "relation",
        relation: { resource: "archive", labelFields: ["title_ne", "title_en"] },
        group: "Contribution",
        help: "If this became an archive item, its page will thank these people.",
      },
      { name: "title_ne", label: "Title (Nepali)", type: "text", required: true, group: "Nepali" },
      { name: "description_ne", label: "Description (Nepali)", type: "textarea", rows: 3, group: "Nepali" },
      { name: "date_label_ne", label: "Date shown (Nepali)", type: "text", group: "Nepali", placeholder: "२०८३ मंसिर" },
      { name: "title_en", label: "Title (English)", type: "text", group: "English" },
      { name: "description_en", label: "Description (English)", type: "textarea", rows: 3, group: "English" },
      { name: "date_label_en", label: "Date shown (English)", type: "text", group: "English" },
      ...PUBLISHING,
    ],
  },

  credits: {
    key: "credits",
    label: "Credits",
    labelSingular: "Credit",
    icon: BadgeCheck,
    description: "Who did what for each contribution. Several people can be credited on one.",
    titleField: "person_label",
    searchPlaceholder: "Search by person or contribution…",
    columns: [
      { name: "person_label", label: "Person" },
      { name: "role", label: "Role", type: "badge", className: "w-44" },
      { name: "contribution_label", label: "Contribution" },
      { name: "show_publicly", label: "Shown", type: "boolean", className: "w-24" },
    ],
    filters: [{ name: "role", label: "Role", options: CREDIT_ROLES }],
    fields: [
      { name: "contribution", label: "Contribution", type: "relation", relation: { resource: "contributions", labelFields: ["title_ne", "title_en"] }, required: true, group: "Credit" },
      { name: "person", label: "Person", type: "relation", relation: { resource: "people", labelFields: ["name_ne", "name_en"] }, required: true, group: "Credit" },
      { name: "role", label: "Role", type: "select", options: CREDIT_ROLES, required: true, group: "Credit" },
      { name: "show_publicly", label: "Show publicly", type: "boolean", group: "Credit", help: "Untick to keep the record without showing it." },
      { name: "sort_order", label: "Order", type: "number", group: "Credit" },
    ],
  },

  "contribution-categories": {
    key: "contribution-categories",
    label: "Contribution kinds",
    labelSingular: "Kind",
    icon: Tags,
    description: "The kinds of help the contributors page can be filtered by. Add more any time.",
    titleField: "name_ne",
    searchPlaceholder: "Search by name…",
    columns: [
      { name: "name_ne", label: "Name" },
      { name: "name_en", label: "English" },
      { name: "sort_order", label: "Order", type: "number", className: "w-24" },
    ],
    filters: [],
    fields: [
      { name: "name_ne", label: "Name (Nepali)", type: "text", required: true, group: "Kind" },
      { name: "name_en", label: "Name (English)", type: "text", group: "Kind" },
      { name: "slug", label: "Short name", type: "text", required: true, group: "Kind", help: "Lowercase letters and hyphens, e.g. oral-history." },
      { name: "sort_order", label: "Order", type: "number", group: "Kind" },
    ],
  },
}
/** The menu, grouped by what someone came to do. */
export const NAV_GROUPS: { label: string; keys: string[] }[] = [
  { label: "Home page", keys: ["home-photos"] },
  { label: "Culture and history", keys: ["archive", "culture", "places"] },
  { label: "News", keys: ["posts", "events", "projects", "project-updates", "project-finances"] },
  { label: "People", keys: ["people", "memberships", "team-departments"] },
  { label: "Contributions", keys: ["contributions", "credits", "contribution-categories"] },
  { label: "Accounts", keys: ["users"] },
]
export const RESOURCE_ORDER: string[] = ["messages", ...NAV_GROUPS.flatMap((group) => group.keys)]
export const DASHBOARD_ICON = LayoutDashboard
/** Fields that apply to the values entered so far. */
export function visibleFields(fields: FieldDef[], values: Record<string, unknown>): FieldDef[] {
  return fields.filter(({ showWhen }) => !showWhen || showWhen.in.includes(String(values[showWhen.field] ?? "")))
}
export function getResource(key: string): ResourceDef | null { return RESOURCES[key] ?? null }
