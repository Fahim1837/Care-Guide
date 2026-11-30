from rest_framework.routers import DefaultRouter

from .views import GoogleViewSet, LoginViewSet, PasswordRecoveryViewSet, RegistrationViewSet

router = DefaultRouter()
router.register("", LoginViewSet, basename="auth-login")
router.register("", RegistrationViewSet, basename="auth-registration")
router.register("google", GoogleViewSet, basename="auth-google")
router.register("", PasswordRecoveryViewSet, basename="auth-recovery")

urlpatterns = router.urls
