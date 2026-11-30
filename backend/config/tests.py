from types import ModuleType
from unittest.mock import patch

from django.apps import apps
from django.conf import settings
from django.urls import get_resolver, reverse
from rest_framework.permissions import IsAuthenticated
from rest_framework.renderers import JSONRenderer
from rest_framework.settings import api_settings
from rest_framework.test import APIRequestFactory, APITestCase
from rest_framework.views import APIView

from . import celery_app


class ConfigurationTests(APITestCase):
    def test_root_health_check_is_public(self):
        self.assertEqual(reverse("health-check"), "/")
        response = self.client.get("/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})

    def test_feature_urlconfs_are_mounted(self):
        mounts = {
            str(route.pattern): route.urlconf_name.__name__
            for route in get_resolver().url_patterns
            if isinstance(getattr(route, "urlconf_name", None), ModuleType)
        }
        self.assertEqual(mounts.get("api/auth/"), "authentication.urls")
        self.assertEqual(mounts.get("api/documents/"), "documents.urls")
        self.assertEqual(mounts.get("api/invoices/"), "invoice.urls")

    def test_password_validation_is_left_to_serializers(self):
        self.assertEqual(settings.AUTH_PASSWORD_VALIDATORS, [])

    def test_drf_and_feature_apps_are_installed(self):
        for app_name in ("rest_framework", "authentication", "documents", "invoice"):
            with self.subTest(app=app_name):
                self.assertTrue(apps.is_installed(app_name))

    def test_drf_defaults_to_authenticated_json_api(self):
        self.assertEqual(api_settings.DEFAULT_PERMISSION_CLASSES, [IsAuthenticated])
        self.assertEqual(api_settings.DEFAULT_RENDERER_CLASSES, [JSONRenderer])
        response = APIView.as_view()(APIRequestFactory().get("/api/example/"))
        self.assertIn(response.status_code, (401, 403))

    def test_celery_uses_django_broker_configuration(self):
        with (
            patch.dict("os.environ", {"CELERY_BROKER_URL": ""}),
            self.settings(CELERY_BROKER_URL="redis://localhost:6379/2"),
        ):
            self.assertEqual(celery_app.main, "config")
            self.assertEqual(celery_app.conf.broker_url, "redis://localhost:6379/2")
