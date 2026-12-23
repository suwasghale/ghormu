"""
What the Customs and festivals page said when it became editable, with the
life ceremonies corrected and put in order by the site's owner. Editors
change it in the admin; this only makes sure the page is not empty.
"""

from django.db import migrations
from django.utils import timezone

# Section, name (Nepali, English, Tamang), description (Nepali, English)
ENTRIES = [
    (
        "community",
        "घले संस्कृति",
        "Ghale culture",
        "",
        "घले समुदायका चलन, थर र कथाहरू बुढापाकासँग बसेर लेख्दैछौँ। तपाईंलाई थाहा छ भने हामीलाई सुनाउनुहोस्।",
        "We are writing down the Ghale community's customs, clans and stories with the help of its elders. If you know them, tell us.",
    ),
    (
        "community",
        "तामाङ संस्कृति",
        "Tamang culture",
        "",
        "तामाङ भाषा, ताम्बा गीत, डम्फुको तालमा नाच र बौद्ध चलन यहाँको दैनिक जीवनकै हिस्सा हुन्।",
        "The Tamang language, Tamba songs, dancing to the damphu drum and Buddhist practice are part of everyday life here.",
    ),
    (
        "festival",
        "ल्होसार",
        "Lhosar",
        "",
        "नयाँ वर्षको स्वागत गर्ने प्रमुख चाड। परम्परागत पहिरनमा सजिएर नाचगान, भेटघाट र मीठा परिकारसँग मनाइन्छ।",
        "The main festival welcoming the new year, celebrated in traditional dress with song and dance, visits and festive food.",
    ),
    (
        "festival",
        "दशैँ",
        "Dashain",
        "",
        "परिवार भेला हुने, ठूलाबडासँग आशीर्वाद लिने र खुसी साटासाट गर्ने चाड।",
        "A festival when families gather, receive blessings from their elders and share their joy.",
    ),
    (
        "ceremony",
        "न्वारन",
        "Nwaran",
        "",
        "बच्चा जन्मेपछि गरिने पहिलो संस्कार, जसमा बच्चाको नाम राखिन्छ।",
        "The first ceremony after a birth, when the baby is given a name.",
    ),
    (
        "ceremony",
        "छेवर",
        "Chhewar",
        "",
        "बालकको पहिलो पटक कपाल काट्ने संस्कार। आफन्त र गाउँलेहरू बालकलाई आशीर्वाद दिन जम्मा हुन्छन्।",
        "A boy's first haircut. Relatives and villagers gather to give the child their blessings.",
    ),
    (
        "ceremony",
        "विवाह",
        "Marriage",
        "",
        "दुई परिवार जोडिन्छन्, र गाउँभरका परिवार आ-आफ्नो सहयोग लिएर आइपुग्छन्।",
        "Two families are joined, and families from across the village come with their share of help.",
    ),
    (
        "ceremony",
        "गुफा बस्ने",
        "Gufa Basne",
        "Chham Tipala",
        "यो लामाहरूले मात्र गर्ने संस्कार हो।",
        "This ceremony is only for Lamas.",
    ),
    (
        "ceremony",
        "मित/मितिनी लगाउने",
        "Mit and Mitini",
        "",
        "दुई जनाले एकअर्कालाई मित वा मितिनी बनाएर आफन्तजस्तै नाता गाँस्ने चलन।",
        "Two people become mit (men) or mitini (women) to each other, a bond of friendship kept like family.",
    ),
    (
        "ceremony",
        "मृत्यु संस्कार",
        "Death rites",
        "",
        "कसैको मृत्यु हुँदा गरिने अन्तिम संस्कार। आफन्त र गाउँलेहरू शोकमा परेको परिवारलाई साथ दिन जम्मा हुन्छन्।",
        "The last rites when someone dies. Relatives and villagers gather to stand by the grieving family.",
    ),
    (
        "heritage",
        "भेषभूषा",
        "Dress",
        "",
        "चाडपर्व र संस्कारमा लगाइने परम्परागत पहिरन र गरगहना।",
        "Traditional clothing and jewellery worn for festivals and rites.",
    ),
    (
        "heritage",
        "परिकार",
        "Food",
        "",
        "घरमा र चाडपर्वमा पकाइने खानेकुरा।",
        "What gets cooked at home, and for festivals.",
    ),
    (
        "heritage",
        "गीत-संगीत",
        "Music",
        "",
        "चाडपर्व र जमघटमा गाइने गीत र बजाइने बाजा।",
        "Songs sung and instruments played at festivals and gatherings.",
    ),
    (
        "heritage",
        "नाच",
        "Dance",
        "",
        "उत्सवमा सामूहिक रूपमा नाचिने परम्परागत नाच।",
        "Traditional dances performed together at celebrations.",
    ),
    (
        "heritage",
        "घर र वास्तुकला",
        "Homes & architecture",
        "",
        "स्थानीय ढुङ्गा, काठ र माटोबाट बनेका घर र संरचना।",
        "Houses and structures built from local stone, wood and earth.",
    ),
    (
        "heritage",
        "धर्म र आस्था",
        "Faith",
        "",
        "धार्मिक स्थल र पूजाआजासँग जोडिएका आस्था र परम्परा।",
        "Beliefs and traditions tied to religious sites and worship.",
    ),
    (
        "heritage",
        "उखान-टुक्का",
        "Proverbs",
        "",
        "बुढापाकाले अझै प्रयोग गर्ने उखान, भनाइ र कथा।",
        "The sayings and stories our elders still use.",
    ),
    (
        "heritage",
        "मातृभाषा",
        "Mother tongue",
        "",
        "घरमा बोलिने भाषा, र त्यसलाई बोलीचालीमै राख्ने उपाय।",
        "The languages spoken at home, and how to keep them spoken.",
    ),
]


def add_entries(apps, schema_editor):
    CultureEntry = apps.get_model("public_content", "CultureEntry")

    if CultureEntry.objects.exists():
        return

    for order, row in enumerate(ENTRIES, start=1):
        section, name_ne, name_en, name_tamang, description_ne, description_en = row
        CultureEntry.objects.create(
            section=section,
            name_ne=name_ne,
            name_en=name_en,
            name_tamang=name_tamang,
            description_ne=description_ne,
            description_en=description_en,
            sort_order=order * 10,
            status="published",
            published_at=timezone.now(),
        )


class Migration(migrations.Migration):
    dependencies = [("public_content", "0018_culture_entries")]

    operations = [migrations.RunPython(add_entries, migrations.RunPython.noop)]
