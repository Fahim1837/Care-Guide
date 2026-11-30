from rest_framework.routers import DefaultRouter

from .views import (
    GoogleViewSet,
    LoginViewSet,
    PasswordRecoveryViewSet,
    ProfileViewSet,
    RegistrationViewSet,
)

router = DefaultRouter()
router.register("", LoginViewSet, basename="auth-login")
router.register("", RegistrationViewSet, basename="auth-registration")
router.register("google", GoogleViewSet, basename="auth-google")
router.register("", PasswordRecoveryViewSet, basename="auth-recovery")
router.register("", ProfileViewSet, basename="auth-profile")

urlpatterns = router.urls
