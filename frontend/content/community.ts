import { bilingual } from "./bilingual"

/**
 * Community pages. Clan histories are deliberately not written here: they
 * belong to each community to tell, and are collected with them.
 */
export default bilingual({
  ne: {
    overview: {
      title: "समुदायको परिचय",
      lead: "घोर्मुका परिवार र थरहरू, र तिनका कार्यक्रम तथा सहयोगको हिसाब राख्न हामीले बनाउँदै गरेको प्रणाली।",
      introTitle: "एउटै गाउँ, धेरै समुदाय",
      intro: [
        "घोर्मुमा घले, गोङ्बा, नेगी, लोप्चन र थिङ समुदाय पुस्तौँदेखि सँगै बस्दै आएका छन्। हरेक थरको आफ्नै इतिहास र जिम्मेवारी छ, र विवाह, छेवर, गुफा बस्नेजस्ता संस्कारमा सबै एकअर्काको साथमा उभिन्छन्।",
        "यही आपसी सहयोगको परम्परालाई सुरक्षित र पारदर्शी बनाउन समुदाय पोर्टल बनाइँदैछ।",
      ],
      surnamesTitle: "थर समुदायहरू",
      surnamesLink: "सबै समुदाय हेर्नुहोस्",
      portalTitle: "समुदाय पोर्टलले के गर्छ?",
      portalLead: "व्यवस्थापकले समुदायको हिसाब राख्छन्। पहुँच पाएका परिवारले आफूले दिएको र पाएको योगदान हेर्न सक्छन्।",
      features: [
        { title: "परिवारको अभिलेख", body: "हरेक परिवारको स्थायी कोड र विवरण, जुन दशकौँसम्म नबदलिने गरी सुरक्षित रहन्छ।" },
        { title: "कार्यक्रम र सहयोग", body: "विवाह, छेवर, गुफा बस्नेजस्ता कार्यक्रममा परेको सहयोगको तटस्थ र सही हिसाब।" },
        { title: "पारदर्शी हिसाब", body: "कुल संकलन, खर्च र हस्तान्तरणको स्पष्ट विवरण, नेपाली भाषामा।" },
        { title: "गोपनीयता", body: "एउटा समुदायको विवरण अर्को समुदायले हेर्न पाउँदैन; परिवारले आफ्नो मात्र विवरण हेर्छ।" },
      ],
      portalCta: "समुदाय पोर्टलमा जानुहोस्",
      portalNote: "पहुँचका लागि घले समुदायका प्रशासकलाई आफ्नो प्रमाणित इमेल र परिवारको कोड दिनुहोस्।",
      eventsTitle: "आगामी कार्यक्रम",
      eventsLink: "कार्यक्रम पात्रो हेर्नुहोस्",
    },
    surnames: {
      title: "थर समुदायहरू",
      lead: "घोर्मुका थर समुदाय र समुदाय पोर्टलमा उनीहरूको अवस्था।",
      statusFirst: "पोर्टल: पहिलो चरणमा",
      statusNext: "पोर्टल: आगामी",
      helpTitle: "आफ्नो समुदायको कथा लेख्न सघाउनुहोस्",
      helpBody: "हरेक समुदायको इतिहास, उत्पत्ति र परम्परा उनीहरू आफैँले भन्नुपर्छ। तपाईंलाई आफ्नो थरको कथा थाहा छ भने हामीलाई सम्पर्क गर्नुहोस्।",
      helpCta: "सम्पर्क गर्नुहोस्",
      clans: [
        { name: "घले", latin: "Ghale", first: true },
        { name: "गोङ्बा र नेगी", latin: "Gongba and Negi", first: false },
        { name: "लोप्चन", latin: "Lopchan", first: false },
        { name: "थिङ", latin: "Thing", first: false },
      ],
    },
    events: {
      title: "कार्यक्रम पात्रो",
      lead: "घोर्मुका चाडपर्व, बैठक र सामुदायिक कार्यक्रमहरू।",
      upcoming: "आगामी कार्यक्रम",
      past: "सम्पन्न कार्यक्रम",
      emptyTitle: "अहिले कुनै कार्यक्रम तय भएको छैन",
      emptyBody: "नयाँ कार्यक्रम तय हुनासाथ यहाँ देखिनेछ। वर्षभरि मनाइने चाडपर्वबारे संस्कृति पृष्ठमा पढ्नुहोस्।",
      emptyAction: "चाडपर्वबारे पढ्नुहोस्",
      loadFailed: "कार्यक्रमहरू अहिले लोड हुन सकेनन्। केही समयपछि फेरि हेर्नुहोस्।",
      categories: {
        festival: "चाडपर्व",
        ceremony: "संस्कार",
        meeting: "बैठक",
        community: "सामुदायिक कार्यक्रम",
        sports: "खेलकुद",
        other: "अन्य",
      },
    },
  },
  en: {
    overview: {
      title: "Community Overview",
      lead: "The families and clans of Ghormu, and the system we are building to keep the record of their events and contributions.",
      introTitle: "One village, many communities",
      intro: [
        "The Ghale, Gongba, Negi, Lopchan and Thing communities have lived together in Ghormu for generations. Each clan has its own history and responsibilities, and at weddings, Chhewar, Gufa Basne and other rites, everyone stands by one another.",
        "The community portal is being built to keep this tradition of mutual support safe and transparent.",
      ],
      surnamesTitle: "Clan communities",
      surnamesLink: "See all communities",
      portalTitle: "What the community portal does",
      portalLead: "Community administrators keep the register. Families with access can check what they gave and received.",
      features: [
        { title: "Family records", body: "A permanent code and details for every family, kept safe and unchanged for decades." },
        { title: "Events and contributions", body: "A neutral, accurate record of contributions at weddings, Chhewar, Gufa Basne and other events." },
        { title: "Transparent accounts", body: "Clear totals, expenses and handovers, in Nepali." },
        { title: "Privacy", body: "No community sees another's records; a family sees only its own." },
      ],
      portalCta: "Go to the community portal",
      portalNote: "For Ghale family access, give your verified account email and family code to your community administrator.",
      eventsTitle: "Coming up",
      eventsLink: "See the events calendar",
    },
    surnames: {
      title: "Surname Communities",
      lead: "Ghormu's clan communities and where each stands with the community portal.",
      statusFirst: "Portal: first phase",
      statusNext: "Portal: coming next",
      helpTitle: "Help write your community's story",
      helpBody: "Each community's history, origins and traditions are theirs to tell. If you know your clan's story, please get in touch.",
      helpCta: "Get in touch",
      clans: [
        { name: "Ghale", latin: "घले", first: true },
        { name: "Gongba and Negi", latin: "गोङ्बा र नेगी", first: false },
        { name: "Lopchan", latin: "लोप्चन", first: false },
        { name: "Thing", latin: "थिङ", first: false },
      ],
    },
    events: {
      title: "Events Calendar",
      lead: "Festivals, meetings and community programmes in Ghormu.",
      upcoming: "Coming up",
      past: "Past events",
      emptyTitle: "Nothing is scheduled right now",
      emptyBody: "New events will appear here as soon as they are set. Read about the festivals of the year on the culture page.",
      emptyAction: "Read about the festivals",
      loadFailed: "Events could not be loaded right now. Please check again shortly.",
      categories: {
        festival: "Festival",
        ceremony: "Ceremony",
        meeting: "Meeting",
        community: "Community programme",
        sports: "Sports",
        other: "Other",
      },
    },
  },
})
