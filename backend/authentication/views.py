import base64
import json
import secrets
import time
from hashlib import sha256
from smtplib import SMTPException
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.forms import PasswordResetForm, SetPasswordForm
from django.contrib.auth.hashers import make_password
from django.contrib.auth.views import PasswordResetConfirmView
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import MaxLengthValidator, MinLengthValidator, validate_email
from django.db import IntegrityError, transaction
from django.http import HttpResponseRedirect
from django.urls import reverse
from django.utils.crypto import constant_time_compare
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from rest_framework import serializers
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import JSONParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.viewsets import ViewSet
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.tokens import AccessToken

from utils.verification import (
    REGISTRATION_SESSION_KEY,
    register_user,
    resend_verification,
    username_for_email,
    verify_email,
)

from .models import GoogleIdentity
from .serializers import (
    MAX_PASSWORD_LENGTH,
    MIN_PASSWORD_LENGTH,
    EmailSerializer,
    LoginSerializer,
    RegistrationSerializer,
    VerificationSerializer,
    WorkspaceProfileSerializer,
)

RECRUITER_USERNAME = "Recruiter"
EMAIL_FAILURE = "Email delivery failed. Please try again later."


class AuthenticationThrottle(AnonRateThrottle):
    scope = "care-guide-auth"
    rate = "30/min"


class PublicAuthViewSet(ViewSet):
    authentication_classes = []
    permission_classes = [AllowAny]
    parser_classes = [JSONParser]
    throttle_classes = [AuthenticationThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        response["Referrer-Policy"] = "no-referrer"
        return response

    def handle_exception(self, exc):
        response = super().handle_exception(exc)
        if isinstance(exc, ValidationError):
            errors = serializers.as_serializer_error(exc)
            response.data = {"error": next(iter(errors.values()))[0]}
        return response


class LoginViewSet(PublicAuthViewSet):
    @action(detail=False, methods=["post"])
    def login(self, request):
        form = LoginSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        username, password = form.validated_data["username"], form.validated_data["password"]
        users = get_user_model().objects
        if username == RECRUITER_USERNAME:
            demo_password = settings.RECRUITER_PASSWORD
            if demo_password and constant_time_compare(password, demo_password):
                user, _ = users.get_or_create(
                    username=RECRUITER_USERNAME, defaults={"password": make_password(None)},
                )
                if user.is_active and not user.is_staff and not user.is_superuser and not user.has_usable_password():
                    return Response({"token": str(AccessToken.for_user(user))})
        else:
            account = users.filter(username=username).first()
            if account is None:
                account = users.filter(email__iexact=username).first()
            user = authenticate(request, username=account.username if account else username, password=password)
            if user:
                return Response({"token": str(AccessToken.for_user(user))})
        return Response({"error": "Invalid username or password."}, status=401)

    @action(detail=False)
    def demo(self, request):
        if not settings.RECRUITER_PASSWORD:
            return Response({"error": "Demo autofill is disabled."}, status=404)
        return Response({"username": RECRUITER_USERNAME, "password": settings.RECRUITER_PASSWORD})


class RegistrationViewSet(PublicAuthViewSet):
    @action(detail=False, methods=["post"])
    def register(self, request):
        form = RegistrationSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        browser = request.session.get(REGISTRATION_SESSION_KEY) or secrets.token_urlsafe(32)
        try:
            register_user(**form.validated_data, browser=browser)
        except (OSError, SMTPException):
            return Response({"error": EMAIL_FAILURE}, status=503)
        request.session[REGISTRATION_SESSION_KEY] = browser
        return Response({"message": "Check your email for a verification code."}, status=202)

    @action(detail=False, methods=["post"])
    def verify(self, request):
        form = VerificationSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        if not verify_email(**form.validated_data, browser=request.session.get(REGISTRATION_SESSION_KEY)):
            return Response({"error": "The code or link is invalid, expired, or already used."}, status=400)
        return Response({"message": "Email verified. You can now sign in."})

    @action(detail=False, methods=["post"])
    def resend(self, request):
        form = EmailSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        try:
            result = resend_verification(form.validated_data["email"], request.session.get(REGISTRATION_SESSION_KEY))
        except (OSError, SMTPException):
            return Response({"error": EMAIL_FAILURE}, status=503)
        if result == 429:
            return Response({"error": "Wait one minute before requesting another code."}, status=429)
        if result == 400:
            return Response({"error": "Open verification in the browser where you registered."}, status=400)
        return Response({"message": "A new verification code was sent."}, status=202)


class GoogleViewSet(PublicAuthViewSet):
    FLOW_KEY = "google_oauth_flow"
    GRANT_KEY = "google_oauth_grant"

    @staticmethod
    def enabled():
        return bool(settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET)


    @staticmethod
    def callback_url():
        return (settings.PUBLIC_API_URL or settings.PUBLIC_APP_URL) + reverse("auth-google-callback")


    @classmethod
    def start_flow(cls, session):
        session.pop(cls.GRANT_KEY, None)
        state = secrets.token_urlsafe(32)
        verifier = secrets.token_urlsafe(48)
        session[cls.FLOW_KEY] = [state, verifier, time.time() + 600]
        challenge = base64.urlsafe_b64encode(sha256(verifier.encode()).digest()).decode().rstrip("=")
        query = urlencode({
            "client_id": settings.GOOGLE_CLIENT_ID, "redirect_uri": cls.callback_url(),
            "response_type": "code", "scope": "openid profile email", "state": state,
            "code_challenge": challenge, "code_challenge_method": "S256",
        })
        return "https://accounts.google.com/o/oauth2/v2/auth?" + query


    @classmethod
    def fetch_profile(cls, code, verifier):
        form = urlencode({
            "client_id": settings.GOOGLE_CLIENT_ID, "client_secret": settings.GOOGLE_CLIENT_SECRET,
            "code": code, "code_verifier": verifier, "redirect_uri": cls.callback_url(),
            "grant_type": "authorization_code",
        }).encode("ascii")
        with urlopen("https://oauth2.googleapis.com/token", data=form, timeout=10) as response:
            access_token = json.load(response)["access_token"]
        request = Request(
            "https://openidconnect.googleapis.com/v1/userinfo",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        with urlopen(request, timeout=10) as response:
            return json.load(response)


    @staticmethod
    @transaction.atomic
    def get_google_user(profile):
        if not isinstance(profile, dict) or profile.get("email_verified") is not True:
            return None
        subject, email = profile.get("sub"), profile.get("email")
        if not isinstance(subject, str) or not 0 < len(subject) <= 255:
            return None
        if not isinstance(email, str) or len(email) > 254:
            return None
        validate_email(email)
        identity = GoogleIdentity.objects.select_related("user").filter(subject=subject).first()
        if identity:
            return identity.user if identity.user.is_active else None
        email = email.lower()
        users = get_user_model().objects
        if users.filter(email__iexact=email).exists():
            return None
        user = users.create_user(username_for_email(email), email=email)
        GoogleIdentity.objects.create(user=user, subject=subject)
        return user

    @action(detail=False)
    def start(self, request):
        if not self.enabled():
            return HttpResponseRedirect(f"{settings.PUBLIC_APP_URL}/#google-error")
        return HttpResponseRedirect(self.start_flow(request.session))

    @action(detail=False)
    def callback(self, request):
        flow = request.session.pop(self.FLOW_KEY, None)
        code = request.query_params.get("code")
        returned_state = request.query_params.get("state", "")
        user = None
        if self.enabled() and flow and code:
            state, verifier, expires_at = flow
            if time.time() < expires_at and constant_time_compare(state, returned_state):
                try:
                    user = self.get_google_user(self.fetch_profile(code, verifier))
                except (OSError, ValueError, TypeError, KeyError, DjangoValidationError, IntegrityError):
                    pass
        if user:
            request.session[self.GRANT_KEY] = [str(user.pk), time.time() + 60]
        outcome = "complete" if user else "error"
        return HttpResponseRedirect(f"{settings.PUBLIC_APP_URL}/#google-{outcome}")

    @action(detail=False, methods=["post"])
    def complete(self, request):
        grant = request.session.pop(self.GRANT_KEY, None)
        if self.enabled() and grant:
            user_id, expires_at = grant
            if time.time() < expires_at:
                user = get_user_model().objects.filter(pk=user_id, is_active=True, googleidentity__isnull=False).first()
                if user:
                    request.session.cycle_key()
                    return Response({"token": str(AccessToken.for_user(user))})
        return Response({"error": "Google sign-in expired. Please try again."}, status=401)


class ResetPasswordForm(SetPasswordForm):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        for name in ("new_password1", "new_password2"):
            field = self.fields[name]
            field.min_length = MIN_PASSWORD_LENGTH
            field.max_length = MAX_PASSWORD_LENGTH
            field.validators.extend([
                MinLengthValidator(MIN_PASSWORD_LENGTH), MaxLengthValidator(MAX_PASSWORD_LENGTH),
            ])


@method_decorator(csrf_protect, name="dispatch")
class ResetPasswordView(PasswordResetConfirmView):
    form_class = ResetPasswordForm
    template_name = "authentication/reset_password.html"

    def get_user(self, uidb64):
        user = super().get_user(uidb64)
        return user if user and user.is_active and user.has_usable_password() else None

    def get_success_url(self):
        return f"{settings.PUBLIC_APP_URL}/login"


class PasswordRecoveryViewSet(PublicAuthViewSet):
    @action(detail=False, methods=["post"], url_path="forgot-password")
    def forgot_password(self, request):
        payload = EmailSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        form = PasswordResetForm(data=payload.validated_data)
        if form.is_valid():
            origin = urlsplit(settings.PUBLIC_API_URL or settings.PUBLIC_APP_URL)
            try:
                form.save(
                    domain_override=origin.netloc,
                    use_https=origin.scheme == "https",
                    email_template_name="authentication/password_reset_email.txt",
                    subject_template_name="authentication/password_reset_subject.txt",
                )
            except (OSError, SMTPException):
                pass
        return Response({"message": "If an account exists for that email, you will receive a reset link."})

    @action(
        detail=False,
        methods=["get", "post"],
        url_path=r"reset-password/(?P<uidb64>[-_a-zA-Z0-9]+)/(?P<token>[-_a-zA-Z0-9]+)",
    )
    def reset_password(self, request, **kwargs):
        # The router owns the URL. Django owns the browser form, token and session.
        view = ResetPasswordView()
        view.setup(request._request, **kwargs)
        return view.dispatch(request._request, **kwargs)

class ProfileViewSet(ViewSet):
    authentication_classes = [JWTAuthentication]
    permission_classes = [IsAuthenticated]

    @action(detail=False)
    def me(self, request):
        return Response(WorkspaceProfileSerializer(request.user).data, headers={"Cache-Control": "no-store"})
