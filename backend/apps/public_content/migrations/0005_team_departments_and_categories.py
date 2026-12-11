"""
The team's departments and the kinds of contribution, so the admin has
something to choose from on day one. Labels only: no people, no records.
A department with nobody in it is not shown; editors rename, reorder or
add to both lists in the admin.
"""

from django.db import migrations

DEPARTMENTS = [
    ("founding", "परिकल्पना तथा विकास", "Founding and development"),
    ("management", "व्यवस्थापन", "Management"),
    ("content", "सामग्री तथा सम्पादन", "Content and editing"),
    ("culture", "सांस्कृतिक अभिलेखीकरण", "Cultural documentation"),
    ("media", "सञ्चार तथा सामाजिक सञ्जाल", "Media and communication"),
    ("community", "सामुदायिक समन्वय", "Community coordination"),
    ("advisors", "सल्लाहकार", "Advisors"),
]

CATEGORIES = [
    ("photography", "तस्बिर", "Photographs"),
    ("video", "भिडियो", "Video"),
    ("audio", "अडियो", "Audio"),
    ("oral-history", "मौखिक इतिहास", "Oral history"),
    ("documents", "ऐतिहासिक दस्तावेज", "Historical documents"),
    ("cultural-knowledge", "सांस्कृतिक ज्ञान", "Cultural knowledge"),
    ("language", "भाषिक ज्ञान", "Language"),
    ("financial", "आर्थिक सहयोग", "Financial support"),
    ("material", "भौतिक सहयोग", "Material support"),
    ("technical", "प्राविधिक सहयोग", "Technical support"),
    ("volunteering", "स्वयंसेवा", "Volunteering"),
    ("translation", "अनुवाद", "Translation"),
    ("research", "अनुसन्धान", "Research"),
    ("advice", "सल्लाह तथा मार्गदर्शन", "Advice and guidance"),
    ("other", "अन्य सहयोग", "Other help"),
]


def add_labels(apps, schema_editor):
    for model_name, rows in (("TeamDepartment", DEPARTMENTS), ("ContributionCategory", CATEGORIES)):
        model = apps.get_model("public_content", model_name)
        for order, (slug, name_ne, name_en) in enumerate(rows, start=1):
            model.objects.get_or_create(
                slug=slug, defaults={"name_ne": name_ne, "name_en": name_en, "sort_order": order * 10}
            )


def remove_labels(apps, schema_editor):
    apps.get_model("public_content", "TeamDepartment").objects.filter(
        slug__in=[slug for slug, *_ in DEPARTMENTS], memberships__isnull=True
    ).delete()
    apps.get_model("public_content", "ContributionCategory").objects.filter(
        slug__in=[slug for slug, *_ in CATEGORIES], contributions__isnull=True
    ).delete()


class Migration(migrations.Migration):
    dependencies = [("public_content", "0004_people_and_contributions")]

    operations = [migrations.RunPython(add_labels, remove_labels)]
