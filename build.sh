#!/usr/bin/env bash
# Build step for Render (or any similar host).
set -o errexit

pip install -r requirements.txt
python manage.py collectstatic --no-input
python manage.py migrate --no-input

# Create or update the admin from DJANGO_SUPERUSER_USERNAME / _PASSWORD (/ _EMAIL).
# Safe to re-run. To reset the admin login, change these variables in the hosting
# dashboard and redeploy.
python manage.py shell <<'PY'
import os
from django.contrib.auth import get_user_model

User = get_user_model()
username = os.environ.get("DJANGO_SUPERUSER_USERNAME")
password = os.environ.get("DJANGO_SUPERUSER_PASSWORD")

if username and password:
    user, created = User.objects.get_or_create(username=username)
    user.email = os.environ.get("DJANGO_SUPERUSER_EMAIL", user.email)
    user.is_staff = True
    user.is_superuser = True
    user.is_active = True
    user.set_password(password)
    user.save()
    print("Admin user", "created:" if created else "updated:", username)
else:
    print("DJANGO_SUPERUSER_USERNAME / PASSWORD not set; skipping admin creation")
PY

# Optional demo data and demo logins. In the hosting dashboard set
# SEED_DEMO_DATA=true and DEMO_PASSWORD=<a password meant only for the demo>.
if [ "${SEED_DEMO_DATA:-}" = "true" ]; then
  python manage.py seed_demo
fi
