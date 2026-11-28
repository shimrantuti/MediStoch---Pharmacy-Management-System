from django.db import migrations

ROLES = ["ADMIN", "SELLER"]


def create_roles(apps, schema_editor):
    Group = apps.get_model("auth", "Group")
    for name in ROLES:
        Group.objects.get_or_create(name=name)


class Migration(migrations.Migration):
    """The permission classes rely on the ADMIN and SELLER groups existing, so
    create them automatically on every environment instead of by hand."""

    dependencies = [
        ("inventory", "0004_batch_inventory_status"),
        ("auth", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(create_roles, migrations.RunPython.noop),
    ]
