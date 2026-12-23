import { bilingual } from "./bilingual"

/**
 * Homepage copy. The page answers, in order: what this site is, where to
 * find what people come for, what is new, and then the village itself.
 * Plain sentences, things you can see in the photos, no slogans. No figures
 * (population, altitude, dates) until the village confirms them.
 */
export default bilingual({
  ne: {
    meta: {
      description: "घोर्मु गाउँको वेबसाइट: गाउँका सूचना र कार्यक्रम, इतिहास, गीत-नाच र तस्बिर।",
    },
    hero: {
      kicker: "रसुवा, नेपाल",
      title: "घोर्मु",
      lead: "हाम्रो गाउँमा बिहे होस् वा छेवर, सघाउन छिमेकीहरू आइपुग्छन्। यहाँ हामी गाउँका खबर बाँड्छौँ र बुढापाकाले सुनाएका कुरा सँगाल्छौँ।",
      primary: "तस्बिरहरू",
      secondary: "गाउँको कथा",
    },
    index: {
      title: "के खोज्दै हुनुहुन्छ?",
      items: [
        { href: "/updates", title: "सूचना र समाचार", body: "गाउँका सूचना, बैठक र खबर।" },
        { href: "/community/events", title: "कार्यक्रम पात्रो", body: "आउँदै गरेका चाडपर्व, बैठक र जमघट, मितिसहित।" },
        { href: "/about/history", title: "गाउँको इतिहास", body: "पुर्खाका कथा, पुराना तस्बिर, र वर्षअनुसार माथिबाट खिचिएको गाउँ।" },
        { href: "/about/songs", title: "गीत र नाच", body: "घोर्मुका स्याब्रु र तामाङ गीत-नाचका भिडियो।" },
        { href: "/explore/travel-guide", title: "बाटो र मौसम", body: "घोर्मु आउने बाटो, अहिलेको अवस्था र मौसम।" },
        { href: "/contact/emergency", title: "आपतकालीन सम्पर्क", body: "बिरामी, दुर्घटना वा प्रकोप पर्दा कसलाई खबर गर्ने।" },
      ],
    },
    collection: {
      title: "गाउँको सँगालो",
      lead: "गीत-नाच, तस्बिर, बुढापाकाको आवाज, पुराना कागजात र नक्सा। हराउन नदिन घोर्मुले सँगालेका कुरा यहीँ छन्।",
      flags: { songs: "गीत र नाच", photos: "तस्बिर", voices: "आवाज", papers: "कागजात", maps: "नक्सा" },
      /** `{n}` is how many there are. */
      counts: { songs: "{n} वटा भिडियो", photos: "{n} वटा तस्बिर", voices: "{n} वटा रेकर्डिङ", papers: "{n} वटा कागजात" },
      none: "पहिलो पठाउनुहोस्",
      maps: "३D मा गाउँ",
      all: "पूरा सँगालो हेर्नुहोस्",
      add: "आफूसँग भएको पठाउनुहोस्",
    },
    latest: {
      title: "गाउँका ताजा खबर",
      link: "सबै समाचार",
      events: "आगामी कार्यक्रम",
      eventsLink: "कार्यक्रम पात्रो",
    },
    songs: {
      title: "गीत र नाच",
      lead: "स्याब्रु र तामाङ गीत-नाच घोर्मुको पहिचान हो। आसपासका गाउँमा पनि घोर्मुका नाच्ने-गाउनेलाई सिपालु र अग्रज मानिन्छ।",
      link: "सबै गीत र नाच",
    },
    history: {
      title: "नयाँ पुस्ताका लागि गाउँको इतिहास",
      body: [
        "घोर्मु कसरी बस्यो, पहिलेको जीवन कस्तो थियो, कुन परिवार कहाँबाट आए: यी कुरा धेरैजसो बुढापाकाको सम्झनामा मात्र छन्।",
        "हामी ती कथा सोधेर, गाउँलेसँग जाँचेर यहाँ लेख्दैछौँ, ताकि गाउँबाहिर हुर्केका छोराछोरीले पनि आफ्नो गाउँ चिनून्।",
      ],
      read: "इतिहास पढ्नुहोस्",
      archive: "पुराना तस्बिर र कागजात",
      askTitle: "हजुरबा-हजुरआमालाई सोध्नुहोस्",
      questions: [
        "हाम्रो परिवार घोर्मुमा कहिलेदेखि बस्दै आएको हो?",
        "तपाईं सानो छँदा गाउँमा के-के थिए, के थिएनन्?",
        "पहिले ल्होसार र बिहे कसरी मनाइन्थ्यो?",
        "स्याब्रु गीत र नाच कसबाट सिक्नुभयो?",
        "गाउँमा विद्यालय, बाटो र खानेपानी कसरी आयो?",
      ],
      askNote: "जवाफ फोनमा रेकर्ड गरेर हामीलाई पठाउनुहोस्। उहाँहरूको अनुमतिमा, नामसहित इतिहास पृष्ठमा राख्छौँ।",
      send: "रेकर्डिङ पठाउनुहोस्",
    },
    views: {
      title: "गाउँ र गराहरू",
      lead: [
        "भिरमा घरहरू एकअर्कासँग जोडिएर बसेका छन्, तल गराहरू फैलिएका छन्। खेत कहिले हरियो, कहिले सुनौलो हुन्छ, र जाडोमा माथिको डाँडामा हिउँ पर्छ।",
        "यहाँ घले, गोङ्बा, नेगी, लोप्चन र थिङ परिवार पुस्तौँदेखि सँगै बस्छन्।",
      ],
      moments: [
        { label: "डाँडामा हिउँ", caption: "गाउँमाथिको डाँडा सेताम्मे हुन्छ।" },
        { label: "हरिया गरा", caption: "बाली उम्रेपछि पूरै भिर हरियो देखिन्छ।" },
        { label: "मकैबारी", caption: "घरको छेउछाउमै मकै हुर्किन्छ।" },
        { label: "भिरका घर", caption: "घरबाट पारिका डाँडा देखिन्छन्।" },
      ],
      about: "गाउँबारे थप",
      photos: "थप तस्बिर",
    },
    visit: {
      title: "घोर्मु घुम्न आउँदा",
      body: "पैदल बाटो, खुला डाँडा र आँगनमा चिया। हामी पाहुनालाई खादा ओढाएर स्वागत गर्छौँ।",
      bestTime: "घुम्ने उत्तम समय",
      cta: "यात्राको तयारी",
    },
    support: {
      title: "गाउँलाई सहयोग",
      body: "गाउँका धेरैजसो काम हामी आफैँ गर्छौँ; टाढाका साथीहरूको सहयोगले त्यसलाई अझ अघि पुर्‍याउँछ। के आयो र कहाँ खर्च भयो, यहीँ राखिन्छ।",
      primary: "सहयोग गर्ने तरिका",
      secondary: "विकास आयोजनाहरू",
    },
  },
  en: {
    meta: {
      description: "Ghormu village's website: village notices and events, history, songs, dances and photos.",
    },
    hero: {
      kicker: "Rasuwa, Nepal",
      title: "Ghormu",
      lead: "When a family here holds a wedding or a Chhewar, the neighbours come to help. This is where we share news from home and keep the stories our elders tell us.",
      primary: "Village photos",
      secondary: "Read our story",
    },
    index: {
      title: "What are you looking for?",
      items: [
        { href: "/updates", title: "Notices and news", body: "Village notices, meetings and news." },
        { href: "/community/events", title: "Events calendar", body: "Festivals, meetings and gatherings coming up, with dates." },
        { href: "/about/history", title: "Village history", body: "Our ancestors' stories, old photos, and the village seen from above over the years." },
        { href: "/about/songs", title: "Songs and dances", body: "Videos of Ghormu's Syabru and Tamang songs and dances." },
        { href: "/explore/travel-guide", title: "Road and weather", body: "The way to Ghormu, how the road is now, and the weather." },
        { href: "/contact/emergency", title: "Emergency contacts", body: "Who to call for illness, an accident or a disaster." },
      ],
    },
    collection: {
      title: "The village collection",
      lead: "Songs and dances, photographs, our elders' voices, old papers and maps. What Ghormu is keeping, so that none of it gets lost.",
      flags: { songs: "Songs", photos: "Photos", voices: "Voices", papers: "Papers", maps: "Maps" },
      counts: { songs: "{n} videos", photos: "{n} photos", voices: "{n} recorded", papers: "{n} kept" },
      none: "Send the first one",
      maps: "The village in 3D",
      all: "See the whole collection",
      add: "Send what you have",
    },
    latest: {
      title: "News from the village",
      link: "All news",
      events: "Coming up",
      eventsLink: "Events calendar",
    },
    songs: {
      title: "Songs and dances",
      lead: "Watch the dancers step together in a Syabru and listen to the Tamang songs sung here in Ghormu.",
      link: "All songs and dances",
    },
    history: {
      title: "What our elders remember",
      body: [
        "How Ghormu was settled, what life was like before, which families came from where: most of this lives only in our elders' memories.",
        "We are asking about it, checking it with the village and writing it down here, so that children growing up away from Ghormu still know where they come from.",
      ],
      read: "Read the history",
      archive: "Old photos and papers",
      askTitle: "Questions to ask your grandparents",
      questions: [
        "Since when has our family lived in Ghormu?",
        "What did the village have when you were small, and what didn't it have?",
        "How were Lhosar and weddings celebrated back then?",
        "Who taught you the Syabru songs and dances?",
        "How did the school, the road and the water supply come to the village?",
      ],
      askNote: "Record the answers on your phone and send them to us. With their permission, we'll add them to the history page under their name.",
      send: "Send a recording",
    },
    views: {
      title: "The village and its fields",
      lead: [
        "The houses stand close together on the slope, with terraces spread out below them. The fields are green for part of the year and golden for another, and in the cold months snow falls on the ridge above.",
        "Ghale, Gongba, Negi, Lopchan and Thing families have lived here together for generations.",
      ],
      moments: [
        { label: "Snow on the ridge", caption: "The ridge above the village turns white." },
        { label: "Green terraces", caption: "Once the crops are up, the whole slope is green." },
        { label: "Among the maize", caption: "Maize grows right beside the houses." },
        { label: "Houses on the slope", caption: "From home you look out at the ridges across the valley." },
      ],
      about: "More about the village",
      photos: "More photos",
    },
    visit: {
      title: "Visiting Ghormu",
      body: "Footpaths, open ridges and tea in a courtyard. Guests are welcomed with a khata.",
      bestTime: "Best time to visit",
      cta: "Plan the trip",
    },
    support: {
      title: "Helping the village",
      body: "We do most of the work in the village ourselves, and help from friends far away takes it further. What comes in, and where it goes, is posted here.",
      primary: "Ways to help",
      secondary: "Development projects",
    },
  },
})
