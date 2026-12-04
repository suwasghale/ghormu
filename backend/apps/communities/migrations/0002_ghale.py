from django.db import migrations


def create_ghale(apps, schema_editor):
    apps.get_model("communities", "Community").objects.using(schema_editor.connection.alias).get_or_create(
        slug="ghale", defaults={"name": "Ghale", "nepali_name": "घले", "code_prefix": "GH"}
    )


class Migration(migrations.Migration):
    dependencies = [("communities", "0001_initial")]
    operations = [migrations.RunPython(create_ghale, migrations.RunPython.noop)]

