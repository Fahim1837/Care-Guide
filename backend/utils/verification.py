import secrets
from datetime import timedelta
from hashlib import sha256
from smtplib import SMTPException
from urllib.parse import urlencode

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.mail import EmailMessage
from django.db import transaction
from django.template.loader import render_to_string
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac

from authentication.models import EmailVerification

CODE_TTL = timedelta(minutes=15)
LINK_TTL = timedelta(hours=24)
RESEND_DELAY = timedelta(minutes=1)
REGISTRATION_SESSION_KEY = "registration_browser"


def username_for_email(email):
    if len(email) <= 150:
        return email
    return "email-" + sha256(email.encode()).hexdigest()


def digest(purpose, value):
    return salted_hmac(f"care-guide.verification.{purpose}", value, algorithm="sha256").hexdigest()


def send_email(subject, body, email):
    if not EmailMessage(subject, body, to=[email]).send():
        raise SMTPException("Email was not accepted.")


def send_verification(verification):
    code = f"{secrets.randbelow(1_000_000):06d}"
    link = secrets.token_urlsafe(32)
    verification.code_digest = digest("code", code)
    verification.link_digest = digest("link", link)
    verification.attempts = 0
    verification.sent_at = timezone.now()
    verification.save()
    email = verification.user.email
    query = urlencode({"verify_email": email, "verify_token": link})
    url = f"{settings.PUBLIC_APP_URL}/#verify?{query}"
    send_email(
        "Verify your Care Guide email",
        render_to_string("authentication/email_verification.txt", {"code": code, "url": url}),
        email,
    )


@transaction.atomic
def register_user(*, email, first_name, last_name, password, browser):
    users = get_user_model().objects
    user = users.select_for_update().filter(email__iexact=email).first()
    created = False
    if user is None:
        user, created = users.select_for_update().get_or_create(
            username=username_for_email(email), defaults={"email": email, "is_active": False},
        )
        if not created and user.email.lower() != email:
            return
    verification = EmailVerification.objects.select_for_update().filter(user=user).first()
    if user.is_active or (not created and verification is None):
        return
    if verification:
        age = timezone.now() - verification.sent_at
        same_browser = constant_time_compare(verification.browser_digest, digest("browser", browser))
        if age < RESEND_DELAY or (not same_browser and age < LINK_TTL):
            return
    if verification is None:
        verification = EmailVerification(user=user)
    user.first_name = first_name
    user.last_name = last_name
    user.set_password(password)
    user.save(update_fields=["first_name", "last_name", "password", "updated_at"])
    verification.browser_digest = digest("browser", browser)
    send_verification(verification)


def pending_verification(email, browser):
    if browser:
        user = get_user_model().objects.select_for_update().filter(email__iexact=email, is_active=False).first()
        verification = EmailVerification.objects.select_for_update().filter(user=user).first() if user else None
        if verification and constant_time_compare(verification.browser_digest, digest("browser", browser)):
            return verification
    return None


@transaction.atomic
def resend_verification(email, browser):
    verification = pending_verification(email, browser)
    if verification is None:
        return 400
    if timezone.now() - verification.sent_at < RESEND_DELAY:
        return 429
    send_verification(verification)
    return 202


@transaction.atomic
def verify_email(*, email, browser, code=None, link=None):
    verification = pending_verification(email, browser)
    if verification is None:
        return False
    age = timezone.now() - verification.sent_at
    if code is not None:
        if age > CODE_TTL or verification.attempts >= 5:
            return False
        verification.attempts += 1
        verification.save(update_fields=["attempts", "updated_at"])
        valid = constant_time_compare(verification.code_digest, digest("code", code))
    else:
        valid = age <= LINK_TTL and constant_time_compare(verification.link_digest, digest("link", link))
    if valid:
        verification.user.is_active = True
        verification.user.save(update_fields=["is_active", "updated_at"])
        verification.delete()
    return valid
