from django.conf import settings
from django.contrib.auth.models import AbstractUser
from django.db import models

from config.models import BaseModel


class User(BaseModel, AbstractUser):
    pass


class EmailVerification(BaseModel):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    browser_digest = models.CharField(max_length=64)
    code_digest = models.CharField(max_length=64)
    link_digest = models.CharField(max_length=64)
    sent_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)


class GoogleIdentity(BaseModel):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    subject = models.CharField(max_length=255, unique=True)
