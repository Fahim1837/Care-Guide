import json
import re
from base64 import urlsafe_b64decode
from datetime import timedelta
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from runpy import run_path
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from django.contrib.auth import get_user_model
from django.conf import global_settings, settings
from django.core import mail
from django.core.cache import cache
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.test import APIRequestFactory, APITestCase
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import AccessToken

from .models import EmailVerification, GoogleIdentity


@override_settings(
    PUBLIC_APP_URL="http://testserver",
    PUBLIC_API_URL="",
    RECRUITER_PASSWORD="demo-test-password",
    GOOGLE_CLIENT_ID="test-client",
    GOOGLE_CLIENT_SECRET="test-secret",
)
class AuthenticationTests(APITestCase):
    registration = {
        "first_name": "Ada", "last_name": "Lovelace", "email": "Ada@example.com",
        "password": "testpass", "confirm_password": "testpass",
    }

    def setUp(self):
        cache.clear()

    def post_auth(self, action, payload):
        return self.client.post(f"/api/auth/{action}/", payload, format="json")

    def register(self):
        with patch("secrets.randbelow", return_value=42):
            return self.post_auth("register", self.registration)

    def assert_bearer_user(self, token, username):
        request = APIRequestFactory().get("/", HTTP_AUTHORIZATION=f"Bearer {token}")
        view = APIView()
        view.args, view.kwargs = (), {}
        user = view.initialize_request(request).user
        self.assertEqual(user.username, username)
        self.assertEqual(AccessToken(token)["user_id"], str(user.pk))

    def test_project_authentication_models_have_uuid7_and_timestamps(self):
        user = get_user_model().objects.create_user("uuid-user")
        for model in (get_user_model(), EmailVerification, GoogleIdentity):
            with self.subTest(model=model):
                instance = model()
                self.assertEqual(instance.pk.version, 7)
                self.assertIsNotNone(model._meta.get_field("created_at"))
                self.assertIsNotNone(model._meta.get_field("updated_at"))
        self.assertEqual(user.pk.version, 7)

    def test_registration_validation_and_sign_in(self):
        for changes in ({"password": "1234567", "confirm_password": "1234567"},
                        {"confirm_password": "different"}):
            response = self.post_auth("register", {**self.registration, **changes})
            self.assertEqual(response.status_code, 400)
            self.assertIsInstance(response.json()["error"], str)
        self.assertEqual(self.register().status_code, 202)
        credentials = {"username": "ADA@example.com", "password": "testpass"}
        self.assertEqual(self.post_auth("login", credentials).status_code, 401)
        self.assertIn("000042", mail.outbox[-1].body)
        data = {"email": "Ada@example.com", "code": "000042"}
        self.assertEqual(self.post_auth("verify", data).status_code, 200)
        self.assertEqual(self.post_auth("verify", data).status_code, 400)
        response = self.post_auth("login", credentials)
        self.assertEqual(response.status_code, 200)
        self.assert_bearer_user(response.json()["token"], "ada@example.com")

    def test_resend_rotates_codes_and_email_link_is_browser_bound(self):
        self.assertEqual(self.register().status_code, 202)
        payload = {"email": "ada@example.com"}
        self.assertEqual(self.post_auth("resend", payload).status_code, 429)
        with (
            patch("django.utils.timezone.now", return_value=timezone.now() + timedelta(minutes=2)),
            patch("secrets.randbelow", return_value=43),
        ):
            self.assertEqual(self.post_auth("resend", payload).status_code, 202)
        self.assertEqual(self.post_auth("verify", {**payload, "code": "000042"}).status_code, 400)
        link = re.search(r"verify_token=([\w-]+)", mail.outbox[-1].body)[1]
        data = {**payload, "link": link}
        other_browser = self.client_class()
        self.assertEqual(other_browser.post("/api/auth/verify/", data, format="json").status_code, 400)
        self.assertEqual(self.post_auth("verify", data).status_code, 200)

    def test_expired_code_and_attempt_limit(self):
        self.assertEqual(self.register().status_code, 202)
        payload = {"email": "ada@example.com", "code": "000042"}
        with patch("django.utils.timezone.now", return_value=timezone.now() + timedelta(minutes=16)):
            self.assertEqual(self.post_auth("verify", payload).status_code, 400)
        for _ in range(5):
            self.assertEqual(self.post_auth("verify", {**payload, "code": "123456"}).status_code, 400)
        self.assertEqual(self.post_auth("verify", payload).status_code, 400)

    def test_recruiter_autofill_and_login(self):
        response = self.client.get("/api/auth/demo/")
        self.assertEqual(response.status_code, 200)
        credentials = response.json()
        self.assertEqual(credentials, {"username": "Recruiter", "password": "demo-test-password"})
        response = self.post_auth("login", credentials)
        self.assertEqual(response.status_code, 200)
        self.assert_bearer_user(response.json()["token"], "Recruiter")
        with self.settings(RECRUITER_PASSWORD=None):
            self.assertEqual(self.client.get("/api/auth/demo/").status_code, 404)

    def test_recovery_is_neutral_and_link_can_only_be_used_once(self):
        user = get_user_model().objects.create_user("ada", "ada@example.com", "old-password")
        login = self.post_auth("login", {"username": "ada", "password": "old-password"})
        old_token = login.json()["token"]
        unknown = self.post_auth("forgot-password", {"email": "unknown@example.com"})
        self.assertEqual(len(mail.outbox), 0)
        known = self.post_auth("forgot-password", {"email": user.email})
        self.assertEqual(known.status_code, 200)
        self.assertEqual(known.json(), unknown.json())
        url = re.search(r"http://testserver(\S+)", mail.outbox[-1].body)[1]
        self.client = self.client_class(enforce_csrf_checks=True)
        reset = self.client.get(url, follow=True)
        self.assertContains(reset, "csrfmiddlewaretoken")
        form_url = reset.redirect_chain[-1][0]
        form_data = {"new_password1": "new-password", "new_password2": "new-password"}
        self.assertEqual(self.client.post(form_url, form_data).status_code, 403)
        form_data["csrfmiddlewaretoken"] = self.client.cookies["csrftoken"].value
        self.assertEqual(self.client.post(form_url, form_data).status_code, 302)
        user.refresh_from_db()
        self.assertTrue(user.check_password("new-password"))
        self.assertContains(self.client.get(url, follow=True), "invalid or expired")
        with self.assertRaises(AuthenticationFailed):
            self.assert_bearer_user(old_token, "ada")

    def start_google(self):
        response = self.client.get("/api/auth/google/start/")
        self.assertEqual(response.status_code, 302)
        query = parse_qs(urlsplit(response.url).query)
        self.assertEqual(query["code_challenge_method"], ["S256"])
        return query["state"][0]

    def test_google_flow_and_completion_replay(self):
        start = self.client.get("/api/auth/google/start/")
        query = parse_qs(urlsplit(start.url).query)
        state = query["state"][0]
        profile = {
            "sub": "google-user", "email": "google@example.com", "email_verified": True,
        }
        with patch("authentication.views.urlopen", side_effect=[
            BytesIO(b'{"access_token": "provider-token"}'),
            BytesIO(json.dumps(profile).encode()),
        ]) as exchange:
            response = self.client.get("/api/auth/google/callback/", {"code": "code", "state": state})
        token_request, userinfo_request = exchange.call_args_list
        form = parse_qs(token_request.kwargs["data"].decode())
        self.assertEqual(form["redirect_uri"], query["redirect_uri"])
        self.assertEqual(form["code"], ["code"])
        verifier = form["code_verifier"][0]
        self.assertEqual(
            sha256(verifier.encode()).digest(), urlsafe_b64decode(query["code_challenge"][0] + "="),
        )
        self.assertEqual(userinfo_request.args[0].get_header("Authorization"), "Bearer provider-token")
        self.assertTrue(response.url.endswith("/#google-complete"))
        response = self.post_auth("google/complete", {})
        self.assertEqual(response.status_code, 200)
        self.assert_bearer_user(response.json()["token"], "google@example.com")
        self.assertEqual(self.post_auth("google/complete", {}).status_code, 401)

    @override_settings(
        PUBLIC_APP_URL="http://localhost:3000",
        PUBLIC_API_URL="https://api.example.com",
        CORS_ALLOWED_ORIGINS=["http://localhost:3000"],
        CORS_ALLOW_CREDENTIALS=True,
    )
    def test_google_completes_through_an_https_tunnel(self):
        with patch.dict("os.environ", {
            "DJANGO_ENV": "development",
            "DJANGO_PUBLIC_API_URL": settings.PUBLIC_API_URL,
            "DJANGO_ALLOW_CROSS_SITE_SESSION_COOKIE": "1",
        }):
            config = run_path(str(Path(settings.BASE_DIR) / "config" / "settings.py"))
        with self.settings(
            SESSION_COOKIE_SAMESITE=config.get("SESSION_COOKIE_SAMESITE", global_settings.SESSION_COOKIE_SAMESITE),
            SESSION_COOKIE_SECURE=config.get("SESSION_COOKIE_SECURE", global_settings.SESSION_COOKIE_SECURE),
        ):
            start = self.client.get(reverse("auth-google-start"), secure=True)
            self.assertEqual(start.status_code, 302)
            cookie = start.cookies[settings.SESSION_COOKIE_NAME]
            self.assertEqual(cookie["samesite"], "None")
            self.assertTrue(cookie["secure"])
            self.assertTrue(cookie["httponly"])

            state = parse_qs(urlsplit(start.url).query)["state"][0]
            with patch("authentication.views.GoogleViewSet.fetch_profile", return_value={
                "sub": "tunnel-google-user", "email": "tunnel@example.com", "email_verified": True,
            }):
                callback = self.client.get(
                    reverse("auth-google-callback"), {"code": "code", "state": state}, secure=True,
                )
            self.assertRedirects(callback, "http://localhost:3000/#google-complete", fetch_redirect_response=False)

            complete = reverse("auth-google-complete")
            request = {"format": "json", "secure": True, "HTTP_ORIGIN": settings.PUBLIC_APP_URL}
            missing_session = self.client_class().post(complete, {}, **request)
            self.assertEqual(missing_session.status_code, 401)
            self.assertEqual(missing_session.json(), {"error": "Google sign-in expired. Please try again."})
            response = self.client.post(complete, {}, **request)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response["Access-Control-Allow-Origin"], settings.PUBLIC_APP_URL)
            self.assertEqual(response["Access-Control-Allow-Credentials"], "true")
            self.assert_bearer_user(response.json()["token"], "tunnel@example.com")
            self.assertEqual(self.client.post(complete, {}, **request).status_code, 401)

    def test_cross_site_session_cookie_opt_in_is_limited_to_https_development(self):
        for mode, api_url, enable in (
            ("development", "https://api.example.com", "0"),
            ("development", "http://localhost:8000", "1"),
            ("test", "https://api.example.com", "1"),
        ):
            with self.subTest(mode=mode, api_url=api_url, enable=enable), patch.dict("os.environ", {
                "DJANGO_ENV": mode,
                "DJANGO_PUBLIC_API_URL": api_url,
                "DJANGO_ALLOW_CROSS_SITE_SESSION_COOKIE": enable,
            }):
                config = run_path(str(Path(settings.BASE_DIR) / "config" / "settings.py"))
                self.assertEqual(
                    config.get("SESSION_COOKIE_SAMESITE", global_settings.SESSION_COOKIE_SAMESITE), "Lax",
                )

    def test_google_rejects_bad_state_and_existing_email(self):
        self.start_google()
        with patch("authentication.views.GoogleViewSet.fetch_profile") as exchange:
            response = self.client.get("/api/auth/google/callback/", {"code": "code", "state": "wrong"})
        exchange.assert_not_called()
        self.assertTrue(response.url.endswith("/#google-error"))
        get_user_model().objects.create_user("ada", "ada@example.com", "old-password")
        state = self.start_google()
        with patch("authentication.views.GoogleViewSet.fetch_profile", return_value={
            "sub": "unlinked", "email": "ada@example.com", "email_verified": True,
        }):
            response = self.client.get("/api/auth/google/callback/", {"code": "code", "state": state})
        self.assertTrue(response.url.endswith("/#google-error"))
        self.assertEqual(self.post_auth("google/complete", {}).status_code, 401)

    def test_workspace_profile_requires_token_and_returns_account_name(self):
        path = reverse("auth-profile-me")
        self.assertEqual(self.client.get(path).status_code, 401)
        self.client.credentials(HTTP_AUTHORIZATION="Bearer invalid")
        self.assertEqual(self.client.get(path).status_code, 401)

        user = get_user_model().objects.create_user(
            "ada", first_name="Ada", last_name="Lovelace",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(user)}")
        response = self.client.get(path)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, {"display_name": "Ada Lovelace"})
        self.assertEqual(response["Cache-Control"], "no-store")

        user.first_name = user.last_name = ""
        user.save(update_fields=["first_name", "last_name"])
        self.assertEqual(self.client.get(path).data, {"display_name": "ada"})

    @override_settings(
        CORS_ALLOWED_ORIGINS=["http://localhost:3000"],
        CORS_ALLOW_CREDENTIALS=True,
        CORS_URLS_REGEX=r"^/api/",
    )
    def test_development_preflight_allows_only_frontend_origin(self):
        path = reverse("auth-profile-me")
        headers = {
            "HTTP_ACCESS_CONTROL_REQUEST_METHOD": "GET",
            "HTTP_ACCESS_CONTROL_REQUEST_HEADERS": "authorization,content-type",
        }
        origin = "http://localhost:3000"
        response = self.client.options(path, secure=True, HTTP_ORIGIN=origin, **headers)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Access-Control-Allow-Origin"], origin)
        self.assertEqual(response["Access-Control-Allow-Credentials"], "true")
        self.assertIn("authorization", response["Access-Control-Allow-Headers"])
        self.assertIn("content-type", response["Access-Control-Allow-Headers"])
        denied = self.client.options(path, secure=True, HTTP_ORIGIN="https://unrelated.example", **headers)
        self.assertNotIn("Access-Control-Allow-Origin", denied)

    @override_settings(PUBLIC_API_URL="http://localhost:8001")
    def test_browser_auth_links_use_the_public_api_origin(self):
        response = self.client.get(reverse("auth-google-start"), secure=True)
        query = parse_qs(urlsplit(response.url).query)
        self.assertEqual(query["redirect_uri"], ["http://localhost:8001" + reverse("auth-google-callback")])

        get_user_model().objects.create_user("ada", "ada@example.com", "old-password")
        response = self.client.post(
            reverse("auth-recovery-forgot-password"), {"email": "ada@example.com"}, format="json", secure=True,
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn("http://localhost:8001/api/auth/reset-password/", mail.outbox[-1].body)
