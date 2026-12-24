import { bilingual } from "./bilingual"

/**
 * The animated road map from Kathmandu to Ghormu.
 *
 * content/route-line.json is the road itself, about 82 km, from
 * OpenStreetMap (ODbL, credited under the map): the way the bus goes, by
 * Bidur, Betrawati, Kalikasthan and Jibjibe, as the site's owner gave it.
 * It is the road as it was before the flood of 26 August 2026, which took
 * the bridges at Betrawati: about 200 m there is a straight line. The named
 * places help people find their way; they are not a list of bus stops.
 */
export default bilingual({
  ne: {
    title: "नक्सामा काठमाडौँदेखि घोर्मु",
    lead: "बटन थिचेर बसपार्कदेखि गाउँसम्मको बाटो हेर्नुहोस्।",
    trip: "काठमाडौँदेखि घोर्मु",
    play: "यात्रा सुरु गर्नुहोस्",
    resume: "चलाउनुहोस्",
    pause: "रोक्नुहोस्",
    again: "फेरि हेर्नुहोस्",
    loading: "नक्सा खुल्दैछ…",
    unsupported: "यो ब्राउजरमा चल्ने नक्सा खुल्न सकेन। बाटो माथिको चित्रमा छ।",
    vehicle: "सवारी",
    motorcycle: "मोटरसाइकल",
    bus: "बस",
    along: "बाटोमा कहाँसम्म",
    distance: "{total} मध्ये {km} किलोमिटर",
    fullScreen: "पूरा स्क्रिनमा हेर्नुहोस्",
    leaveFullScreen: "पूरा स्क्रिनबाट बाहिर",
    places: {
      start: "नयाँ बसपार्क",
      tokha: "टोखा",
      gurje: "गुर्जे भञ्ज्याङ",
      chhahare: "छहरे",
      dhikure: "ढिकुरे",
      bidur: "बिदुर",
      dhunge: "ढुङ्गे, त्रिशूली",
      bhainse: "भैंसे",
      betrawati: "बेत्रावती",
      kalikasthan: "कालिकास्थान",
      ghumti: "घुम्ती",
      jibjibe: "जिबजिबे",
      kimarjung: "किमार्जुङ",
      sarsyoo: "सर्स्यू",
      ghormu: "घोर्मु",
    },
    flooded: "बाढीले असर गरेको बाटो",
    turn: "घुम्तीबाट दाहिने लाग्नुहोस्",
    turnNote: "घुम्तीमा बाटो छुट्टिन्छ। घोर्मु जान दाहिने बाटो लाग्नुहोस्। देब्रे बाटो धुन्चे पुग्छ।",
    note: "बस पनि यही बाटो जान्छ।",
    flood:
      "२०८३ भदौ १० को बाढीले ढुङ्गेदेखि बेत्रावतीसम्मको करिब १० किलोमिटर बाटो बिगार्‍यो। त्यसमध्ये करिब ४ किलोमिटर त नदीले नै बगायो। अहिले बाटो फेरि खुलेको छ (२०८३ पुस)। नक्सामा बाढीअघिको बाटो छ, र बाढीले असर गरेको भाग रातो छ।",
    floodSource: "स्रोत: सडक विभागको निरीक्षण, अनलाइनखबर",
    credits: "बाटो: © OpenStreetMap का योगदानकर्ता · तस्बिर: Sentinel-2 cloudless २०२४, EOX IT Services GmbH (CC BY-NC-SA 4.0, परिमार्जित Copernicus Sentinel डेटा) · भू-आकृति: Mapzen, AWS Open Data",
    link: "नक्सामा बाटो हेर्नुहोस्",
  },
  en: {
    title: "Kathmandu to Ghormu on the map",
    lead: "Press play and follow the road from the bus park to the village.",
    trip: "Kathmandu to Ghormu",
    play: "Start the journey",
    resume: "Play",
    pause: "Pause",
    again: "Watch again",
    loading: "Opening the map…",
    unsupported: "The moving map can't open in this browser. The drawing above shows the road.",
    vehicle: "Vehicle",
    motorcycle: "Motorcycle",
    bus: "Bus",
    along: "Position along the road",
    distance: "{km} of {total} km",
    fullScreen: "View full screen",
    leaveFullScreen: "Leave full screen",
    places: {
      start: "New Bus Park",
      tokha: "Tokha",
      gurje: "Gurje Bhanjyang",
      chhahare: "Chhahare",
      dhikure: "Dhikure",
      bidur: "Bidur",
      dhunge: "Dhunge, Trishuli",
      bhainse: "Bhainse",
      betrawati: "Betrawati",
      kalikasthan: "Kalikasthan",
      ghumti: "Ghumti",
      jibjibe: "Jibjibe",
      kimarjung: "Kimarjung",
      sarsyoo: "Sarsyoo",
      ghormu: "Ghormu",
    },
    flooded: "Flood-affected road",
    turn: "Turn right at Ghumti",
    turnNote: "The road splits at Ghumti. Take the right-hand road for Ghormu. The left one goes to Dhunche.",
    note: "The bus takes this road too.",
    flood:
      "The flood of 26 August 2026 damaged about 10 km of road from Dhunge to Betrawati, and the river carried away about 4 km of it. The road is open again (December 2026). The map shows it as it was before the flood, with the affected part in red.",
    floodSource: "Source: Department of Roads inspection, reported by Onlinekhabar",
    credits: "Road: © OpenStreetMap contributors · Imagery: Sentinel-2 cloudless 2024, EOX IT Services GmbH (CC BY-NC-SA 4.0, modified Copernicus Sentinel data) · Terrain: Mapzen, AWS Open Data",
    link: "See the road on the map",
  },
})
